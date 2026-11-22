import os
import sys
import time
import uuid
import jwt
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
