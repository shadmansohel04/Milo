import json
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
os.environ["TEXT_MODEL"] = "test"
os.environ["GEMINI_API_KEY"] = "fake-key"
os.environ["GOOGLE_API_KEY"] = "fake-key"

from conversational_agent.server import (
  ChatRequest,
  chat_endpoint,
  get_cached_categories,
  _category_cache,
)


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


def test_category_caching():
  import time
  from conversational_agent.models import CategoryRecord

  _category_cache.clear()

  # Pre-seed cache
  fake_token = "cached-token-123"
  fake_cats = [CategoryRecord(categoryid=1, parent_categoryid=None, name="Groceries")]
  _category_cache[fake_token] = (time.time(), fake_cats)

  # Fetch should be a cache hit (step coroutine without event loop)
  coro = get_cached_categories("http://fake-api", fake_token)
  try:
    coro.send(None)
  except StopIteration as e:
    cats, elapsed, is_hit = e.value
    assert is_hit is True
    assert elapsed == 0.0
    assert len(cats) == 1
    assert cats[0].name == "Groceries"
  print("test_category_caching: PASS")


if __name__ == "__main__":
  test_server_requires_bearer_token()
  test_category_caching()
