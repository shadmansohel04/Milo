"""Short-lived in-memory cache for generated voice TTS audio payloads."""

import time
import uuid

_audio_cache: dict[str, tuple[float, bytes, str]] = {}
AUDIO_CACHE_TTL_SECONDS = 300  # 5 minutes
MAX_AUDIO_CACHE_ENTRIES = 256


def _evict_expired_audio(now: float) -> None:
  """Evict expired entries from the front of the insertion-ordered cache."""
  expired_keys: list[str] = []
  for audio_id, (created_at, _, _) in _audio_cache.items():
    if now - created_at > AUDIO_CACHE_TTL_SECONDS:
      expired_keys.append(audio_id)
    else:
      break
  for audio_id in expired_keys:
    _audio_cache.pop(audio_id, None)


def store_voice_audio(audio_bytes: bytes, content_type: str = "audio/mpeg") -> str:
  """Store audio in memory cache and return an audio_id."""
  now = time.time()
  _evict_expired_audio(now)

  while len(_audio_cache) >= MAX_AUDIO_CACHE_ENTRIES:
    oldest_key = next(iter(_audio_cache))
    _audio_cache.pop(oldest_key, None)

  audio_id = str(uuid.uuid4())
  _audio_cache[audio_id] = (now, audio_bytes, content_type)
  return audio_id


def get_cached_voice_audio(audio_id: str) -> tuple[bytes, str] | None:
  """Retrieve non-expired cached audio bytes and content type by audio_id."""
  entry = _audio_cache.get(audio_id)
  if not entry:
    return None

  created_at, audio_bytes, content_type = entry
  if time.time() - created_at > AUDIO_CACHE_TTL_SECONDS:
    _audio_cache.pop(audio_id, None)
    return None

  return audio_bytes, content_type
