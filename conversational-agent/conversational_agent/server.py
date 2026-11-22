import logging
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from conversational_agent.chat.routes import router
from conversational_agent.chat import (
  ChatAction,
  ChatHistoryItem,
  ChatRequest,
  ChatResponse,
  _category_cache,
  chat_endpoint,
  get_cached_categories,
  health_check,
)

env_path = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(env_path)
logger = logging.getLogger("conversational_agent.server")

app = FastAPI(title="Milo Conversational Agent Service", version="1.0.0")

app.add_middleware(
  CORSMiddleware,
  allow_origins=["*"],
  allow_credentials=True,
  allow_methods=["*"],
  allow_headers=["*"],
)

app.include_router(router)

__all__ = [
  "ChatAction",
  "ChatHistoryItem",
  "ChatRequest",
  "ChatResponse",
  "_category_cache",
  "app",
  "chat_endpoint",
  "get_cached_categories",
  "health_check",
  "router",
]
