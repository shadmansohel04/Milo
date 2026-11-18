import json
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
os.environ["TEXT_MODEL"] = "test"
os.environ["GEMINI_API_KEY"] = "fake-key"
os.environ["GOOGLE_API_KEY"] = "fake-key"

from conversational_agent.server import ChatRequest, chat_endpoint


def test_server_requires_bearer_token():
  from fastapi import HTTPException

  body = ChatRequest(message="Hello")
  coro = chat_endpoint(body=body, authorization=None)
  try:
    coro.send(None)
    assert False, "Should have raised HTTPException"
  except HTTPException as exc:
    assert exc.status_code == 401
    assert "Bearer access token required" in exc.detail
  print("test_server_requires_bearer_token: PASS")


if __name__ == "__main__":
  test_server_requires_bearer_token()
