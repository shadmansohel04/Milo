import json
import logging
import os
import time
from typing import Literal

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, TypeAdapter
from pydantic_ai.messages import ModelRequest, ModelResponse, TextPart, UserPromptPart
from sse_starlette.sse import EventSourceResponse

from conversational_agent.agent import advisor_agent
from conversational_agent.models import AgentDeps, CategoryRecord

load_dotenv()
logger = logging.getLogger("conversational_agent.server")

app = FastAPI(title="LedgerAI Conversational Agent Service", version="1.0.0")

app.add_middleware(
  CORSMiddleware,
  allow_origins=["*"],
  allow_credentials=True,
  allow_methods=["*"],
  allow_headers=["*"],
)


class ChatHistoryItem(BaseModel):
  role: Literal["user", "assistant"]
  content: str


class ChatRequest(BaseModel):
  message: str
  history: list[ChatHistoryItem] = Field(default_factory=list)


class ChatAction(BaseModel):
  label: str
  action: Literal["navigate", "send"]
  target: str


class ChatResponse(BaseModel):
  response: str
  actions: list[ChatAction] = Field(default_factory=list)


@app.get("/health")
async def health_check():
  return {"status": "ok", "service": "conversational-agent"}


@app.post("/chat")
async def chat_endpoint(
  body: ChatRequest,
  authorization: str | None = Header(default=None),
):
  if not authorization or not authorization.startswith("Bearer "):
    raise HTTPException(status_code=401, detail="Bearer access token required in Authorization header")

  access_token = authorization.split("Bearer ", 1)[1].strip()
  api_base_url = os.getenv("API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")

  request_start = time.perf_counter()

  # Retrieve user categories to build financial context
  categories: list[CategoryRecord] = []
  headers = {"Authorization": f"Bearer {access_token}"}
  category_fetch_ms = 0.0
  try:
    cat_start = time.perf_counter()
    async with httpx.AsyncClient(timeout=10.0) as client:
      resp = await client.get(f"{api_base_url}/categories", headers=headers)
      if resp.status_code == 404:
        resp = await client.get(f"{api_base_url}/expenses/categories", headers=headers)
      if resp.status_code == 200:
        categories = TypeAdapter(list[CategoryRecord]).validate_python(resp.json())
    category_fetch_ms = (time.perf_counter() - cat_start) * 1000
  except Exception as e:
    category_fetch_ms = (time.perf_counter() - cat_start) * 1000
    logger.warning("Could not fetch categories: %s", e)

  logger.info("[timing] category_fetch=%.1fms", category_fetch_ms)

  deps = AgentDeps(
    api_base_url=api_base_url,
    access_token=access_token,
    categories=categories,
  )

  # Convert history into Pydantic AI message structure
  message_history = []
  for h in body.history[-10:]:
    if h.role == "user":
      message_history.append(ModelRequest(parts=[UserPromptPart(content=h.content)]))
    elif h.role == "assistant":
      message_history.append(ModelResponse(parts=[TextPart(content=h.content)]))

  async def event_generator():
    try:
      # Tell the client we're thinking (tool calls, model inference, etc.)
      yield {
        "event": "thinking",
        "data": json.dumps({"status": "thinking"}),
      }

      accumulated: list[str] = []
      agent_start = time.perf_counter()
      first_token_time = None
      async with advisor_agent.run_stream(
        body.message,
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

  return EventSourceResponse(event_generator())
