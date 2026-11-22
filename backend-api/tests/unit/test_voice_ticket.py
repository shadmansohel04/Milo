import os
import sys
import jwt
import pytest
from httpx import ASGITransport, AsyncClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
os.environ["DATABASE_URL"] = "postgresql+asyncpg://user:pass@localhost:5432/testdb"
os.environ["JWT_SECRET_KEY"] = "x" * 32
os.environ["AGENT_SERVICE_URL"] = "http://127.0.0.1:8001"

from app.auth.security import create_access_token
from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.config import settings
from app.voice.service import create_voice_ticket, resolve_voice_ws_url
from main import app


def test_resolve_voice_ws_url():
  # Default derived from agent_service_url
  url = resolve_voice_ws_url()
  assert url == "ws://127.0.0.1:8001/ws/voice"


def test_create_voice_ticket():
  ticket = create_voice_ticket(user_id=42, expires_seconds=60)
  payload = jwt.decode(ticket, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
  assert payload["sub"] == "42"
  assert payload["purpose"] == "voice_session"
  assert "jti" in payload
  assert payload["exp"] > payload["iat"]


@pytest.mark.asyncio
async def test_ticket_endpoint_unauthorized():
  transport = ASGITransport(app=app)
  async with AsyncClient(transport=transport, base_url="http://test") as client:
    response = await client.post("/voice/ticket")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_ticket_endpoint_authorized():
  fake_user = User(userid=99, username="tester", email="test@example.com", password_hash="pw")

  async def mock_get_current_user():
    return fake_user

  app.dependency_overrides[get_current_user] = mock_get_current_user
  try:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
      response = await client.post("/voice/ticket")
      assert response.status_code == 200
      data = response.json()
      assert "ticket" in data
      assert data["voice_url"] == "ws://test:8001/ws/voice"
      assert data["expires_in"] == 60

      payload = jwt.decode(data["ticket"], settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
      assert payload["sub"] == "99"
      assert payload["purpose"] == "voice_session"
  finally:
    app.dependency_overrides.pop(get_current_user, None)
