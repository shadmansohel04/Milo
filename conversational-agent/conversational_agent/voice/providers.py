"""Speech-to-text and text-to-speech provider abstractions for non-multimodal voice."""

from collections.abc import AsyncIterator
from dataclasses import dataclass
import logging
import os
from typing import Protocol

import httpx

logger = logging.getLogger("conversational_agent.voice.providers")

VOICE_HTTP_TIMEOUT = 30.0
DEEPGRAM_SPEAK_URL = "https://api.deepgram.com/v1/speak"
DEEPGRAM_LISTEN_URL = "https://api.deepgram.com/v1/listen"
ELEVENLABS_BASE_URL = "https://api.elevenlabs.io/v1"


def guess_audio_filename(audio_bytes: bytes) -> str:
  """Infer a filename extension from magic bytes for multipart STT uploads."""
  if len(audio_bytes) >= 12 and audio_bytes[4:8] == b"ftyp":
    return "audio.m4a"
  if audio_bytes.startswith(b"RIFF"):
    return "audio.wav"
  if audio_bytes.startswith(b"ID3") or audio_bytes[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
    return "audio.mp3"
  return "audio.m4a"


def _deepgram_headers(api_key: str, *, content_type: str | None = None) -> dict[str, str]:
  headers = {"Authorization": f"Token {api_key}"}
  if content_type:
    headers["Content-Type"] = content_type
  return headers


async def generate_deepgram_tts_mp3(
  http_client: httpx.AsyncClient,
  api_key: str,
  tts_model: str,
  text: str,
) -> bytes:
  """Generate MP3 audio from text using Deepgram Aura TTS."""
  url = f"{DEEPGRAM_SPEAK_URL}?model={tts_model}&encoding=mp3"
  headers = _deepgram_headers(api_key, content_type="application/json")
  resp = await http_client.post(url, headers=headers, json={"text": text}, timeout=VOICE_HTTP_TIMEOUT)
  resp.raise_for_status()
  return resp.content


async def stream_deepgram_tts_pcm(
  http_client: httpx.AsyncClient,
  api_key: str,
  tts_model: str,
  text: str,
  *,
  sample_rate: int = 24000,
  chunk_size: int = 1024,
) -> AsyncIterator[bytes]:
  """Stream linear16 PCM chunks from Deepgram Aura TTS."""
  url = (
    f"{DEEPGRAM_SPEAK_URL}?model={tts_model}&encoding=linear16"
    f"&sample_rate={sample_rate}&container=none"
  )
  headers = _deepgram_headers(api_key, content_type="application/json")
  async with http_client.stream(
    "POST",
    url,
    headers=headers,
    json={"text": text},
    timeout=VOICE_HTTP_TIMEOUT,
  ) as resp:
    resp.raise_for_status()
    async for chunk in resp.aiter_bytes(chunk_size=chunk_size):
      yield chunk


async def transcribe_deepgram_audio(
  http_client: httpx.AsyncClient,
  api_key: str,
  stt_model: str,
  audio_bytes: bytes,
) -> str:
  """Transcribe audio bytes (m4a, wav, mp3, linear16) using Deepgram STT."""
  url = f"{DEEPGRAM_LISTEN_URL}?model={stt_model}&smart_format=true"
  headers = _deepgram_headers(api_key, content_type="application/octet-stream")
  resp = await http_client.post(url, headers=headers, content=audio_bytes, timeout=VOICE_HTTP_TIMEOUT)
  if resp.status_code != 200:
    logger.error("Deepgram STT error (%d): %s", resp.status_code, resp.text)
    return ""

  channels = resp.json().get("results", {}).get("channels", [])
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
  url = f"{ELEVENLABS_BASE_URL}/text-to-speech/{voice_id}?output_format=mp3_44100_128"
  headers = {"xi-api-key": api_key, "Content-Type": "application/json"}
  resp = await http_client.post(
    url,
    headers=headers,
    json={"text": text, "model_id": tts_model},
    timeout=VOICE_HTTP_TIMEOUT,
  )
  resp.raise_for_status()
  return resp.content


async def transcribe_elevenlabs_audio(
  http_client: httpx.AsyncClient,
  api_key: str,
  stt_model: str,
  audio_bytes: bytes,
) -> str:
  """Transcribe audio bytes using ElevenLabs Scribe STT."""
  url = f"{ELEVENLABS_BASE_URL}/speech-to-text"
  headers = {"xi-api-key": api_key}
  filename = guess_audio_filename(audio_bytes)
  resp = await http_client.post(
    url,
    headers=headers,
    data={"model_id": stt_model},
    files={"file": (filename, audio_bytes)},
    timeout=VOICE_HTTP_TIMEOUT,
  )
  if resp.status_code != 200:
    logger.error("ElevenLabs STT error (%d): %s", resp.status_code, resp.text)
    return ""

  return resp.json().get("text", "").strip()


class SpeechProvider(Protocol):
  """Unified interface for non-multimodal STT + TTS providers."""

  name: str

  @property
  def cache_key(self) -> str: ...

  async def synthesize_mp3(self, http_client: httpx.AsyncClient, text: str) -> bytes: ...

  async def transcribe_audio(self, http_client: httpx.AsyncClient, audio_bytes: bytes) -> str: ...


@dataclass(frozen=True, slots=True)
class DeepgramProvider:
  """Deepgram Nova STT + Aura TTS provider."""

  api_key: str
  stt_model: str
  tts_model: str
  name: str = "deepgram"

  @property
  def cache_key(self) -> str:
    return f"deepgram:{self.tts_model}"

  async def synthesize_mp3(self, http_client: httpx.AsyncClient, text: str) -> bytes:
    return await generate_deepgram_tts_mp3(http_client, self.api_key, self.tts_model, text)

  async def transcribe_audio(self, http_client: httpx.AsyncClient, audio_bytes: bytes) -> str:
    return await transcribe_deepgram_audio(http_client, self.api_key, self.stt_model, audio_bytes)


@dataclass(frozen=True, slots=True)
class ElevenLabsProvider:
  """ElevenLabs Scribe STT + Flash TTS provider."""

  api_key: str
  stt_model: str
  tts_model: str
  voice_id: str
  name: str = "elevenlabs"

  @property
  def cache_key(self) -> str:
    return f"elevenlabs:{self.voice_id}:{self.tts_model}"

  async def synthesize_mp3(self, http_client: httpx.AsyncClient, text: str) -> bytes:
    return await generate_elevenlabs_tts_mp3(
      http_client, self.api_key, self.voice_id, self.tts_model, text
    )

  async def transcribe_audio(self, http_client: httpx.AsyncClient, audio_bytes: bytes) -> str:
    return await transcribe_elevenlabs_audio(http_client, self.api_key, self.stt_model, audio_bytes)


def load_speech_provider() -> SpeechProvider:
  """Build the configured SpeechProvider from environment variables."""
  provider = os.getenv("VOICE_PROVIDER", "deepgram").lower()
  if provider == "elevenlabs":
    api_key = os.getenv("ELEVEN_LABS_API_KEY")
    if not api_key:
      raise ValueError("ELEVEN_LABS_API_KEY is not configured")
    return ElevenLabsProvider(
      api_key=api_key,
      stt_model=os.getenv("ELEVEN_LABS_STT_MODEL", "scribe_v1"),
      tts_model=os.getenv("ELEVEN_LABS_TTS_MODEL", "eleven_flash_v2_5"),
      voice_id=os.getenv("ELEVEN_LABS_VOICE_ID", "EXAVITQu4vr4xnSDxMaL"),
    )

  api_key = os.getenv("DEEPGRAM_API_KEY")
  if not api_key:
    raise ValueError("DEEPGRAM_API_KEY is not configured")
  return DeepgramProvider(
    api_key=api_key,
    stt_model=os.getenv("DEEPGRAM_STT_MODEL", "nova-2"),
    tts_model=os.getenv("DEEPGRAM_TTS_MODEL", "aura-asteria-en"),
  )
