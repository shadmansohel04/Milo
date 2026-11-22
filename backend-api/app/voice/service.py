import uuid
from datetime import datetime, timedelta, timezone

import jwt

from app.core.config import settings


def resolve_voice_ws_url(client_host: str | None = None) -> str:
  """Derive the WebSocket URL for conversational-agent."""
  if settings.agent_service_ws_url:
    base = settings.agent_service_ws_url.rstrip("/")
  else:
    base = settings.agent_service_url.rstrip("/")
    if client_host and ("127.0.0.1" in base or "localhost" in base):
      host_only = client_host.split(":")[0]
      base = f"http://{host_only}:8001"

    if base.startswith("https://"):
      base = "wss://" + base[8:]
    elif base.startswith("http://"):
      base = "ws://" + base[7:]
    else:
      base = "ws://" + base
  return f"{base}/ws/voice"


def create_voice_ticket(user_id: int, user_token: str | None = None, expires_seconds: int = 60) -> str:
  now = datetime.now(timezone.utc)
  payload = {
    "sub": str(user_id),
    "jti": str(uuid.uuid4()),
    "purpose": "voice_session",
    "user_token": user_token or "",
    "iat": now,
    "exp": now + timedelta(seconds=expires_seconds),
  }
  return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
