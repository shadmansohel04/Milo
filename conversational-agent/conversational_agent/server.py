from contextlib import asynccontextmanager
import logging
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from conversational_agent.chat.routes import router as chat_router
from conversational_agent.client import close_http_client
from conversational_agent.voice.routes import router as voice_router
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


@asynccontextmanager
async def lifespan(_app: FastAPI):
  yield
  await close_http_client()


app = FastAPI(title="Milo Conversational Agent Service", version="1.0.0", lifespan=lifespan)

app.add_middleware(
  CORSMiddleware,
  allow_origins=["*"],
  allow_credentials=True,
  allow_methods=["*"],
  allow_headers=["*"],
)

app.include_router(chat_router)
app.include_router(voice_router)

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
