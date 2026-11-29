"""Tool: update a category budget's self-healing flexibility tier or minimum floor."""

from typing import Any, Literal

from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.models import AgentDeps, BudgetRecord, BudgetSummaryRecord

__all__ = ["update_budget_rule"]

_BUDGET_ADAPTER = TypeAdapter(BudgetRecord)
_BUDGET_SUMMARY_ADAPTER = TypeAdapter(BudgetSummaryRecord)


async def update_budget_rule(
  ctx: RunContext[AgentDeps],
  category_name: str,
  flexibility: Literal["protected", "semi_flexible", "elastic"] | None = None,
  min_floor: float | None = None,
) -> BudgetRecord:
  """Update a top-level budgeted category's self-healing protection rule or floor.

  Args:
    category_name: Top-level category name (e.g. 'Travel', 'Food And Drink').
    flexibility: 'protected' (never raided), 'semi_flexible' (chronic surplus only), or 'elastic'.
    min_floor: Optional protected minimum dollar amount below which healing cannot cut.
  """
  if not category_name or not category_name.strip():
    raise ModelRetry("category_name is required.")
  if flexibility is None and min_floor is None:
    raise ModelRetry("Provide flexibility or min_floor to update.")
  if min_floor is not None and min_floor < 0:
    raise ModelRetry("min_floor must be 0 or greater.")

  summary = await ctx.deps.api.get("/budgets", _BUDGET_SUMMARY_ADAPTER)
  target_lower = category_name.strip().lower()
  matched = next(
    (g for g in summary.groups if g.name.strip().lower() == target_lower),
    None,
  )
  if matched is None or matched.budgetid is None:
    raise ModelRetry(
      f"No active monthly budget was found for '{category_name.strip()}'."
    )

  payload: dict[str, Any] = {}
  if flexibility is not None:
    payload["flexibility"] = flexibility
  if min_floor is not None:
    payload["min_floor"] = round(min_floor, 2)

  return await ctx.deps.api.patch(
    f"/budgets/{matched.budgetid}/rules",
    _BUDGET_ADAPTER,
    json=payload,
  )
