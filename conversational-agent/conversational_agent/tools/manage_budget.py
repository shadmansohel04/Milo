"""Tool: set, update, or delete category and overall monthly budgets."""

from typing import Any, Literal

from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.models import (
  AgentDeps,
  BudgetRecord,
  BudgetSummaryRecord,
  CategoryRecord,
  DeleteResultRecord,
  OverallBudgetRecord,
)
from conversational_agent.tools._helpers import resolve_category, sync_new_category

__all__ = ["manage_budget"]

_BUDGET_ADAPTER = TypeAdapter(BudgetRecord)
_BUDGET_SUMMARY_ADAPTER = TypeAdapter(BudgetSummaryRecord)
_OVERALL_BUDGET_ADAPTER = TypeAdapter(OverallBudgetRecord)
_DELETE_ADAPTER = TypeAdapter(DeleteResultRecord)


def _require_positive_amount(amount: float | None, context_label: str) -> float:
  if amount is None or round(amount, 2) <= 0:
    raise ModelRetry(f"A positive dollar amount (> 0) is required to {context_label}.")
  return round(amount, 2)


def _require_category_name(category_name: str | None) -> str:
  if not category_name or not category_name.strip():
    raise ModelRetry("A non-empty category_name must be provided for category budgets.")
  return category_name.strip()


async def _set_category_budget(
  ctx: RunContext[AgentDeps],
  category_name: str | None,
  amount: float | None,
) -> BudgetRecord:
  norm_name = _require_category_name(category_name)
  valid_amount = _require_positive_amount(amount, "set a category budget")

  matched = resolve_category(ctx.deps.categories, norm_name)
  payload: dict[str, Any] = {
    "amount": valid_amount,
    "category_name": matched.name if matched else norm_name,
    "create_category_if_missing": True,
  }
  if matched is not None:
    payload["categoryid"] = matched.categoryid

  record = await ctx.deps.api.post("/budgets/upsert", _BUDGET_ADAPTER, json=payload)
  sync_new_category(
    ctx,
    CategoryRecord(
      categoryid=record.categoryid,
      parent_categoryid=record.parent_categoryid,
      name=record.name,
      icon=record.icon,
    ),
  )
  return record


async def _delete_category_budget(
  ctx: RunContext[AgentDeps],
  category_name: str | None,
) -> DeleteResultRecord:
  norm_name = _require_category_name(category_name)
  summary = await ctx.deps.api.get("/budgets", _BUDGET_SUMMARY_ADAPTER)

  target_lower = norm_name.lower()
  matched_group = next(
    (g for g in summary.groups if g.name.strip().lower() == target_lower),
    None,
  )
  if matched_group is None:
    for group in summary.groups:
      if any(c.name.strip().lower() == target_lower for c in group.children):
        raise ModelRetry(
          f"'{norm_name}' is a subcategory under '{group.name}'; budgets are set on top-level categories."
        )
    raise ModelRetry(f"No monthly budget was found for '{norm_name}'.")

  if matched_group.budgetid is None or matched_group.budgetid <= 0:
    raise ModelRetry(f"Category '{matched_group.name}' does not have an active monthly budget.")

  return await ctx.deps.api.delete(f"/budgets/{matched_group.budgetid}", _DELETE_ADAPTER)


async def manage_budget(
  ctx: RunContext[AgentDeps],
  action: Literal["set_category", "delete_category", "set_overall", "clear_overall"],
  category_name: str | None = None,
  amount: float | None = None,
) -> BudgetRecord | OverallBudgetRecord | DeleteResultRecord:
  """Create, update, or remove a monthly category budget or overall monthly spending cap.

  Rules:
    - Never assume or invent a budget amount; ask the user first if not provided.
    - Ask the user for explicit confirmation before calling `delete_category` or `clear_overall`.
    - `set_category` overwrites an existing budget for that category or creates the top-level
      category automatically if missing.

  Args:
    action: One of 'set_category', 'delete_category', 'set_overall', or 'clear_overall'.
    category_name: Required for 'set_category' and 'delete_category' (e.g. 'Groceries').
    amount: Positive dollar limit required for 'set_category' and 'set_overall'.
  """
  if action == "set_category":
    return await _set_category_budget(ctx, category_name, amount)
  if action == "delete_category":
    return await _delete_category_budget(ctx, category_name)
  if action == "set_overall":
    valid_amount = _require_positive_amount(amount, "set the overall monthly budget")
    return await ctx.deps.api.put(
      "/budgets/overall",
      _OVERALL_BUDGET_ADAPTER,
      json={"amount": valid_amount},
    )
  if action == "clear_overall":
    return await ctx.deps.api.put(
      "/budgets/overall",
      _OVERALL_BUDGET_ADAPTER,
      json={"amount": None},
    )
  raise ModelRetry(
    "Invalid budget action. Use 'set_category', 'delete_category', 'set_overall', or 'clear_overall'."
  )
