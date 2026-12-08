"""Local CLI multimodal realtime voice interface."""

import asyncio
from typing import Any

import pyaudio

from conversational_agent.agent import get_agent_deps
from conversational_agent.client import close_http_client
from conversational_agent.voice.cli_audio import open_audio_stream, open_pyaudio_device
from conversational_agent.voice.realtime_common import build_realtime_session


async def send_mic_audio(
  pya: pyaudio.PyAudio,
  session: Any,
  in_sample_rate: int,
) -> None:
  """Stream microphone PCM frames into the realtime session."""
  with open_audio_stream(pya, rate=in_sample_rate, is_input=True) as mic:
    while True:
      pcm_bytes = await asyncio.to_thread(mic.read, 1024, False)
      await session.send_audio(pcm_bytes)


async def play_agent_voice(
  pya: pyaudio.PyAudio,
  session: Any,
  out_sample_rate: int,
) -> None:
  """Play synthesized audio chunks streamed from the realtime session."""
  with open_audio_stream(pya, rate=out_sample_rate, is_input=False) as speaker:
    async for audio_chunk in session.stream_audio():
      await asyncio.to_thread(speaker.write, audio_chunk)


async def print_live_transcripts(session: Any) -> None:
  """Print live transcripts as user or agent speaks."""
  async for part in session.stream_transcripts():
    print(f"[{part.speaker}]: {part.transcript}")


async def run_voice() -> None:
  """Run local microphone/speaker multimodal realtime voice session."""
  deps = await get_agent_deps()
  config = build_realtime_session(deps, require_env=True)

  try:
    with open_pyaudio_device() as pya:
      async with config.advisor.session(handle_barge_in=True) as session:
        print(f"🎙️ Speak to Milo ({config.model_name})! (Ctrl+C to quit)")
        await asyncio.gather(
          send_mic_audio(pya, session, config.in_sample_rate),
          play_agent_voice(pya, session, config.out_sample_rate),
          print_live_transcripts(session),
        )
  finally:
    await close_http_client()
