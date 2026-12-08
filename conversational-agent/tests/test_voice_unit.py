"""Unit tests for refactored voice modules (audio_store, ticket_auth, providers, sessions)."""

import asyncio
from contextlib import asynccontextmanager
import os
import sys
import time
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

import uuid
import jwt
from starlette.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
os.environ.setdefault("TEXT_MODEL", "test")
os.environ.setdefault("GEMINI_API_KEY", "fake-key")
os.environ.setdefault("GOOGLE_API_KEY", "fake-key")
os.environ.setdefault("JWT_SECRET_KEY", "x" * 32)
os.environ.setdefault("JWT_ALGORITHM", "HS256")

from conversational_agent.models import AgentDeps  # noqa: E402
from conversational_agent.server import app  # noqa: E402
from conversational_agent.voice import audio_store, nomodal_ws, providers, ticket_auth  # noqa: E402
from conversational_agent.voice.realtime_ws import run_realtime_ws  # noqa: E402


def _make_ticket(user_id: int = 1) -> str:
  now = time.time()
  payload = {
    "sub": str(user_id),
    "jti": str(uuid.uuid4()),
    "purpose": "voice_session",
    "user_token": "mock-user-token",
    "iat": int(now),
    "exp": int(now + 60),
  }
  return jwt.encode(payload, os.environ["JWT_SECRET_KEY"], algorithm="HS256")


class TestAudioStore(unittest.TestCase):
  def setUp(self) -> None:
    audio_store._audio_cache.clear()

  def test_expired_audio_returns_none_on_read(self) -> None:
    audio_id = audio_store.store_voice_audio(b"old-audio")
    created_at, payload, content_type = audio_store._audio_cache[audio_id]
    audio_store._audio_cache[audio_id] = (
      created_at - audio_store.AUDIO_CACHE_TTL_SECONDS - 1,
      payload,
      content_type,
    )

    self.assertIsNone(audio_store.get_cached_voice_audio(audio_id))
    self.assertNotIn(audio_id, audio_store._audio_cache)

  def test_store_evicts_expired_and_enforces_max_entries(self) -> None:
    with patch.object(audio_store, "MAX_AUDIO_CACHE_ENTRIES", 2):
      first = audio_store.store_voice_audio(b"one")
      second = audio_store.store_voice_audio(b"two")
      third = audio_store.store_voice_audio(b"three")

    self.assertIsNone(audio_store.get_cached_voice_audio(first))
    self.assertIsNotNone(audio_store.get_cached_voice_audio(second))
    self.assertIsNotNone(audio_store.get_cached_voice_audio(third))


class TestTicketHeapEviction(unittest.TestCase):
  def setUp(self) -> None:
    ticket_auth._used_tickets.clear()
    ticket_auth._ticket_expiries.clear()

  def test_evict_expired_tickets_preserves_active_nonces(self) -> None:
    now = time.time()
    ticket_auth._used_tickets["expired-jti"] = now - 10
    ticket_auth._used_tickets["active-jti"] = now + 60
    ticket_auth._ticket_expiries.extend([(now - 10, "expired-jti"), (now + 60, "active-jti")])

    ticket_auth._evict_expired_tickets(now)
    self.assertNotIn("expired-jti", ticket_auth._used_tickets)
    self.assertIn("active-jti", ticket_auth._used_tickets)


class TestProviders(unittest.TestCase):
  def test_guess_audio_filename(self) -> None:
    self.assertEqual(providers.guess_audio_filename(b"\x00\x00\x00\x20ftypM4A "), "audio.m4a")
    self.assertEqual(providers.guess_audio_filename(b"RIFF1234WAVE"), "audio.wav")
    self.assertEqual(providers.guess_audio_filename(b"ID3sample"), "audio.mp3")

  def test_load_speech_provider_deepgram_and_missing_key(self) -> None:
    with patch.dict(os.environ, {"VOICE_PROVIDER": "deepgram", "DEEPGRAM_API_KEY": "dg-key"}):
      os.environ.pop("DEEPGRAM_TTS_MODEL", None)
      prov = providers.load_speech_provider()
      self.assertIsInstance(prov, providers.DeepgramProvider)
      self.assertEqual(prov.cache_key, "deepgram:aura-asteria-en")

    with patch.dict(os.environ, {"VOICE_PROVIDER": "deepgram"}, clear=False):
      os.environ.pop("DEEPGRAM_API_KEY", None)
      with self.assertRaises(ValueError) as ctx:
        providers.load_speech_provider()
      self.assertIn("DEEPGRAM_API_KEY", str(ctx.exception))


class TestNoModalWsFlows(unittest.TestCase):
  def setUp(self) -> None:
    ticket_auth._used_tickets.clear()
    ticket_auth._ticket_expiries.clear()
    nomodal_ws._cached_greeting_audio.clear()
    audio_store._audio_cache.clear()

  def test_binary_audio_empty_stt_stop_and_text_prompt(self) -> None:
    ticket = _make_ticket(user_id=7)
    stt_responses = iter(["", "check net worth"])

    async def fake_post(self, url, **kwargs):
      resp = MagicMock()
      resp.status_code = 200
      resp.raise_for_status = MagicMock()
      if "listen" in url:
        text = next(stt_responses)
        resp.json.return_value = {
          "results": {"channels": [{"alternatives": [{"transcript": text}]}]}
        }
        resp.content = b""
      else:
        resp.content = b"ID3mp3-audio-bytes"
        resp.json.return_value = {}
      return resp

    fake_result = MagicMock()
    fake_result.output = "Net worth is $100."
    fake_result.all_messages.return_value = []

    env = {
      "DEFAULT_VOICE_MODE": "nomodal",
      "VOICE_PROVIDER": "deepgram",
      "DEEPGRAM_API_KEY": "dg-test",
    }
    with (
      patch.dict(os.environ, env),
      patch("conversational_agent.voice.routes.get_cached_categories", AsyncMock(return_value=([], 0.0, True))),
      patch("conversational_agent.voice.nomodal_ws.httpx.AsyncClient.post", new=fake_post),
      patch("conversational_agent.voice.nomodal_ws.advisor_agent.run", AsyncMock(return_value=fake_result)),
    ):
      client = TestClient(app)
      with client.websocket_connect(f"/ws/voice?ticket={ticket}") as ws:
        self.assertEqual(ws.receive_json()["type"], "ready")
        greeting = ws.receive_json()
        self.assertEqual(greeting["type"], "audio")

        # Verify greeting audio endpoint serves the cached MP3
        audio_path = greeting["audio_url"].split(":8001")[-1]
        if audio_path.startswith("http"):
          audio_path = "/" + audio_path.split("/", 3)[-1]
        audio_resp = client.get(audio_path)
        self.assertEqual(audio_resp.status_code, 200)
        self.assertEqual(audio_resp.content, b"ID3mp3-audio-bytes")

        # Binary audio with empty transcript interrupts speaking & emits 'listening'
        ws.send_bytes(b"RIFFsilent")
        self.assertEqual(ws.receive_json(), {"type": "interrupt"})
        self.assertEqual(ws.receive_json(), {"type": "listening"})

        # Text prompt runs agent turn
        ws.send_json({"type": "text_prompt", "text": "hello"})
        self.assertEqual(ws.receive_json(), {"type": "transcript", "speaker": "user", "text": "hello"})
        self.assertEqual(ws.receive_json(), {"type": "thinking"})
        reply = ws.receive_json()
        self.assertEqual(reply["type"], "audio")
        self.assertEqual(reply["text"], "Net worth is $100.")

        # Explicit stop interrupts speaking
        ws.send_json({"type": "stop"})
        self.assertEqual(ws.receive_json(), {"type": "interrupt"})


class TestRealtimeWsLifecycle(unittest.IsolatedAsyncioTestCase):
  async def test_disconnect_cancels_hanging_model_streams(self) -> None:
    sent_messages: list[dict] = []

    class FakeWebSocket:
      async def send_json(self, data: dict) -> None:
        sent_messages.append(data)

      async def send_bytes(self, data: bytes) -> None:
        pass

      async def receive(self) -> dict:
        return {"type": "websocket.disconnect"}

    class HangingSession:
      async def send_audio(self, data: bytes) -> None:
        pass

      async def stream_audio(self):
        await asyncio.sleep(60)
        yield b""

      async def stream_transcripts(self):
        await asyncio.sleep(60)
        if False:
          yield None

    class FakeAdvisor:
      @asynccontextmanager
      async def session(self, handle_barge_in: bool = True):
        yield HangingSession()

    fake_config = MagicMock(
      advisor=FakeAdvisor(),
      in_sample_rate=16000,
      out_sample_rate=24000,
    )
    deps = AgentDeps(api_base_url="http://127.0.0.1:8000", access_token="tok", categories=[])

    with patch("conversational_agent.voice.realtime_ws.build_realtime_session", return_value=fake_config):
      await asyncio.wait_for(run_realtime_ws(FakeWebSocket(), deps), timeout=1.0)

    self.assertEqual(sent_messages[0]["type"], "ready")
    self.assertEqual(sent_messages[0]["mode"], "realtime")
