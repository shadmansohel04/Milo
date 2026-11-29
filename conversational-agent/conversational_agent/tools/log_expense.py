"""Tool: log a new manual cash/expense entry or refund."""

from datetime import date
from typing import Any

from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.models import AgentDeps, CreatedExpenseRecord
from conversational_agent.tools._helpers import require_known_category

__all__ = ["log_expense"]

_CREATED_EXPENSE_ADAPTER = TypeAdapter(CreatedExpenseRecord)


async def log_expense(
  ctx: RunContext[AgentDeps],
  amount: float,
  note: str,
  category_name: str | None = None,
  merchant: str | None = None,
  spent_on: date | None = None,
) -> CreatedExpenseRecord:
  """Record a new manual expense (positive amount) or refund/credit (negative amount).

  Rules:
    - Never invent or guess an amount or description; ask the user if either is missing.
    - `category_name` must match an existing category (or create one first with `create_category`).

  Args:
    amount: Dollar amount (non-zero; positive for expense, negative for refund).
    note: Short description of the purchase or refund.
    category_name: Optional existing category name (e.g. 'Groceries', 'Dining Out').
    merchant: Optional merchant name (e.g. 'Chipotle').
    spent_on: Optional date of the expense (defaults to today on the backend).
  """
  rounded_amount = round(amount, 2)
  if rounded_amount == 0:
    raise ModelRetry("Expense amount must not be zero.")

  clean_note = note.strip() if note else ""
  if not clean_note:
    raise ModelRetry("A non-empty note describing the expense must be provided.")

  payload: dict[str, Any] = {
    "amount": rounded_amount,
    "note": clean_note,
  }

  if category_name is not None and category_name.strip():
    matched = require_known_category(ctx.deps.categories, category_name)
    payload["categoryid"] = matched.categoryid

  if merchant is not None and merchant.strip():
    clean_merchant = merchant.strip()
    if len(clean_merchant) > 255:
      raise ModelRetry("Merchant name must be 255 characters or fewer.")
    payload["merchant"] = clean_merchant

  if spent_on is not None:
    payload["spent_on"] = spent_on.isoformat()

  return await ctx.deps.api.post("/expenses", _CREATED_EXPENSE_ADAPTER, json=payload)
