"""Shared realtime advisor configuration for CLI and WebSocket voice modes."""

from dataclasses import dataclass
import os
from typing import Any

from pydantic_ai.realtime import infer_realtime_model
from pydantic_ai.usage import UsageLimits

from conversational_agent.agent import (
  REALTIME_VOICE_INSTRUCTIONS,
  advisor_agent,
  get_realtime_model_settings,
)
from conversational_agent.models import AgentDeps

DEFAULT_REALTIME_MODEL = "google:gemini-3.8-live"
REALTIME_USAGE_LIMITS = UsageLimits(request_limit=20, total_tokens_limit=8000)


@dataclass(frozen=True, slots=True)
class RealtimeSessionConfig:
  """Configured realtime advisor instance and negotiated audio sample rates."""

  advisor: Any
  model_name: str
  in_sample_rate: int
  out_sample_rate: int


def build_realtime_session(
  deps: AgentDeps,
  *,
  require_env: bool = False,
) -> RealtimeSessionConfig:
  """Build a realtime advisor session and extract its input/output sample rates."""
  model_name = os.getenv("REALTIME_MODEL")
  if not model_name:
    if require_env:
      raise ValueError(
        "REALTIME_MODEL is not set in your .env file. "
        "Please set REALTIME_MODEL in conversational-agent/.env "
        "(e.g. REALTIME_MODEL=google:gemini-3.8-live or REALTIME_MODEL=openai:gpt-4o-mini-realtime-preview)."
      )
    model_name = DEFAULT_REALTIME_MODEL

  realtime_model = infer_realtime_model(model_name)
  in_sample_rate = realtime_model.profile.get("audio_input_sample_rate", 16000)
  out_sample_rate = realtime_model.profile.get("audio_output_sample_rate", 24000)

  realtime_advisor = advisor_agent.realtime(
    model_name,
    deps=deps,
    model_settings=get_realtime_model_settings(),
    usage_limits=REALTIME_USAGE_LIMITS,
    instructions=REALTIME_VOICE_INSTRUCTIONS,
  )
  return RealtimeSessionConfig(
    advisor=realtime_advisor,
    model_name=model_name,
    in_sample_rate=in_sample_rate,
    out_sample_rate=out_sample_rate,
  )
