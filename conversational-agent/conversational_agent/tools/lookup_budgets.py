"""Tool: look up the user's monthly budgets."""

from datetime import date

from pydantic import TypeAdapter
from pydantic_ai import RunContext

from conversational_agent.models import AgentDeps, BudgetSummaryRecord

__all__ = ["lookup_budgets"]

_BUDGET_SUMMARY_ADAPTER = TypeAdapter(BudgetSummaryRecord)


async def lookup_budgets(
  ctx: RunContext[AgentDeps],
  month: date | None = None,
) -> BudgetSummaryRecord:
  """Read the user's monthly budget limits, actual spending by category, remaining budget, and days remaining."""
  params = {"month": month.isoformat()} if month is not None else None
  return await ctx.deps.api.get("/budgets", _BUDGET_SUMMARY_ADAPTER, params=params)
