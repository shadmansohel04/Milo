"""Tool: look up the user's spending / expense history."""

from datetime import date

from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.models import AgentDeps, ExpenseRecord, SpendingLookupResult

__all__ = ["lookup_spending"]

_EXPENSE_LIST_ADAPTER = TypeAdapter(list[ExpenseRecord])
_DEFAULT_SPENDING_LIMIT = 40


async def lookup_spending(
  ctx: RunContext[AgentDeps],
  start_date: date | None = None,
  end_date: date | None = None,
  categoryid: int | None = None,
  merchant: str | None = None,
  offset: int = 0,
) -> SpendingLookupResult:
  """Read up to 40 of the signed-in user's expenses with optional date, category-ID, merchant, and offset filters."""
  if start_date is not None and end_date is not None and start_date > end_date:
    raise ModelRetry("start_date must be on or before end_date.")
  if offset < 0:
    raise ModelRetry("offset must be 0 or greater.")

  clean_merchant = merchant.strip() if merchant is not None else None
  if clean_merchant == "":
    clean_merchant = None

  params = {
    key: value
    for key, value in {
      "start_date": start_date.isoformat() if start_date is not None else None,
      "end_date": end_date.isoformat() if end_date is not None else None,
      "categoryid": categoryid,
      "merchant": clean_merchant,
      "limit": _DEFAULT_SPENDING_LIMIT + 1,
      "offset": offset if offset > 0 else None,
    }.items()
    if value is not None
  }

  rows = await ctx.deps.api.get("/expenses", _EXPENSE_LIST_ADAPTER, params=params)
  truncated = len(rows) > _DEFAULT_SPENDING_LIMIT
  expenses = rows[:_DEFAULT_SPENDING_LIMIT]
  return SpendingLookupResult(
    expenses=expenses,
    count=len(expenses),
    limit=_DEFAULT_SPENDING_LIMIT,
    truncated=truncated,
  )
