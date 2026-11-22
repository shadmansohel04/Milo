import asyncio
import logging
import os

from fastapi import WebSocket, WebSocketDisconnect
from pydantic_ai.realtime import infer_realtime_model
from pydantic_ai.usage import UsageLimits

from conversational_agent.agent import advisor_agent, financial_context
from conversational_agent.models import AgentDeps

logger = logging.getLogger("conversational_agent.voice.realtime_ws")


async def run_realtime_ws(websocket: WebSocket, deps: AgentDeps) -> None:
  """Run full-duplex multimodal realtime session (Gemini Live / OpenAI Realtime) over WebSocket."""
  model_name = os.getenv("REALTIME_MODEL", "google:gemini-3.8-live")
  realtime_model = infer_realtime_model(model_name)
  in_sample_rate = realtime_model.profile.get("audio_input_sample_rate", 16000)
  out_sample_rate = realtime_model.profile.get("audio_output_sample_rate", 24000)
  safety_limits = UsageLimits(request_limit=20, total_tokens_limit=8000)

  realtime_advisor = advisor_agent.realtime(
    model_name,
    deps=deps,
    usage_limits=safety_limits,
    instructions=(
      "Your name is Milo, a friendly personal financial advisor. "
      "CONVERSATION RULE: Do NOT say 'I'm Milo' or introduce yourself on every turn. Only state your name on the very first turn IF the user specifically asks who you are or what your name is. Jump straight into answering the user's question. "
      "NEVER say 'I don't have a name' or 'I am a large language model.' "
      "Use `lookup_spending` to fetch actual expenses before discussing spending. Never invent data. "
      "Always speak in plain conversational text. Never use Markdown formatting like asterisks (** or *), hashes (#), or bullets. "
      f"Keep answers brief.\n{financial_context(deps.categories)}"
    ),
  )

  await websocket.send_json({
    "type": "ready",
    "mode": "realtime",
    "input_sample_rate": in_sample_rate,
    "output_sample_rate": out_sample_rate,
  })

  async with realtime_advisor.session(handle_barge_in=True) as session:

    async def forward_client_audio() -> None:
      try:
        while True:
          message = await websocket.receive()
          if message.get("type") == "websocket.disconnect":
            break
          if "bytes" in message and message["bytes"]:
            await session.send_audio(message["bytes"])
      except (WebSocketDisconnect, asyncio.CancelledError, RuntimeError):
        pass

    async def forward_agent_audio() -> None:
      try:
        async for audio_chunk in session.stream_audio():
          await websocket.send_bytes(audio_chunk)
      except (WebSocketDisconnect, asyncio.CancelledError):
        pass

    async def forward_transcripts() -> None:
      try:
        async for part in session.stream_transcripts():
          await websocket.send_json({
            "type": "transcript",
            "speaker": part.speaker,
            "text": part.transcript,
          })
      except (WebSocketDisconnect, asyncio.CancelledError):
        pass

    tasks = [
      asyncio.create_task(forward_client_audio()),
      asyncio.create_task(forward_agent_audio()),
      asyncio.create_task(forward_transcripts()),
    ]

    try:
      await asyncio.gather(*tasks)
    except (asyncio.CancelledError, WebSocketDisconnect):
      pass
    finally:
      for t in tasks:
        t.cancel()
