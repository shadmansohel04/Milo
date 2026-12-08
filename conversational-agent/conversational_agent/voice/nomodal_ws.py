import asyncio
import base64
import json
import logging
import os
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect
import httpx
from pydantic_ai.usage import UsageLimits
import websockets

from conversational_agent.agent import advisor_agent
from conversational_agent.models import AgentDeps
from conversational_agent.voice.audio_store import store_voice_audio

logger = logging.getLogger("conversational_agent.voice.nomodal_ws")

INITIAL_GREETING = "Hey there! How can I help with your finances today?"
_cached_greeting_audio: dict[str, bytes] = {}


def _guess_audio_filename(audio_bytes: bytes) -> str:
  """Infer a filename extension from magic bytes for multipart STT uploads."""
  if len(audio_bytes) >= 12 and audio_bytes[4:8] == b"ftyp":
    return "audio.m4a"
  if audio_bytes.startswith(b"RIFF"):
    return "audio.wav"
  if audio_bytes.startswith(b"ID3") or audio_bytes[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
    return "audio.mp3"
  return "audio.m4a"


async def generate_deepgram_tts_mp3(
  http_client: httpx.AsyncClient,
  api_key: str,
  tts_model: str,
  text: str,
) -> bytes:
  """Generate high-quality MP3 audio from text using Deepgram Aura TTS."""
  url = f"https://api.deepgram.com/v1/speak?model={tts_model}&encoding=mp3"
  headers = {
    "Authorization": f"Token {api_key}",
    "Content-Type": "application/json",
  }
  resp = await http_client.post(url, headers=headers, json={"text": text})
  resp.raise_for_status()
  return resp.content


async def transcribe_deepgram_audio(
  http_client: httpx.AsyncClient,
  api_key: str,
  stt_model: str,
  audio_bytes: bytes,
) -> str:
  """Transcribe audio bytes (m4a, wav, mp3, linear16) using Deepgram Nova-2."""
  url = f"https://api.deepgram.com/v1/listen?model={stt_model}&smart_format=true"
  headers = {
    "Authorization": f"Token {api_key}",
    "Content-Type": "application/octet-stream",
  }
  resp = await http_client.post(url, headers=headers, content=audio_bytes)
  if resp.status_code != 200:
    logger.error("Deepgram STT error (%d): %s", resp.status_code, resp.text)
    return ""

  data = resp.json()
  channels = data.get("results", {}).get("channels", [])
  if channels and channels[0].get("alternatives"):
    return channels[0]["alternatives"][0].get("transcript", "").strip()
  return ""


async def generate_elevenlabs_tts_mp3(
  http_client: httpx.AsyncClient,
  api_key: str,
  voice_id: str,
  tts_model: str,
  text: str,
) -> bytes:
  """Generate MP3 audio from text using ElevenLabs TTS."""
  url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format=mp3_44100_128"
  headers = {
    "xi-api-key": api_key,
    "Content-Type": "application/json",
  }
  resp = await http_client.post(url, headers=headers, json={"text": text, "model_id": tts_model})
  resp.raise_for_status()
  return resp.content


async def transcribe_elevenlabs_audio(
  http_client: httpx.AsyncClient,
  api_key: str,
  stt_model: str,
  audio_bytes: bytes,
) -> str:
  """Transcribe audio bytes using ElevenLabs Scribe STT."""
  url = "https://api.elevenlabs.io/v1/speech-to-text"
  headers = {"xi-api-key": api_key}
  filename = _guess_audio_filename(audio_bytes)
  resp = await http_client.post(
    url,
    headers=headers,
    data={"model_id": stt_model},
    files={"file": (filename, audio_bytes)},
  )
  if resp.status_code != 200:
    logger.error("ElevenLabs STT error (%d): %s", resp.status_code, resp.text)
    return ""

  return resp.json().get("text", "").strip()


async def run_nomodal_ws(websocket: WebSocket, deps: AgentDeps) -> None:
  """Cascaded voice pipeline over WebSocket: STT -> PydanticAI -> TTS."""
  provider = os.getenv("VOICE_PROVIDER", "deepgram").lower()
  if provider == "elevenlabs":
    api_key = os.getenv("ELEVEN_LABS_API_KEY")
    if not api_key:
      await websocket.send_json({"type": "error", "message": "ELEVEN_LABS_API_KEY is not configured"})
      await websocket.close(code=1011, reason="STT/TTS service unconfigured")
      return
    stt_model = os.getenv("ELEVEN_LABS_STT_MODEL", "scribe_v1")
    tts_model = os.getenv("ELEVEN_LABS_TTS_MODEL", "eleven_flash_v2_5")
    voice_id = os.getenv("ELEVEN_LABS_VOICE_ID", "EXAVITQu4vr4xnSDxMaL")
    cache_key = f"elevenlabs:{voice_id}:{tts_model}"

    async def synthesize_mp3(client: httpx.AsyncClient, text: str) -> bytes:
      return await generate_elevenlabs_tts_mp3(client, api_key, voice_id, tts_model, text)

    async def transcribe_audio(client: httpx.AsyncClient, audio_bytes: bytes) -> str:
      return await transcribe_elevenlabs_audio(client, api_key, stt_model, audio_bytes)
  else:
    api_key = os.getenv("DEEPGRAM_API_KEY")
    if not api_key:
      await websocket.send_json({"type": "error", "message": "DEEPGRAM_API_KEY is not configured"})
      await websocket.close(code=1011, reason="STT/TTS service unconfigured")
      return
    stt_model = os.getenv("DEEPGRAM_STT_MODEL", "nova-2")
    tts_model = os.getenv("DEEPGRAM_TTS_MODEL", "aura-asteria-en")
    cache_key = f"deepgram:{tts_model}"

    async def synthesize_mp3(client: httpx.AsyncClient, text: str) -> bytes:
      return await generate_deepgram_tts_mp3(client, api_key, tts_model, text)

    async def transcribe_audio(client: httpx.AsyncClient, audio_bytes: bytes) -> str:
      return await transcribe_deepgram_audio(client, api_key, stt_model, audio_bytes)

  history: list[Any] = []
  safety_limits = UsageLimits(request_limit=20, output_tokens_limit=100000)

  utterance_queue: asyncio.Queue[str] = asyncio.Queue()
  is_agent_speaking = False

  # Determine HTTP host for serving generated audio files to the mobile client
  client_host = websocket.headers.get("host") or f"{websocket.url.hostname}:{websocket.url.port or 8001}"
  scheme = "https" if websocket.url.scheme == "wss" else "http"
  audio_base_url = f"{scheme}://{client_host}"

  await websocket.send_json({
    "type": "ready",
    "mode": "nomodal",
    "input_sample_rate": 16000,
    "output_sample_rate": 24000,
  })

  async with httpx.AsyncClient(timeout=30) as http_client:
    global _cached_greeting_audio
    active_dialogue_task: asyncio.Task | None = None

    try:
      # Send initial audio greeting as soon as client connects
      try:
        if cache_key not in _cached_greeting_audio:
          _cached_greeting_audio[cache_key] = await synthesize_mp3(http_client, INITIAL_GREETING)
        audio_id = store_voice_audio(_cached_greeting_audio[cache_key], "audio/mpeg")
        is_agent_speaking = True
        await websocket.send_json({
          "type": "audio",
          "audio_url": f"{audio_base_url}/voice/audio/{audio_id}",
          "text": INITIAL_GREETING,
          "speaker": "milo",
        })
      except Exception as exc:
        logger.warning("Failed to generate initial greeting audio: %s", exc)

      async def receive_from_client() -> None:
        """Receive audio bytes or text/json messages from mobile."""
        nonlocal is_agent_speaking, active_dialogue_task
        try:
          while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
              break

            # Binary audio received from mobile phone mic
            if "bytes" in message and message["bytes"]:
              audio_data = message["bytes"]
              if is_agent_speaking:
                is_agent_speaking = False
                if active_dialogue_task and not active_dialogue_task.done():
                  active_dialogue_task.cancel()
                await websocket.send_json({"type": "interrupt"})

              transcript = await transcribe_audio(http_client, audio_data)
              if transcript:
                await utterance_queue.put(transcript)
              else:
                await websocket.send_json({"type": "listening"})

            # JSON control or base64 audio message
            elif "text" in message and message["text"]:
              try:
                data = json.loads(message["text"])
                msg_type = data.get("type")

                if msg_type == "audio" and data.get("data"):
                  # Base64-encoded audio chunk from mobile
                  audio_bytes = base64.b64decode(data["data"])
                  logger.info("Received base64 audio from mobile: %d bytes, is_agent_speaking=%s", len(audio_bytes), is_agent_speaking)
                  if is_agent_speaking:
                    is_agent_speaking = False
                    if active_dialogue_task and not active_dialogue_task.done():
                      active_dialogue_task.cancel()
                    await websocket.send_json({"type": "interrupt"})

                  transcript = await transcribe_audio(http_client, audio_bytes)
                  logger.info("%s STT result: '%s' (from %d bytes)", provider, transcript, len(audio_bytes))
                  if transcript:
                    await utterance_queue.put(transcript)
                  else:
                    logger.warning("Empty transcript from %s — sending 'listening' back to client", provider)
                    await websocket.send_json({"type": "listening"})

                elif msg_type == "stop":
                  # Client requested barge-in interruption
                  is_agent_speaking = False
                  if active_dialogue_task and not active_dialogue_task.done():
                    active_dialogue_task.cancel()
                  await websocket.send_json({"type": "interrupt"})

                elif msg_type == "text_prompt" and data.get("text"):
                  # Text speech input
                  await utterance_queue.put(data["text"])
              except Exception as err:
                logger.warning("Error parsing client text message: %s", err)
        except (WebSocketDisconnect, asyncio.CancelledError, RuntimeError):
          pass

      async def run_single_turn(user_text: str) -> None:
        """Process one conversational turn."""
        nonlocal is_agent_speaking, history
        try:
          await websocket.send_json({
            "type": "transcript",
            "speaker": "user",
            "text": user_text,
          })
          await websocket.send_json({"type": "thinking"})

          # 1. Run PydanticAI advisor agent with tools
          result = await advisor_agent.run(
            user_text,
            deps=deps,
            message_history=history,
            usage_limits=safety_limits,
          )
          response_text = result.output
          history = result.all_messages()

          # 2. Generate voice response with configured TTS provider
          audio_bytes = await synthesize_mp3(http_client, response_text)
          audio_id = store_voice_audio(audio_bytes, "audio/mpeg")

          # 3. Send audio URL and transcript to mobile
          is_agent_speaking = True
          await websocket.send_json({
            "type": "audio",
            "audio_url": f"{audio_base_url}/voice/audio/{audio_id}",
            "text": response_text,
            "speaker": "milo",
          })
        except asyncio.CancelledError:
          logger.info("Turn cancelled by client barge-in")
          is_agent_speaking = False
        except Exception as exc:
          logger.exception("Error processing voice dialogue: %s", exc)
          is_agent_speaking = False
          await websocket.send_json({"type": "error", "message": str(exc)})

      async def process_dialogue() -> None:
        """Run dialogue queue worker."""
        nonlocal active_dialogue_task
        while True:
          user_text = await utterance_queue.get()
          active_dialogue_task = asyncio.create_task(run_single_turn(user_text))
          try:
            await active_dialogue_task
          except asyncio.CancelledError:
            pass
          finally:
            active_dialogue_task = None

      tasks = [
        asyncio.create_task(receive_from_client()),
        asyncio.create_task(process_dialogue()),
      ]

      try:
        done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for t in pending:
          t.cancel()
      except (asyncio.CancelledError, WebSocketDisconnect, RuntimeError):
        pass
      finally:
        for t in tasks:
          if not t.done():
            t.cancel()

    except (WebSocketDisconnect, RuntimeError) as e:
      if "disconnect" in str(e).lower():
        logger.info("Client disconnected gracefully")
      else:
        logger.error("Client connection error: %s", e)
    except Exception as e:
      logger.error("Voice session error: %s", e)
      try:
        await websocket.send_json({"type": "error", "message": str(e)})
      except Exception:
        pass
