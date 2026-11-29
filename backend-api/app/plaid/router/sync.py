from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import CurrentUser
from app.budgets.healing import schedule_healing_for_user
from app.db.database import get_db
from app.plaid.schemas import SyncSummary
from app.plaid.service import sync_plaid_item

router = APIRouter()


@router.post("/items/{item_id}/sync", response_model=SyncSummary)
async def post_item_sync(
  item_id: str,
  current_user: CurrentUser,
  db: Annotated[AsyncSession, Depends(get_db)],
  background_tasks: BackgroundTasks,
) -> SyncSummary:
  summary = await sync_plaid_item(db, item_id, current_user.userid)
  if summary.status == "success" and (
    summary.transactions_added
    + summary.transactions_updated
    + summary.transactions_removed
  ) > 0:
    cursor_key = f"plaid_sync:{item_id}:{summary._sync_cursor}" if summary._sync_cursor else None
    schedule_healing_for_user(
      background_tasks,
      db,
      current_user.userid,
      trigger_source="plaid_sync",
      idempotency_key=cursor_key,
      trigger_transaction_ids=summary._affected_transaction_ids,
      allow_auto_heal=not summary._is_initial_sync,
    )
  return summary
