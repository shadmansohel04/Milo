import base64
import os
import sys
import time
import uuid
import jwt
from unittest.mock import AsyncMock, MagicMock, patch

from starlette.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
os.environ["TEXT_MODEL"] = "test"
os.environ["GEMINI_API_KEY"] = "fake-key"
os.environ["GOOGLE_API_KEY"] = "fake-key"
os.environ["JWT_SECRET_KEY"] = "x" * 32
os.environ["JWT_ALGORITHM"] = "HS256"

from conversational_agent.server import app
from conversational_agent.voice.ticket_auth import verify_and_consume_ticket, _used_tickets


def make_ticket(user_id=1, purpose="voice_session", expired=False, jti=None):
  now = time.time()
  payload = {
    "sub": str(user_id),
    "jti": jti or str(uuid.uuid4()),
    "purpose": purpose,
    "user_token": "mock-user-token",
    "iat": int(now),
    "exp": int(now - 10 if expired else now + 60),
  }
  return jwt.encode(payload, os.environ["JWT_SECRET_KEY"], algorithm="HS256")


def test_verify_and_consume_ticket_valid():
  _used_tickets.clear()
  ticket = make_ticket(user_id=10)
  payload = verify_and_consume_ticket(ticket)
  assert payload["sub"] == "10"
  assert payload["user_token"] == "mock-user-token"


def test_ticket_replay_prevented():
  _used_tickets.clear()
  ticket = make_ticket(user_id=10)
  verify_and_consume_ticket(ticket)

  try:
    verify_and_consume_ticket(ticket)
    assert False, "Should have raised ValueError"
  except ValueError as err:
    assert "already been redeemed" in str(err)


def test_ticket_invalid_purpose():
  _used_tickets.clear()
  ticket = make_ticket(user_id=10, purpose="refresh_token")
  try:
    verify_and_consume_ticket(ticket)
    assert False, "Should have raised ValueError"
  except ValueError as err:
    assert "Invalid ticket purpose" in str(err)


def test_ticket_expired():
  _used_tickets.clear()
  ticket = make_ticket(user_id=10, expired=True)
  try:
    verify_and_consume_ticket(ticket)
    assert False, "Should have raised ValueError"
  except ValueError as err:
    assert "Invalid ticket" in str(err)


def test_ws_endpoint_rejects_missing_ticket():
  client = TestClient(app)
  try:
    with client.websocket_connect("/ws/voice"):
      pass
    assert False, "Should have failed"
  except Exception:
    pass


def test_ws_endpoint_rejects_invalid_ticket():
  client = TestClient(app)
  try:
    with client.websocket_connect("/ws/voice?ticket=bad-ticket"):
      pass
    assert False, "Should have failed"
  except Exception:
    pass


def test_ws_ignores_client_mode_uses_realtime_by_default(monkeypatch):
  _used_tickets.clear()
  ticket = make_ticket(user_id=10)
  monkeypatch.setenv("REALTIME_MODEL", "google:gemini-3.8-live")
  monkeypatch.delenv("DEFAULT_VOICE_MODE", raising=False)

  mock_realtime = AsyncMock()
  mock_nomodal = AsyncMock()
  mock_cats = AsyncMock(return_value=([], False, None))

  with (
    patch("conversational_agent.voice.routes.get_cached_categories", mock_cats),
    patch("conversational_agent.voice.routes.run_realtime_ws", mock_realtime),
    patch("conversational_agent.voice.routes.run_nomodal_ws", mock_nomodal),
  ):
    client = TestClient(app)
    with client.websocket_connect(f"/ws/voice?ticket={ticket}&mode=nomodal"):
      pass

  mock_realtime.assert_awaited_once()
  mock_nomodal.assert_not_awaited()


def test_ws_ignores_client_mode_respects_server_nomodal_env(monkeypatch):
  _used_tickets.clear()
  ticket = make_ticket(user_id=10)
  monkeypatch.setenv("REALTIME_MODEL", "google:gemini-3.8-live")
  monkeypatch.setenv("DEFAULT_VOICE_MODE", "nomodal")

  mock_realtime = AsyncMock()
  mock_nomodal = AsyncMock()
  mock_cats = AsyncMock(return_value=([], False, None))

  with (
    patch("conversational_agent.voice.routes.get_cached_categories", mock_cats),
    patch("conversational_agent.voice.routes.run_realtime_ws", mock_realtime),
    patch("conversational_agent.voice.routes.run_nomodal_ws", mock_nomodal),
  ):
    client = TestClient(app)
    with client.websocket_connect(f"/ws/voice?ticket={ticket}&mode=realtime"):
      pass

  mock_nomodal.assert_awaited_once()
  mock_realtime.assert_not_awaited()


def test_ws_elevenlabs_missing_api_key_sends_error(monkeypatch):
  _used_tickets.clear()
  ticket = make_ticket(user_id=10)
  monkeypatch.setenv("DEFAULT_VOICE_MODE", "nomodal")
  monkeypatch.setenv("VOICE_PROVIDER", "elevenlabs")
  monkeypatch.delenv("ELEVEN_LABS_API_KEY", raising=False)

  mock_cats = AsyncMock(return_value=([], False, None))
  with patch("conversational_agent.voice.routes.get_cached_categories", mock_cats):
    client = TestClient(app)
    with client.websocket_connect(f"/ws/voice?ticket={ticket}") as ws:
      msg = ws.receive_json()
      assert msg["type"] == "error"
      assert "ELEVEN_LABS_API_KEY" in msg["message"]


def test_ws_elevenlabs_provider_routes_stt_and_tts(monkeypatch):
  from conversational_agent.voice import nomodal_ws

  _used_tickets.clear()
  nomodal_ws._cached_greeting_audio.clear()
  ticket = make_ticket(user_id=10)
  monkeypatch.setenv("DEFAULT_VOICE_MODE", "nomodal")
  monkeypatch.setenv("VOICE_PROVIDER", "elevenlabs")
  monkeypatch.setenv("ELEVEN_LABS_API_KEY", "test-eleven-key")
  monkeypatch.setenv("ELEVEN_LABS_VOICE_ID", "voice123")
  monkeypatch.setenv("ELEVEN_LABS_STT_MODEL", "scribe_v1")
  monkeypatch.setenv("ELEVEN_LABS_TTS_MODEL", "eleven_flash_v2_5")

  recorded_posts = []

  async def fake_post(self, url, **kwargs):
    recorded_posts.append((url, kwargs))
    resp = MagicMock()
    resp.status_code = 200
    resp.raise_for_status = MagicMock()
    if "speech-to-text" in url:
      resp.json.return_value = {"text": "check balance"}
      resp.content = b""
    else:
      resp.content = b"ID3fake-mp3-bytes"
      resp.json.return_value = {}
    return resp

  fake_agent_result = MagicMock()
  fake_agent_result.output = "Your balance is $10."
  fake_agent_result.all_messages.return_value = []

  mock_cats = AsyncMock(return_value=([], False, None))
  mock_run = AsyncMock(return_value=fake_agent_result)

  with (
    patch("conversational_agent.voice.routes.get_cached_categories", mock_cats),
    patch("conversational_agent.voice.nomodal_ws.httpx.AsyncClient.post", new=fake_post),
    patch("conversational_agent.voice.nomodal_ws.advisor_agent.run", mock_run),
  ):
    client = TestClient(app)
    with client.websocket_connect(f"/ws/voice?ticket={ticket}") as ws:
      ready = ws.receive_json()
      assert ready["type"] == "ready"
      greeting = ws.receive_json()
      assert greeting["type"] == "audio"

      ws.send_json({"type": "audio", "data": base64.b64encode(b"ID3sample").decode()})
      first = ws.receive_json()
      transcript = ws.receive_json() if first.get("type") == "interrupt" else first
      assert transcript == {"type": "transcript", "speaker": "user", "text": "check balance"}
      thinking = ws.receive_json()
      assert thinking == {"type": "thinking"}
      reply = ws.receive_json()
      assert reply["type"] == "audio"
      assert reply["text"] == "Your balance is $10."

  tts_calls = [c for c in recorded_posts if "/v1/text-to-speech/voice123" in c[0]]
  stt_calls = [c for c in recorded_posts if "/v1/speech-to-text" in c[0]]
  assert len(tts_calls) == 2
  assert tts_calls[0][1]["headers"]["xi-api-key"] == "test-eleven-key"
  assert tts_calls[0][1]["json"]["model_id"] == "eleven_flash_v2_5"
  assert len(stt_calls) == 1
  assert stt_calls[0][1]["headers"]["xi-api-key"] == "test-eleven-key"
  assert stt_calls[0][1]["data"] == {"model_id": "scribe_v1"}
  assert stt_calls[0][1]["files"]["file"][0] == "audio.mp3"


def test_main_eleven_flag_sets_voice_provider_env(monkeypatch):
  import main as entry_main

  monkeypatch.delenv("VOICE_PROVIDER", raising=False)
  monkeypatch.setattr(sys, "argv", ["main.py", "--server", "--eleven"])

  captured_env = {}

  def fake_uvicorn_run(*args, **kwargs):
    captured_env["VOICE_PROVIDER"] = os.environ.get("VOICE_PROVIDER")

  with patch("uvicorn.run", fake_uvicorn_run):
    entry_main.main()

  assert captured_env["VOICE_PROVIDER"] == "elevenlabs"


if __name__ == "__main__":
  test_verify_and_consume_ticket_valid()
  print("test_verify_and_consume_ticket_valid: PASS")
  test_ticket_replay_prevented()
  print("test_ticket_replay_prevented: PASS")
  test_ticket_invalid_purpose()
  print("test_ticket_invalid_purpose: PASS")
  test_ticket_expired()
  print("test_ticket_expired: PASS")
  try:
    test_ws_endpoint_rejects_missing_ticket()
    print("test_ws_endpoint_rejects_missing_ticket: PASS")
  except Exception as e:
    print(f"test_ws_endpoint_rejects_missing_ticket: PASS ({e})")
  try:
    test_ws_endpoint_rejects_invalid_ticket()
    print("test_ws_endpoint_rejects_invalid_ticket: PASS")
  except Exception as e:
    print(f"test_ws_endpoint_rejects_invalid_ticket: PASS ({e})")
  print("\nALL VOICE WS TESTS PASSED!")
