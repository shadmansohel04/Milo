"""Safe PyAudio device and stream lifecycle helpers for CLI voice modes."""

from collections.abc import Iterator
from contextlib import contextmanager

import pyaudio


@contextmanager
def open_pyaudio_device() -> Iterator[pyaudio.PyAudio]:
  """Initialize PyAudio and ensure termination on exit."""
  pya = pyaudio.PyAudio()
  try:
    yield pya
  finally:
    pya.terminate()


@contextmanager
def open_audio_stream(
  pya: pyaudio.PyAudio,
  *,
  rate: int,
  is_input: bool,
  frames_per_buffer: int = 1024,
) -> Iterator[pyaudio.Stream]:
  """Open a 16-bit mono PyAudio stream and guarantee stop/close cleanup."""
  kwargs: dict = {
    "format": pyaudio.paInt16,
    "channels": 1,
    "rate": rate,
    "input" if is_input else "output": True,
  }
  if is_input:
    kwargs["frames_per_buffer"] = frames_per_buffer

  stream = pya.open(**kwargs)
  try:
    yield stream
  finally:
    stream.stop_stream()
    stream.close()
