"""Tool: create or update a monthly budget for a category by name."""

from typing import Any

from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.client import upsert_cached_category
from conversational_agent.models import AgentDeps, BudgetRecord, CategoryRecord

__all__ = ["create_budget"]

_BUDGET_ADAPTER = TypeAdapter(BudgetRecord)


async def create_budget(
  ctx: RunContext[AgentDeps],
  category_name: str,
  amount: float,
) -> BudgetRecord:
  """Create or update a monthly spending budget limit for a category by name.

  If a budget already exists for this category, it will automatically overwrite/update it with the new amount.
  If the category does not yet exist, it will automatically be created.

  Args:
    category_name: The name of the category to budget for (e.g. 'Groceries', 'Coffee', 'Gym').
    amount: The monthly budget limit in dollars (must be greater than 0).
  """
  if amount <= 0:
    raise ModelRetry("Budget amount must be greater than 0.")

  if not category_name or not category_name.strip():
    raise ModelRetry("A category name must be provided.")

  norm_name = category_name.strip()

  # Match against existing known categories (case-insensitive) if available
  matched_category = next(
    (c for c in ctx.deps.categories if c.name.lower() == norm_name.lower()),
    None,
  )

  payload: dict[str, Any] = {
    "amount": amount,
    "category_name": matched_category.name if matched_category else norm_name,
    "create_category_if_missing": True,
  }
  if matched_category is not None:
    payload["categoryid"] = matched_category.categoryid

  record = await ctx.deps.api.post("/budgets/upsert", _BUDGET_ADAPTER, json=payload)

  # Keep both the active session and the shared cache synchronized with new categories
  if record.categoryid not in {cat.categoryid for cat in ctx.deps.categories}:
    new_category = CategoryRecord(
      categoryid=record.categoryid,
      parent_categoryid=record.parent_categoryid,
      name=record.name,
    )
    ctx.deps.categories.append(new_category)
    upsert_cached_category(ctx.deps.access_token, new_category)

  return record
