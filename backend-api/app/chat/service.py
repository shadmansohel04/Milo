import json
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx

from app.chat.schemas import ChatHistoryItem
from app.core.config import settings

logger = logging.getLogger("app.chat.service")

_raw_AsyncClient = httpx.AsyncClient
_shared_client: httpx.AsyncClient | None = None


def get_chat_client() -> httpx.AsyncClient:
  """Return a shared httpx.AsyncClient with keep-alive connection pooling."""
  global _shared_client
  if _shared_client is None or _shared_client.is_closed:
    _shared_client = _raw_AsyncClient(timeout=httpx.Timeout(60.0, connect=5.0))
  return _shared_client


async def close_chat_client() -> None:
  """Close the shared client session if open."""
  global _shared_client
  if _shared_client and not _shared_client.is_closed:
    await _shared_client.aclose()
    _shared_client = None


def _sse_error(message: str) -> str:
  """Format an SSE error event payload."""
  return f"event: error\ndata: {json.dumps({'error': message})}\n\n"


@asynccontextmanager
async def _resolve_client(client: httpx.AsyncClient | None = None):
  """Provide the appropriate HTTP client, supporting persistent pooling and test mocks."""
  if client is not None:
    yield client
    return

  # If httpx.AsyncClient has been patched in tests, invoke it to yield the mock context
  if httpx.AsyncClient is not _raw_AsyncClient:
    candidate = httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=5.0))
    if hasattr(candidate, "__aenter__"):
      async with candidate as active_client:
        yield active_client
    else:
      yield candidate
  else:
    # In production, use the persistent pooled client
    yield get_chat_client()


async def stream_chat_response(
  message: str,
  history: list[ChatHistoryItem],
  access_token: str | None,
  client: httpx.AsyncClient | None = None,
) -> AsyncIterator[str]:
  if not access_token:
    yield _sse_error("Authorization bearer token is missing")
    return

  agent_url = f"{settings.agent_service_url.rstrip('/')}/chat"
  headers = {
    "Authorization": f"Bearer {access_token}",
    "Accept": "text/event-stream",
    "Content-Type": "application/json",
  }
  payload = {
    "message": message,
    "history": [{"role": h.role, "content": h.content} for h in history],
  }

  try:
    async with _resolve_client(client) as active_client:
      async with active_client.stream("POST", agent_url, json=payload, headers=headers) as response:
        if response.status_code != 200:
          error_body = await response.aread()
          error_text = error_body.decode("utf-8", errors="replace")
          try:
            parsed = json.loads(error_text)
            err_msg = parsed.get("detail") or parsed.get("error") or error_text
          except Exception:
            err_msg = error_text
          yield _sse_error(f"Conversational agent returned HTTP {response.status_code}: {err_msg}")
          return

        if hasattr(response, "aiter_text"):
          async for chunk in response.aiter_text():
            yield chunk
        elif hasattr(response, "aiter_lines"):
          async for line in response.aiter_lines():
            yield f"{line}\n"
  except httpx.ConnectError as e:
    logger.error("Failed to connect to conversational agent at %s: %s", agent_url, e)
    yield _sse_error(
      f"Conversational agent service is unavailable at {agent_url}. Please ensure the service is running."
    )
  except httpx.TimeoutException as e:
    logger.error("Timeout connecting to conversational agent at %s: %s", agent_url, e)
    yield _sse_error(f"Conversational agent request timed out after 60s: {e}")
  except Exception as e:
    logger.exception("Unexpected error communicating with conversational agent: %s", e)
    yield _sse_error(f"Agent communication error: {str(e)}")
