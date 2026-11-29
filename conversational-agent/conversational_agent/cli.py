from typing import Any

from pydantic_ai.usage import UsageLimits

from conversational_agent.agent import advisor_agent, get_agent_deps
from conversational_agent.client import close_http_client
from conversational_agent.models import AgentDeps


async def run_text() -> None:
  safety_limits = UsageLimits(request_limit=20, output_tokens_limit=100000)
  try:
    deps = await get_agent_deps()
    await _chat_loop(deps, safety_limits)
  finally:
    await close_http_client()


async def _chat_loop(deps: AgentDeps, safety_limits: UsageLimits) -> None:
  history: list[Any] = []

  print("💬 Financial Advisor Ready! (type 'quit' to stop)\n")
  while True:
    user_text = input("You: ")
    if user_text.strip().lower() in ("quit", "exit"):
      break

    result = await advisor_agent.run(
      user_text,
      deps=deps,
      message_history=history,
      usage_limits=safety_limits,
    )

    print(f"\nAdvisor: {result.output}\n")
    history = result.all_messages()
