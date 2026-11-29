"""Tool: look up the user's current net worth."""

from pydantic import TypeAdapter
from pydantic_ai import RunContext

from conversational_agent.models import AgentDeps, NetWorthRecord

__all__ = ["lookup_net_worth"]

_NET_WORTH_ADAPTER = TypeAdapter(NetWorthRecord)


async def lookup_net_worth(ctx: RunContext[AgentDeps]) -> NetWorthRecord:
  """Get the user's current net worth, total assets (checking/savings/investments), and total liabilities (credit cards/loans)."""
  return await ctx.deps.api.get("/plaid/accounts/net-worth", _NET_WORTH_ADAPTER)
