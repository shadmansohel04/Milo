"""Tool: trigger an on-demand Plaid transaction sync for linked bank institutions."""

from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.models import (
  AccountRecord,
  AgentDeps,
  ItemSyncResult,
  SyncSummaryRecord,
  SyncTransactionsResult,
)

__all__ = ["sync_bank_transactions"]

_ACCOUNT_LIST_ADAPTER = TypeAdapter(list[AccountRecord])
_SYNC_SUMMARY_ADAPTER = TypeAdapter(SyncSummaryRecord)


async def sync_bank_transactions(
  ctx: RunContext[AgentDeps],
  item_id: str | None = None,
) -> SyncTransactionsResult:
  """Refresh transactions from connected Plaid bank institutions on demand.

  If `item_id` is omitted, syncs all active linked institutions returned by `/plaid/accounts`.
  Report if any institution returns `requires_reauth` so the user can reconnect it in the app.

  Args:
    item_id: Optional specific Plaid `item_id` to sync. Leave empty to sync all active links.
  """
  if item_id is not None and item_id.strip():
    target_items = [item_id.strip()]
  else:
    accounts = await ctx.deps.api.get("/plaid/accounts", _ACCOUNT_LIST_ADAPTER)
    target_items = list(
      dict.fromkeys(
        acct.item_id
        for acct in accounts
        if acct.is_active and acct.item_id
      )
    )
    if not target_items:
      raise ModelRetry("No active linked bank institutions were found to sync.")

  results: list[ItemSyncResult] = []
  for target_id in target_items:
    summary = await ctx.deps.api.post(
      f"/plaid/items/{target_id}/sync",
      _SYNC_SUMMARY_ADAPTER,
    )
    results.append(ItemSyncResult(item_id=target_id, **summary.model_dump()))

  return SyncTransactionsResult(
    items=results,
    total_added=sum(item.transactions_added for item in results),
    total_updated=sum(item.transactions_updated for item in results),
    total_removed=sum(item.transactions_removed for item in results),
  )
