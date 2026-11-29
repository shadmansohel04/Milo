"""Tool: delete a manual expense or hide a Plaid transaction from the feed."""

from typing import Literal

from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.models import AgentDeps, DeleteResultRecord
from conversational_agent.tools._helpers import validate_expense_source

__all__ = ["delete_expense"]

_DELETE_ADAPTER = TypeAdapter(DeleteResultRecord)


async def delete_expense(
  ctx: RunContext[AgentDeps],
  source: Literal["manual", "plaid"],
  item_id: int,
) -> DeleteResultRecord:
  """Delete a manual expense permanently, or hide a synced Plaid transaction from the feed.

  Rules:
    - Always look up the exact transaction first with `lookup_spending`, identify it clearly
      (merchant, amount, date, source), and get explicit user confirmation before calling this tool.

  Args:
    source: 'manual' or 'plaid'.
    item_id: Numeric `id` from `lookup_spending`.
  """
  norm_source = validate_expense_source(source)
  if item_id <= 0:
    raise ModelRetry("item_id must be a positive integer.")

  return await ctx.deps.api.delete(
    f"/expenses/{norm_source}/{item_id}",
    _DELETE_ADAPTER,
  )
