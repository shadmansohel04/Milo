"""Tool: update an existing manual expense or Plaid transaction."""

from datetime import date
from typing import Any, Literal

from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.models import AgentDeps, ExpenseRecord
from conversational_agent.tools._helpers import (
  require_known_category,
  validate_expense_source,
)

__all__ = ["update_expense"]

_EXPENSE_ADAPTER = TypeAdapter(ExpenseRecord)


async def update_expense(
  ctx: RunContext[AgentDeps],
  source: Literal["manual", "plaid"],
  item_id: int,
  category_name: str | None = None,
  clear_category: bool = False,
  merchant: str | None = None,
  description: str | None = None,
  amount: float | None = None,
  spent_on: date | None = None,
) -> ExpenseRecord:
  """Update fields on an existing manual expense or synced Plaid transaction.

  Rules:
    - Look up the item first via `lookup_spending` to get its exact `source` and `id`.
    - For `source='plaid'`, ONLY `category_name` (or `clear_category`), `merchant`, and `description`
      can be edited; `amount` and `spent_on` are immutable on Plaid bank transactions.
    - For `source='manual'`, all fields (`amount`, `spent_on`, `merchant`, `description`, category)
      can be updated.

  Args:
    source: 'manual' or 'plaid'.
    item_id: Numeric `id` from `lookup_spending`.
    category_name: Optional existing category name to assign.
    clear_category: Set True to remove the item's category (cannot combine with `category_name`).
    merchant: Optional updated merchant name (empty string clears a custom merchant override).
    description: Optional updated note/description.
    amount: Updated non-zero amount (manual expenses only).
    spent_on: Updated transaction date (manual expenses only).
  """
  norm_source = validate_expense_source(source)
  if item_id <= 0:
    raise ModelRetry("item_id must be a positive integer.")

  if norm_source == "plaid" and (amount is not None or spent_on is not None):
    raise ModelRetry(
      "Plaid transaction amounts and dates cannot be edited. "
      "Only category_name, clear_category, merchant, and description can be updated on Plaid items."
    )

  if clear_category and category_name is not None and category_name.strip():
    raise ModelRetry("Provide either category_name or clear_category=True, not both.")

  payload: dict[str, Any] = {}

  if clear_category:
    payload["categoryid"] = None
  elif category_name is not None and category_name.strip():
    matched = require_known_category(ctx.deps.categories, category_name)
    payload["categoryid"] = matched.categoryid

  if merchant is not None:
    clean_merchant = merchant.strip()
    if len(clean_merchant) > 255:
      raise ModelRetry("Merchant name must be 255 characters or fewer.")
    payload["merchant"] = clean_merchant or None

  if description is not None:
    clean_desc = description.strip()
    if not clean_desc:
      raise ModelRetry("Description cannot be blank.")
    payload["description"] = clean_desc

  if amount is not None:
    rounded_amount = round(amount, 2)
    if rounded_amount == 0:
      raise ModelRetry("Expense amount must not be zero.")
    payload["amount"] = rounded_amount

  if spent_on is not None:
    payload["spent_on"] = spent_on.isoformat()

  if not payload:
    raise ModelRetry(
      "Specify at least one field to update (category_name, clear_category, merchant, description, amount, or spent_on)."
    )

  return await ctx.deps.api.put(
    f"/expenses/{norm_source}/{item_id}",
    _EXPENSE_ADAPTER,
    json=payload,
  )
