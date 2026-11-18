import os
import sys
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
os.environ["DATABASE_URL"] = "postgresql+asyncpg://user:pass@localhost:5432/testdb"
os.environ["JWT_SECRET_KEY"] = "x" * 32
os.environ["AGENT_SERVICE_URL"] = "http://127.0.0.1:8001"

import httpx
from app.chat.service import stream_chat_response


def collect_stream(gen):
  chunks = []
  while True:
    try:
      step = gen.__anext__()
      try:
        step.send(None)
      except StopIteration as e:
        chunks.append(e.value)
    except StopAsyncIteration:
      break
  return "".join(chunks)


def test_all():
  # 1. Missing token
  gen1 = stream_chat_response("hi", [], None)
  out1 = collect_stream(gen1)
  assert "event: error" in out1
  assert "Authorization bearer token is missing" in out1

  # 2. Agent connection error
  class ErrorStreamCtx:

    async def __aenter__(self):
      raise httpx.ConnectError("Connection refused")

    async def __aexit__(self, *args):
      pass

  class ErrorClient:

    def stream(self, *args, **kwargs):
      return ErrorStreamCtx()

  class FakeClientCtx:

    def __init__(self, client):
      self.client = client

    async def __aenter__(self):
      return self.client

    async def __aexit__(self, *args):
      pass

  with patch("app.chat.service.httpx.AsyncClient", return_value=FakeClientCtx(ErrorClient())):
    gen2 = stream_chat_response("hi", [], "valid-token")
    out2 = collect_stream(gen2)
    assert "event: error" in out2
    assert "Conversational agent service is unavailable" in out2

  # 3. Agent HTTP 500 error response
  class Error500Response:
    status_code = 500

    async def aread(self):
      return b'{"detail": "Rate limit reached"}'

  class Error500StreamCtx:

    async def __aenter__(self):
      return Error500Response()

    async def __aexit__(self, *args):
      pass

  class Error500Client:

    def stream(self, *args, **kwargs):
      return Error500StreamCtx()

  with patch("app.chat.service.httpx.AsyncClient", return_value=FakeClientCtx(Error500Client())):
    gen3 = stream_chat_response("hi", [], "valid-token")
    out3 = collect_stream(gen3)
    assert "event: error" in out3
    assert "Conversational agent returned HTTP 500: Rate limit reached" in out3

  # 4. Agent stream successful line forwarding
  class SuccessResponse:
    status_code = 200

    async def aiter_lines(self):
      yield "event: delta"
      yield 'data: {"text": "Hello from agent"}'
      yield ""
      yield "event: done"
      yield 'data: {"response": "Hello from agent", "actions": []}'
      yield ""

  class SuccessStreamCtx:

    async def __aenter__(self):
      return SuccessResponse()

    async def __aexit__(self, *args):
      pass

  class SuccessClient:

    def stream(self, *args, **kwargs):
      return SuccessStreamCtx()

  with patch("app.chat.service.httpx.AsyncClient", return_value=FakeClientCtx(SuccessClient())):
    gen4 = stream_chat_response("hi", [], "valid-token")
    out4 = collect_stream(gen4)
    assert "event: delta" in out4
    assert "Hello from agent" in out4
    assert "event: done" in out4

  print("ALL 4 BACKEND CHAT TESTS PASSED SUCCESSFULLY!")


if __name__ == "__main__":
  test_all()
