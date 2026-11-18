import json
import logging
from collections.abc import AsyncIterator

import httpx

from app.chat.schemas import ChatHistoryItem
from app.core.config import settings

logger = logging.getLogger("app.chat.service")


async def stream_chat_response(
  message: str,
  history: list[ChatHistoryItem],
  access_token: str | None,
) -> AsyncIterator[str]:
  if not access_token:
    error_payload = json.dumps({"error": "Authorization bearer token is missing"})
    yield f"event: error\ndata: {error_payload}\n\n"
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

  timeout = httpx.Timeout(60.0, connect=5.0)
  try:
    async with httpx.AsyncClient(timeout=timeout) as client:
      async with client.stream("POST", agent_url, json=payload, headers=headers) as response:
        if response.status_code != 200:
          error_body = await response.aread()
          error_text = error_body.decode("utf-8", errors="replace")
          try:
            parsed = json.loads(error_text)
            err_msg = parsed.get("detail") or parsed.get("error") or error_text
          except Exception:
            err_msg = error_text
          error_payload = json.dumps({
            "error": f"Conversational agent returned HTTP {response.status_code}: {err_msg}"
          })
          yield f"event: error\ndata: {error_payload}\n\n"
          return

        if hasattr(response, "aiter_text"):
          async for chunk in response.aiter_text():
            yield chunk
        else:
          async for line in response.aiter_lines():
            yield f"{line}\n"
  except httpx.ConnectError as e:
    logger.error("Failed to connect to conversational agent at %s: %s", agent_url, e)
    error_payload = json.dumps({
      "error": f"Conversational agent service is unavailable at {agent_url}. Please ensure the service is running."
    })
    yield f"event: error\ndata: {error_payload}\n\n"
  except httpx.TimeoutException as e:
    logger.error("Timeout connecting to conversational agent at %s: %s", agent_url, e)
    error_payload = json.dumps({
      "error": f"Conversational agent request timed out after 60s: {e}"
    })
    yield f"event: error\ndata: {error_payload}\n\n"
  except Exception as e:
    logger.exception("Unexpected error communicating with conversational agent: %s", e)
    error_payload = json.dumps({
      "error": f"Agent communication error: {str(e)}"
    })
    yield f"event: error\ndata: {error_payload}\n\n"
