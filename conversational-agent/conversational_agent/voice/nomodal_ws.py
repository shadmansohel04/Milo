"""Non-multimodal (STT -> PydanticAI -> TTS) WebSocket session handler."""

import asyncio
import base64
import json
import logging
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect
import httpx  # Kept at module scope for test patching of httpx.AsyncClient.post
from pydantic_ai.usage import UsageLimits

from conversational_agent.agent import advisor_agent
from conversational_agent.client import resolve_http_client
from conversational_agent.models import AgentDeps
from conversational_agent.voice.async_tasks import run_until_first_completed
from conversational_agent.voice.audio_store import store_voice_audio
from conversational_agent.voice.providers import (
  SpeechProvider,
  generate_deepgram_tts_mp3,
  generate_elevenlabs_tts_mp3,
  guess_audio_filename as _guess_audio_filename,
  load_speech_provider,
  transcribe_deepgram_audio,
  transcribe_elevenlabs_audio,
)

logger = logging.getLogger("conversational_agent.voice.nomodal_ws")

INITIAL_GREETING = "Hey there! How can I help with your finances today?"
MAX_HISTORY_MESSAGES = 20
NOMODAL_USAGE_LIMITS = UsageLimits(request_limit=20, output_tokens_limit=100000)
_cached_greeting_audio: dict[str, bytes] = {}


def _build_audio_base_url(websocket: WebSocket) -> str:
  """Derive the HTTP(S) base URL used by mobile clients to fetch cached TTS audio."""
  client_host = websocket.headers.get("host") or f"{websocket.url.hostname}:{websocket.url.port or 8001}"
  scheme = "https" if websocket.url.scheme == "wss" else "http"
  return f"{scheme}://{client_host}"


class NoModalVoiceSession:
  """Manages a single cascaded STT -> Advisor -> TTS WebSocket session."""

  def __init__(
    self,
    websocket: WebSocket,
    deps: AgentDeps,
    provider: SpeechProvider,
    http_client: httpx.AsyncClient,
  ) -> None:
    self.websocket = websocket
    self.deps = deps
    self.provider = provider
    self.http_client = http_client
    self.audio_base_url = _build_audio_base_url(websocket)
    self.history: list[Any] = []
    self.utterance_queue: asyncio.Queue[str] = asyncio.Queue()
    self.is_agent_speaking = False
    self.active_dialogue_task: asyncio.Task[None] | None = None

  async def run(self) -> None:
    """Run handshake, greeting, and concurrent client/dialogue loops until disconnect."""
    await self.send_ready()
    await self.send_initial_greeting()

    try:
      await run_until_first_completed(self.receive_loop(), self.dialogue_loop())
    except (WebSocketDisconnect, RuntimeError):
      pass

  async def send_ready(self) -> None:
    """Send initial session configuration to the connected client."""
    await self.websocket.send_json({
      "type": "ready",
      "mode": "nomodal",
      "input_sample_rate": 16000,
      "output_sample_rate": 24000,
    })

  async def send_initial_greeting(self) -> None:
    """Synthesize (or reuse cached) greeting audio and push it to the client."""
    try:
      cache_key = self.provider.cache_key
      if cache_key not in _cached_greeting_audio:
        _cached_greeting_audio[cache_key] = await self.provider.synthesize_mp3(
          self.http_client, INITIAL_GREETING
        )
      await self._send_audio_response(INITIAL_GREETING, _cached_greeting_audio[cache_key])
    except Exception as exc:
      logger.warning("Failed to generate initial greeting audio: %s", exc)

  async def _send_audio_response(self, text: str, audio_bytes: bytes) -> None:
    """Cache MP3 bytes and emit a playable audio event to the client."""
    audio_id = store_voice_audio(audio_bytes, "audio/mpeg")
    self.is_agent_speaking = True
    await self.websocket.send_json({
      "type": "audio",
      "audio_url": f"{self.audio_base_url}/voice/audio/{audio_id}",
      "text": text,
      "speaker": "milo",
    })

  async def interrupt_active_turn(self) -> None:
    """Cancel any in-flight agent response and notify the client of barge-in."""
    self.is_agent_speaking = False
    if self.active_dialogue_task and not self.active_dialogue_task.done():
      self.active_dialogue_task.cancel()
    await self.websocket.send_json({"type": "interrupt"})

  async def _handle_audio_input(self, audio_bytes: bytes) -> None:
    """Interrupt speaking if needed, transcribe audio bytes, and enqueue or re-listen."""
    if self.is_agent_speaking:
      await self.interrupt_active_turn()

    transcript = await self.provider.transcribe_audio(self.http_client, audio_bytes)
    logger.info("%s STT result: '%s' (from %d bytes)", self.provider.name, transcript, len(audio_bytes))
    if transcript:
      await self.utterance_queue.put(transcript)
      return

    logger.warning("Empty transcript from %s — sending 'listening' back to client", self.provider.name)
    await self.websocket.send_json({"type": "listening"})

  async def _handle_text_message(self, raw_text: str) -> None:
    """Dispatch JSON control or base64 audio payloads from the mobile client."""
    try:
      data = json.loads(raw_text)
    except Exception as err:
      logger.warning("Error parsing client text message: %s", err)
      return

    msg_type = data.get("type")
    if msg_type == "audio" and data.get("data"):
      audio_bytes = base64.b64decode(data["data"])
      logger.info(
        "Received base64 audio from mobile: %d bytes, is_agent_speaking=%s",
        len(audio_bytes),
        self.is_agent_speaking,
      )
      await self._handle_audio_input(audio_bytes)
    elif msg_type == "stop":
      await self.interrupt_active_turn()
    elif msg_type == "text_prompt" and data.get("text"):
      await self.utterance_queue.put(data["text"])

  async def receive_loop(self) -> None:
    """Read binary audio or JSON messages from the WebSocket until disconnect."""
    try:
      while True:
        message = await self.websocket.receive()
        if message.get("type") == "websocket.disconnect":
          break
        if message.get("bytes"):
          await self._handle_audio_input(message["bytes"])
        elif message.get("text"):
          await self._handle_text_message(message["text"])
    except (WebSocketDisconnect, asyncio.CancelledError, RuntimeError):
      pass

  async def run_single_turn(self, user_text: str) -> None:
    """Run one STT -> Advisor -> TTS turn and send the resulting audio URL."""
    try:
      await self.websocket.send_json({"type": "transcript", "speaker": "user", "text": user_text})
      await self.websocket.send_json({"type": "thinking"})

      recent_history = self.history[-MAX_HISTORY_MESSAGES:] if self.history else None
      result = await advisor_agent.run(
        user_text,
        deps=self.deps,
        message_history=recent_history,
        usage_limits=NOMODAL_USAGE_LIMITS,
      )
      response_text = result.output
      self.history = result.all_messages()[-MAX_HISTORY_MESSAGES:]

      audio_bytes = await self.provider.synthesize_mp3(self.http_client, response_text)
      await self._send_audio_response(response_text, audio_bytes)
    except asyncio.CancelledError:
      logger.info("Turn cancelled by client barge-in")
      self.is_agent_speaking = False
    except Exception as exc:
      logger.exception("Error processing voice dialogue: %s", exc)
      self.is_agent_speaking = False
      await self.websocket.send_json({"type": "error", "message": str(exc)})

  async def dialogue_loop(self) -> None:
    """Consume transcribed utterances sequentially and run cancellable turns."""
    while True:
      user_text = await self.utterance_queue.get()
      self.active_dialogue_task = asyncio.create_task(self.run_single_turn(user_text))
      try:
        await self.active_dialogue_task
      except asyncio.CancelledError:
        pass
      finally:
        self.active_dialogue_task = None


async def run_nomodal_ws(websocket: WebSocket, deps: AgentDeps) -> None:
  """Cascaded voice pipeline over WebSocket: STT -> PydanticAI -> TTS."""
  try:
    provider = load_speech_provider()
  except ValueError as err:
    await websocket.send_json({"type": "error", "message": str(err)})
    await websocket.close(code=1011, reason="STT/TTS service unconfigured")
    return

  try:
    async with resolve_http_client(deps.http_client) as http_client:
      session = NoModalVoiceSession(websocket, deps, provider, http_client)
      await session.run()
  except (WebSocketDisconnect, RuntimeError) as err:
    if "disconnect" in str(err).lower():
      logger.info("Client disconnected gracefully")
    else:
      logger.error("Client connection error: %s", err)
  except Exception as err:
    logger.error("Voice session error: %s", err)
    try:
      await websocket.send_json({"type": "error", "message": str(err)})
    except Exception:
      pass


__all__ = [
  "INITIAL_GREETING",
  "NoModalVoiceSession",
  "_cached_greeting_audio",
  "_guess_audio_filename",
  "generate_deepgram_tts_mp3",
  "generate_elevenlabs_tts_mp3",
  "run_nomodal_ws",
  "transcribe_deepgram_audio",
  "transcribe_elevenlabs_audio",
]
