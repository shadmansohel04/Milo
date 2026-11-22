import json
import logging
import time
from collections.abc import AsyncIterator

import httpx
from pydantic import TypeAdapter
from pydantic_ai.messages import ModelRequest, ModelResponse, TextPart, UserPromptPart

from conversational_agent.agent import advisor_agent
from conversational_agent.models import AgentDeps, CategoryRecord
from conversational_agent.chat.schemas import ChatHistoryItem

logger = logging.getLogger("conversational_agent.chat.service")

CATEGORY_CACHE_TTL_SECONDS = 300  # 5-minute in-memory cache
_category_cache: dict[str, tuple[float, list[CategoryRecord]]] = {}


async def get_cached_categories(
  api_base_url: str,
  access_token: str,
) -> tuple[list[CategoryRecord], float, bool]:
  """Return (categories, elapsed_ms, is_cache_hit).

  Caches categories per access_token for 5 minutes to avoid a blocking HTTP round-trip
  to backend-api on every chat message.
  """
  now = time.time()
  cached = _category_cache.get(access_token)
  if cached:
    cached_time, cached_list = cached
    if now - cached_time < CATEGORY_CACHE_TTL_SECONDS:
      return cached_list, 0.0, True

  # Evict expired entries if cache gets large
  if len(_category_cache) > 200:
    expired = [k for k, (t, _) in _category_cache.items() if now - t >= CATEGORY_CACHE_TTL_SECONDS]
    for k in expired:
      _category_cache.pop(k, None)

  cat_start = time.perf_counter()
  categories: list[CategoryRecord] = []
  headers = {"Authorization": f"Bearer {access_token}"}
  try:
    async with httpx.AsyncClient(timeout=10.0) as client:
      resp = await client.get(f"{api_base_url}/categories", headers=headers)
      if resp.status_code == 404:
        resp = await client.get(f"{api_base_url}/expenses/categories", headers=headers)
      if resp.status_code == 200:
        categories = TypeAdapter(list[CategoryRecord]).validate_python(resp.json())
        _category_cache[access_token] = (now, categories)
  except Exception as e:
    logger.warning("Could not fetch categories: %s", e)

  fetch_ms = (time.perf_counter() - cat_start) * 1000
  return categories, fetch_ms, False


async def stream_chat_events(
  message: str,
  history: list[ChatHistoryItem],
  deps: AgentDeps,
  request_start: float,
  category_fetch_ms: float,
) -> AsyncIterator[dict]:
  """Run the agent and yield SSE event dicts (thinking, delta, done, error)."""
  try:
    # Tell the client we're thinking (tool calls, model inference, etc.)
    yield {
      "event": "thinking",
      "data": json.dumps({"status": "thinking"}),
    }

    # Convert history into Pydantic AI message structure
    message_history = []
    for h in history[-10:]:
      if h.role == "user":
        message_history.append(ModelRequest(parts=[UserPromptPart(content=h.content)]))
      elif h.role == "assistant":
        message_history.append(ModelResponse(parts=[TextPart(content=h.content)]))

    accumulated: list[str] = []
    agent_start = time.perf_counter()
    first_token_time = None
    async with advisor_agent.run_stream(
      message,
      deps=deps,
      message_history=message_history if message_history else None,
    ) as result:
      async for chunk in result.stream_text(delta=True, debounce_by=None):
        if chunk:
          if first_token_time is None:
            first_token_time = time.perf_counter()
            ttft_ms = (first_token_time - agent_start) * 1000
            logger.info("[timing] time_to_first_token=%.1fms", ttft_ms)
          accumulated.append(chunk)
          yield {
            "event": "delta",
            "data": json.dumps({"text": chunk}),
          }
      final_output = await result.get_output()
      full_text = str(final_output) if final_output else "".join(accumulated)

      stream_done_ms = (time.perf_counter() - agent_start) * 1000
      total_ms = (time.perf_counter() - request_start) * 1000
      logger.info(
        "[timing] agent_stream=%.1fms | total_request=%.1fms | "
        "breakdown: category_fetch=%.1fms, ttft=%.1fms, streaming=%.1fms",
        stream_done_ms,
        total_ms,
        category_fetch_ms,
        (first_token_time - agent_start) * 1000 if first_token_time else stream_done_ms,
        (time.perf_counter() - first_token_time) * 1000 if first_token_time else 0,
      )

      yield {
        "event": "done",
        "data": json.dumps({
          "response": full_text,
          "actions": [],
          "timing": {
            "category_fetch_ms": round(category_fetch_ms, 1),
            "time_to_first_token_ms": round((first_token_time - agent_start) * 1000, 1) if first_token_time else None,
            "agent_total_ms": round(stream_done_ms, 1),
            "total_request_ms": round(total_ms, 1),
          },
        }),
      }
  except Exception as e:
    logger.exception("Error in agent run_stream: %s", e)
    yield {
      "event": "error",
      "data": json.dumps({"error": f"Agent error: {str(e)}"}),
    }
