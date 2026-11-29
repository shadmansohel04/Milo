from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.budgets.healing import schedule_healing_for_plaid_item
from app.db.database import get_db
from app.plaid.schemas import PlaidWebhookRequest, SyncSummary
from app.plaid.security import verify_plaid_webhook
from app.plaid.service import sync_plaid_item

router = APIRouter(dependencies=[Depends(verify_plaid_webhook)])


@router.post("/webhooks", response_model=SyncSummary)
async def post_plaid_webhook(
  webhook: PlaidWebhookRequest,
  db: Annotated[AsyncSession, Depends(get_db)],
  background_tasks: BackgroundTasks,
) -> SyncSummary:
  if (
    webhook.webhook_type != "TRANSACTIONS"
    or webhook.webhook_code != "SYNC_UPDATES_AVAILABLE"
  ):
    return SyncSummary(status="ignored")

  summary = await sync_plaid_item(db, webhook.item_id)
  if summary.status == "success" and (
    summary.transactions_added
    + summary.transactions_updated
    + summary.transactions_removed
  ) > 0:
    cursor_key = (
      f"plaid_webhook:{webhook.item_id}:{summary._sync_cursor}"
      if summary._sync_cursor
      else None
    )
    schedule_healing_for_plaid_item(
      background_tasks,
      db,
      webhook.item_id,
      trigger_source="plaid_webhook",
      idempotency_key=cursor_key,
      trigger_transaction_ids=summary._affected_transaction_ids,
      allow_auto_heal=not summary._is_initial_sync,
    )
  return summary
