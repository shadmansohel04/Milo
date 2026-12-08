"""FastAPI HTTP and WebSocket routes for voice sessions and cached TTS audio."""

from collections.abc import Awaitable, Callable
import logging
import os
from typing import Any

from fastapi import APIRouter, HTTPException, Response, WebSocket

from conversational_agent.chat.service import get_cached_categories
from conversational_agent.models import AgentDeps
from conversational_agent.voice.audio_store import get_cached_voice_audio
from conversational_agent.voice.nomodal_ws import run_nomodal_ws
from conversational_agent.voice.realtime_ws import run_realtime_ws
from conversational_agent.voice.ticket_auth import verify_and_consume_ticket

logger = logging.getLogger("conversational_agent.voice.routes")
router = APIRouter()

VoiceRunner = Callable[[WebSocket, AgentDeps], Awaitable[None]]


@router.get("/voice/audio/{audio_id}")
async def get_voice_audio(audio_id: str) -> Response:
  """Serve cached TTS MP3 audio files for mobile playback."""
  entry = get_cached_voice_audio(audio_id)
  if not entry:
    raise HTTPException(status_code=404, detail="Audio file not found or expired")
  audio_bytes, content_type = entry
  return Response(
    content=audio_bytes,
    media_type=content_type,
    headers={
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=300",
      "Content-Length": str(len(audio_bytes)),
    },
  )


async def _build_voice_deps(payload: dict[str, Any]) -> AgentDeps:
  """Load user financial categories and build AgentDeps from a verified ticket payload."""
  user_token = payload.get("user_token") or ""
  api_base_url = os.getenv("API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
  categories, _, _ = await get_cached_categories(api_base_url=api_base_url, access_token=user_token)
  return AgentDeps(
    api_base_url=api_base_url,
    access_token=user_token,
    categories=categories,
  )


def _select_voice_runner() -> VoiceRunner:
  """Select realtime or non-multimodal voice runner strictly from server configuration."""
  selected_mode = os.getenv("DEFAULT_VOICE_MODE", "realtime").lower()
  if selected_mode == "realtime" and os.getenv("REALTIME_MODEL"):
    return run_realtime_ws
  return run_nomodal_ws


async def handle_voice_websocket(
  websocket: WebSocket,
  ticket: str | None = None,
  mode: str | None = None,
) -> None:
  """Authenticate and dispatch a voice WebSocket session."""
  del mode  # Server-configured voice mode always takes precedence over client query params.
  if not ticket:
    await websocket.close(code=1008, reason="Ticket query parameter required")
    return

  try:
    payload = verify_and_consume_ticket(ticket)
  except ValueError as err:
    logger.warning("Voice ticket verification failed: %s", err)
    await websocket.close(code=1008, reason=str(err))
    return

  await websocket.accept()
  deps = await _build_voice_deps(payload)
  runner = _select_voice_runner()
  await runner(websocket, deps)


@router.websocket("/ws/voice")
async def voice_websocket_endpoint(
  websocket: WebSocket,
  ticket: str | None = None,
  mode: str | None = None,
) -> None:
  """Public WebSocket endpoint for Milo mobile voice."""
  await handle_voice_websocket(websocket, ticket=ticket, mode=mode)
