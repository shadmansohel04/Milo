"""Full-duplex multimodal realtime voice WebSocket session handler."""

import asyncio
import logging
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect

from conversational_agent.models import AgentDeps
from conversational_agent.voice.async_tasks import run_until_first_completed
from conversational_agent.voice.realtime_common import build_realtime_session

logger = logging.getLogger("conversational_agent.voice.realtime_ws")


async def forward_client_audio(websocket: WebSocket, session: Any) -> None:
  """Forward incoming binary audio frames from the WebSocket client to the model session."""
  try:
    while True:
      message = await websocket.receive()
      if message.get("type") == "websocket.disconnect":
        break
      audio_bytes = message.get("bytes")
      if audio_bytes:
        await session.send_audio(audio_bytes)
  except (WebSocketDisconnect, asyncio.CancelledError, RuntimeError):
    pass


async def forward_agent_audio(websocket: WebSocket, session: Any) -> None:
  """Forward outgoing synthesized audio chunks from the model session to the client."""
  try:
    async for audio_chunk in session.stream_audio():
      await websocket.send_bytes(audio_chunk)
  except (WebSocketDisconnect, asyncio.CancelledError):
    pass


async def forward_transcripts(websocket: WebSocket, session: Any) -> None:
  """Forward live user and agent transcripts from the model session to the client."""
  try:
    async for part in session.stream_transcripts():
      await websocket.send_json({
        "type": "transcript",
        "speaker": part.speaker,
        "text": part.transcript,
      })
  except (WebSocketDisconnect, asyncio.CancelledError):
    pass


async def run_realtime_ws(websocket: WebSocket, deps: AgentDeps) -> None:
  """Run full-duplex multimodal realtime session (Gemini Live / OpenAI Realtime) over WebSocket."""
  config = build_realtime_session(deps, require_env=False)

  await websocket.send_json({
    "type": "ready",
    "mode": "realtime",
    "input_sample_rate": config.in_sample_rate,
    "output_sample_rate": config.out_sample_rate,
  })

  async with config.advisor.session(handle_barge_in=True) as session:
    try:
      await run_until_first_completed(
        forward_client_audio(websocket, session),
        forward_agent_audio(websocket, session),
        forward_transcripts(websocket, session),
      )
    except WebSocketDisconnect:
      pass
