"""Tool: look up the user's linked bank accounts."""

from pydantic import TypeAdapter
from pydantic_ai import RunContext

from conversational_agent.models import AccountRecord, AgentDeps

__all__ = ["lookup_accounts"]

_ACCOUNT_LIST_ADAPTER = TypeAdapter(list[AccountRecord])


async def lookup_accounts(ctx: RunContext[AgentDeps]) -> list[AccountRecord]:
  """Read the user's linked bank accounts (checking, savings, credit cards) with balances and limits."""
  return await ctx.deps.api.get("/plaid/accounts", _ACCOUNT_LIST_ADAPTER)
