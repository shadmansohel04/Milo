"""Local CLI non-multimodal voice interface (Deepgram STT -> Milo -> Deepgram TTS)."""

import asyncio
from dataclasses import dataclass, field
import json
import os
import time
from typing import Any

import httpx
import pyaudio
from pydantic_ai.usage import UsageLimits
import websockets

from conversational_agent.agent import advisor_agent, get_agent_deps
from conversational_agent.client import close_http_client
from conversational_agent.models import AgentDeps
from conversational_agent.voice.async_tasks import run_until_first_completed
from conversational_agent.voice.cli_audio import open_audio_stream, open_pyaudio_device
from conversational_agent.voice.providers import VOICE_HTTP_TIMEOUT, stream_deepgram_tts_pcm

KEEPALIVE_INTERVAL_SECONDS = 5.0
CLI_USAGE_LIMITS = UsageLimits(request_limit=20, output_tokens_limit=100000)
EXIT_PHRASES = frozenset({"quit", "exit", "goodbye"})


@dataclass(frozen=True, slots=True)
class NoModalCliConfig:
  """Environment configuration for local Deepgram CLI voice mode."""

  api_key: str
  stt_model: str
  tts_model: str
  endpointing_ms: str

  @property
  def deepgram_ws_url(self) -> str:
    return (
      "wss://api.deepgram.com/v1/listen"
      "?encoding=linear16&sample_rate=16000&channels=1"
      f"&model={self.stt_model}&smart_format=true&endpointing={self.endpointing_ms}"
    )


@dataclass
class NoModalCliState:
  """Shared mutable state for coordinating mic, STT, and TTS turns."""

  history: list[Any] = field(default_factory=list)
  is_busy: bool = False
  stop_event: asyncio.Event = field(default_factory=asyncio.Event)


def load_nomodal_cli_config() -> NoModalCliConfig:
  """Load and validate Deepgram configuration for CLI voice mode."""
  api_key = os.getenv("DEEPGRAM_API_KEY")
  if not api_key:
    raise ValueError(
      "DEEPGRAM_API_KEY is not set in your .env file. "
      "Please set DEEPGRAM_API_KEY in conversational-agent/.env to use --nomodal."
    )
  return NoModalCliConfig(
    api_key=api_key,
    stt_model=os.getenv("DEEPGRAM_STT_MODEL", "nova-2"),
    tts_model=os.getenv("DEEPGRAM_TTS_MODEL", "aura-asteria-en"),
    endpointing_ms=os.getenv("DEEPGRAM_ENDPOINTING_MS", "1200"),
  )


def _extract_transcript_event(raw_msg: str | bytes) -> tuple[str, bool, bool] | None:
  """Parse a Deepgram WebSocket message into (transcript, is_final, speech_final)."""
  try:
    data = json.loads(raw_msg)
  except Exception:
    return None

  if data.get("type") != "Results":
    return None

  alternatives = data.get("channel", {}).get("alternatives", [])
  if not alternatives:
    return None

  transcript = alternatives[0].get("transcript", "").strip()
  return transcript, bool(data.get("is_final", False)), bool(data.get("speech_final", False))


async def send_mic_loop(
  ws: Any,
  mic_stream: pyaudio.Stream,
  state: NoModalCliState,
) -> None:
  """Continuously read mic frames and forward audio (or periodic KeepAlive while busy)."""
  last_ws_send = time.monotonic()
  while not state.stop_event.is_set():
    pcm_bytes = await asyncio.to_thread(mic_stream.read, 1024, False)
    now = time.monotonic()
    if state.is_busy:
      if now - last_ws_send >= KEEPALIVE_INTERVAL_SECONDS:
        await ws.send(json.dumps({"type": "KeepAlive"}))
        last_ws_send = now
      continue

    await ws.send(pcm_bytes)
    last_ws_send = now


async def receive_transcripts_loop(
  ws: Any,
  utterance_queue: asyncio.Queue[str],
  state: NoModalCliState,
) -> None:
  """Assemble finalized Deepgram STT segments into complete user utterances."""
  utterance_parts: list[str] = []
  async for raw_msg in ws:
    if state.stop_event.is_set():
      break
    if state.is_busy:
      utterance_parts.clear()
      continue

    parsed = _extract_transcript_event(raw_msg)
    if not parsed:
      continue

    transcript, is_final, speech_final = parsed
    if transcript and is_final:
      utterance_parts.append(transcript)
      print(f"\r👂 [Listening]: {' '.join(utterance_parts)}", end="", flush=True)

    if speech_final and utterance_parts:
      complete_text = " ".join(utterance_parts).strip()
      utterance_parts.clear()
      print()
      if complete_text:
        await utterance_queue.put(complete_text)


async def speak_tts(
  text: str,
  client: httpx.AsyncClient,
  api_key: str,
  tts_model: str,
  speaker_stream: pyaudio.Stream,
) -> None:
  """Stream linear16 audio from Deepgram Aura TTS directly to the local speaker."""
  try:
    async for chunk in stream_deepgram_tts_pcm(client, api_key, tts_model, text):
      await asyncio.to_thread(speaker_stream.write, chunk)
  except Exception as exc:
    print(f"[TTS Error]: {exc}")


async def process_dialogue_loop(
  utterance_queue: asyncio.Queue[str],
  deps: AgentDeps,
  http_client: httpx.AsyncClient,
  config: NoModalCliConfig,
  speaker_stream: pyaudio.Stream,
  state: NoModalCliState,
) -> None:
  """Process queued user utterances through the advisor agent and play TTS replies."""
  while not state.stop_event.is_set():
    user_text = await utterance_queue.get()
    state.is_busy = True
    print(f"\nYou: {user_text}")

    if user_text.lower().strip() in EXIT_PHRASES:
      print("Milo: Goodbye! Have a great day.")
      await speak_tts(
        "Goodbye! Have a great day.",
        http_client,
        config.api_key,
        config.tts_model,
        speaker_stream,
      )
      state.stop_event.set()
      return

    try:
      print("Milo: thinking...")
      result = await advisor_agent.run(
        user_text,
        deps=deps,
        message_history=state.history,
        usage_limits=CLI_USAGE_LIMITS,
      )
      response_text = result.output
      print(f"Milo: {response_text}\n")
      state.history = result.all_messages()

      await speak_tts(
        response_text,
        http_client,
        config.api_key,
        config.tts_model,
        speaker_stream,
      )
    except Exception as exc:
      print(f"Error processing response: {exc}")
    finally:
      state.is_busy = False
      if not state.stop_event.is_set():
        print("🎙️ Listening...")


async def run_nomodal_voice() -> None:
  """Run local Deepgram STT -> Advisor -> Deepgram TTS CLI session."""
  config = load_nomodal_cli_config()
  deps = await get_agent_deps()
  state = NoModalCliState()
  utterance_queue: asyncio.Queue[str] = asyncio.Queue()

  print(f"\n🎙️ Voice Ready (Non-multimodal: Deepgram {config.stt_model} -> Milo -> {config.tts_model})!")
  print("Speak into your microphone. Say 'quit' or press Ctrl+C to stop.\n")

  headers = {"Authorization": f"Token {config.api_key}"}

  try:
    with (
      open_pyaudio_device() as pya,
      open_audio_stream(pya, rate=16000, is_input=True) as mic_stream,
      open_audio_stream(pya, rate=24000, is_input=False) as speaker_stream,
    ):
      async with httpx.AsyncClient(timeout=VOICE_HTTP_TIMEOUT) as http_client:
        async with websockets.connect(config.deepgram_ws_url, additional_headers=headers) as ws:
          try:
            await run_until_first_completed(
              send_mic_loop(ws, mic_stream, state),
              receive_transcripts_loop(ws, utterance_queue, state),
              process_dialogue_loop(
                utterance_queue, deps, http_client, config, speaker_stream, state
              ),
            )
          except KeyboardInterrupt:
            pass
          finally:
            state.stop_event.set()
  finally:
    await close_http_client()
