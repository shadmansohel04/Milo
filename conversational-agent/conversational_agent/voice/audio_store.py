import time
import uuid

_audio_cache: dict[str, tuple[float, bytes, str]] = {}
AUDIO_CACHE_TTL_SECONDS = 300  # 5 minutes


def store_voice_audio(audio_bytes: bytes, content_type: str = "audio/mpeg") -> str:
  """Store audio in memory cache and return an audio_id."""
  now = time.time()
  expired = [k for k, (t, _, _) in _audio_cache.items() if now - t > AUDIO_CACHE_TTL_SECONDS]
  for k in expired:
    _audio_cache.pop(k, None)

  audio_id = str(uuid.uuid4())
  _audio_cache[audio_id] = (now, audio_bytes, content_type)
  return audio_id


def get_cached_voice_audio(audio_id: str) -> tuple[bytes, str] | None:
  """Retrieve cached audio bytes and content type by audio_id."""
  entry = _audio_cache.get(audio_id)
  if not entry:
    return None
  _, audio_bytes, content_type = entry
  return audio_bytes, content_type
