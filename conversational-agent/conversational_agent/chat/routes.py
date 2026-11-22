import logging
import os
import time

from fastapi import APIRouter, Header, HTTPException
from sse_starlette.sse import EventSourceResponse

from conversational_agent.models import AgentDeps
from conversational_agent.chat.schemas import ChatRequest
from conversational_agent.chat.service import get_cached_categories, stream_chat_events

logger = logging.getLogger("conversational_agent.chat.routes")
router = APIRouter()


@router.get("/health")
async def health_check():
  return {"status": "ok", "service": "conversational-agent"}


@router.post("/chat")
async def chat_endpoint(
  body: ChatRequest,
  authorization: str | None = Header(default=None),
):
  if not authorization or not authorization.startswith("Bearer "):
    raise HTTPException(status_code=401, detail="Bearer access token required in Authorization header")

  access_token = authorization.split("Bearer ", 1)[1].strip()
  api_base_url = os.getenv("API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")

  request_start = time.perf_counter()

  # Retrieve user categories to build financial context (with 5-minute memory cache)
  categories, category_fetch_ms, is_cache_hit = await get_cached_categories(
    api_base_url=api_base_url,
    access_token=access_token,
  )

  if is_cache_hit:
    logger.info("[timing] category_fetch=0.0ms (cache hit)")
  else:
    logger.info("[timing] category_fetch=%.1fms (network)", category_fetch_ms)

  deps = AgentDeps(
    api_base_url=api_base_url,
    access_token=access_token,
    categories=categories,
  )

  return EventSourceResponse(
    stream_chat_events(
      message=body.message,
      history=body.history,
      deps=deps,
      request_start=request_start,
      category_fetch_ms=category_fetch_ms,
    )
  )
