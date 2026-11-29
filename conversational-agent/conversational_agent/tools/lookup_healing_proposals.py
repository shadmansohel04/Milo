"""Tool: inspect self-healing budget proposals, applied rebalances, and chronic drift tips."""

from datetime import date

from pydantic import TypeAdapter
from pydantic_ai import RunContext

from conversational_agent.models import AgentDeps, HealingOverviewRecord

__all__ = ["lookup_healing_proposals"]

_HEALING_OVERVIEW_ADAPTER = TypeAdapter(HealingOverviewRecord)


async def lookup_healing_proposals(
  ctx: RunContext[AgentDeps],
  month: date | None = None,
  refresh: bool = False,
) -> HealingOverviewRecord:
  """Read self-healing budget proposals, applied monthly transfers, and chronic drift suggestions.

  Args:
    month: Optional date inside the month to inspect (defaults to current month).
    refresh: Set True to force an immediate recalculation before returning proposals.
  """
  params = {"month": month.isoformat()} if month is not None else None
  if refresh:
    return await ctx.deps.api.post(
      "/budgets/healing/evaluate",
      _HEALING_OVERVIEW_ADAPTER,
      params=params,
    )
  return await ctx.deps.api.get(
    "/budgets/healing/proposals",
    _HEALING_OVERVIEW_ADAPTER,
    params=params,
  )
