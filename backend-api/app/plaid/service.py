import json
from datetime import date
from decimal import Decimal
from typing import Any

import plaid
from plaid.model.country_code import CountryCode
from plaid.model.item_public_token_exchange_request import ItemPublicTokenExchangeRequest
from plaid.model.link_token_create_request import LinkTokenCreateRequest
from plaid.model.link_token_create_request_user import LinkTokenCreateRequestUser
from plaid.model.personal_finance_category_version import PersonalFinanceCategoryVersion
from plaid.model.products import Products
from plaid.model.transactions_sync_request import TransactionsSyncRequest
from plaid.model.transactions_sync_request_options import TransactionsSyncRequestOptions
from sqlalchemy import delete, exists, func, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.plaid.client import get_plaid_client
from app.plaid.models import PlaidAccount, PlaidItem, PlaidTransaction
from app.plaid.schemas import SyncSummary
from app.plaid.security import (
  decrypt_access_token,
  encrypt_access_token,
  get_access_token_cipher,
)


class PlaidApiError(RuntimeError):
  pass


class PlaidInvalidPublicTokenError(PlaidApiError):
  pass


class PlaidItemNotFoundError(LookupError):
  pass


def _is_transfer_category(detailed: str | None) -> bool:
  if not detailed:
    return False
  return (
    detailed.startswith("TRANSFER_IN")
    or detailed.startswith("TRANSFER_OUT")
    or detailed == "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT"
  )


def _to_decimal(val: Any) -> Decimal | None:
  if val is None:
    return None
  if isinstance(val, Decimal):
    return val
  try:
    return Decimal(str(val))
  except (ArithmeticError, ValueError, TypeError):
    return None


def _enum_str(val: Any) -> str | None:
  if val is None:
    return None
  if hasattr(val, "value"):
    return str(val.value)
  return str(val)


async def create_link_token(user_id: int) -> str:
  client = get_plaid_client()
  kwargs: dict[str, Any] = {
    "user": LinkTokenCreateRequestUser(client_user_id=str(user_id)),
    "client_name": "Milo",
    "products": [Products("transactions")],
    "country_codes": [CountryCode("US")],
    "language": "en",
  }
  if settings.plaid_webhook_url:
    kwargs["webhook"] = settings.plaid_webhook_url

  request = LinkTokenCreateRequest(**kwargs)

  try:
    response = await run_in_threadpool(client.link_token_create, request)
  except plaid.ApiException as exc:
    raise PlaidApiError("Unable to create Plaid Link token") from exc

  return response.link_token


async def create_update_link_token(
  db: AsyncSession,
  user_id: int,
  item_id: str,
) -> str:
  item = await db.scalar(
    select(PlaidItem).where(
      PlaidItem.item_id == item_id,
      PlaidItem.user_id == user_id,
    )
  )
  if item is None:
    raise PlaidItemNotFoundError

  access_token = decrypt_access_token(item.access_token, get_access_token_cipher())
  request = LinkTokenCreateRequest(
    client_name="Milo",
    user=LinkTokenCreateRequestUser(client_user_id=str(user_id)),
    country_codes=[CountryCode("US")],
    language="en",
    access_token=access_token,
  )
  try:
    response = await run_in_threadpool(get_plaid_client().link_token_create, request)
  except plaid.ApiException as exc:
    raise PlaidApiError("Unable to create Plaid Link update token") from exc
  return response.link_token


async def exchange_public_token(
  db: AsyncSession,
  user_id: int,
  public_token: str,
) -> str:
  cipher = get_access_token_cipher()
  client = get_plaid_client()
  request = ItemPublicTokenExchangeRequest(public_token=public_token)

  try:
    response = await run_in_threadpool(client.item_public_token_exchange, request)
  except plaid.ApiException as exc:
    if _get_error_code(exc) == "INVALID_PUBLIC_TOKEN":
      raise PlaidInvalidPublicTokenError from exc
    raise PlaidApiError("Unable to exchange Plaid public token") from exc

  encrypted_access_token = encrypt_access_token(response.access_token, cipher)
  statement = insert(PlaidItem).values(
    user_id=user_id,
    item_id=response.item_id,
    access_token=encrypted_access_token,
  )
  statement = statement.on_conflict_do_update(
    index_elements=[PlaidItem.item_id],
    set_={
      "access_token": encrypted_access_token,
      "requires_reauth": False,
    },
  )
  await db.execute(statement)
  await db.commit()

  return response.item_id


async def sync_plaid_item(
  db: AsyncSession,
  item_id: str,
  user_id: int | None = None,
) -> SyncSummary:
  item_query = select(PlaidItem).where(PlaidItem.item_id == item_id)
  if user_id is not None:
    item_query = item_query.where(PlaidItem.user_id == user_id)
  item = await db.scalar(item_query)
  if item is None:
    return SyncSummary(status="not_found")
  if item.requires_reauth:
    return SyncSummary(
      status="requires_reauth",
      failure_reason="ITEM_LOGIN_REQUIRED",
    )

  lock_result = await db.execute(
    update(PlaidItem)
    .where(
      PlaidItem.id == item.id,
      (PlaidItem.sync_started_at.is_(None))
      | (PlaidItem.sync_started_at < func.now() - text("interval '15 minutes'")),
    )
    .values(sync_started_at=func.now())
    .returning(PlaidItem.id)
  )
  if lock_result.scalar_one_or_none() is None:
    return SyncSummary(status="already_syncing")
  await db.commit()

  summary = SyncSummary(status="success")
  summary._is_initial_sync = item.cursor is None
  affected_ids: list[str] = []
  try:
    access_token = decrypt_access_token(
      item.access_token,
      get_access_token_cipher(),
    )
    plaid_client = get_plaid_client()
    cursor = item.cursor

    while True:
      request_values: dict[str, Any] = {"access_token": access_token}
      if cursor is not None:
        request_values["cursor"] = cursor
      request = TransactionsSyncRequest(
        **request_values,
        options=TransactionsSyncRequestOptions(
          include_personal_finance_category=True,
          personal_finance_category_version=PersonalFinanceCategoryVersion("v2"),
        ),
      )
      try:
        response = await run_in_threadpool(plaid_client.transactions_sync, request)
      except plaid.ApiException as exc:
        error_code = _get_error_code(exc)
        if error_code in {
          "ITEM_LOGIN_REQUIRED",
          "ITEM_PERMISSION_ERROR",
          "USER_PERMISSION_REVOKED",
        }:
          await db.execute(
            update(PlaidItem)
            .where(PlaidItem.id == item.id)
            .values(requires_reauth=True)
          )
          await db.commit()
          return SyncSummary(
            status="requires_reauth",
            failure_reason=error_code,
          )
        raise PlaidApiError("Unable to sync Plaid transactions") from exc

      raw_accounts = getattr(response, "accounts", None) or []
      accounts = list(raw_accounts) if raw_accounts else []
      if accounts:
        accounts_imported = await _upsert_accounts(db, item.id, accounts)
        summary.accounts_imported += accounts_imported

      added = list(response.added)
      modified = list(response.modified)
      for tx in [*added, *modified]:
        tx_id = _transaction_value(tx, "transaction_id")
        if tx_id:
          affected_ids.append(str(tx_id))
      await _upsert_transactions(db, item.id, [*added, *modified])
      summary.transactions_added += len(added)
      summary.transactions_updated += len(modified)
      summary.transactions_removed += await _remove_transactions(
        db, item.id, response.removed
      )

      cursor = response.next_cursor
      await db.execute(
        update(PlaidItem).where(PlaidItem.id == item.id).values(cursor=cursor)
      )
      await db.commit()
      if not response.has_more:
        break

    summary._affected_transaction_ids = list(dict.fromkeys(affected_ids))
    summary._sync_cursor = cursor
    return summary
  finally:
    await db.rollback()
    await db.execute(
      update(PlaidItem)
      .where(PlaidItem.id == item.id)
      .values(sync_started_at=None)
    )
    await db.commit()


async def _upsert_accounts(
  db: AsyncSession,
  plaid_item_id: int,
  accounts: list[Any],
) -> int:
  values_by_id: dict[str, dict[str, Any]] = {}
  for account in accounts:
    values = _account_values(account)
    if values.get("account_id"):
      values_by_id[values["account_id"]] = values

  values = list(values_by_id.values())
  if not values:
    return 0

  for offset in range(0, len(values), 500):
    chunk = values[offset : offset + 500]
    insert_stmt = insert(PlaidAccount).values(
      [{"plaid_item_id": plaid_item_id, **row} for row in chunk]
    )
    update_values = {
      column: insert_stmt.excluded[column]
      for column in chunk[0]
      if column not in {"account_id", "plaid_item_id", "is_active"}
    }
    update_values["updated_at"] = func.now()
    await db.execute(
      insert_stmt.on_conflict_do_update(
        index_elements=[PlaidAccount.account_id],
        set_=update_values,
      )
    )
  return len(values)


def _account_values(account: Any) -> dict[str, Any]:
  balances = _account_value(account, "balances")
  current_bal = _account_value(balances, "current") if balances is not None else None
  avail_bal = _account_value(balances, "available") if balances is not None else None
  limit_bal = _account_value(balances, "limit") if balances is not None else None
  iso_code = _account_value(balances, "iso_currency_code") if balances is not None else None
  unofficial_code = (
    _account_value(balances, "unofficial_currency_code") if balances is not None else None
  )

  return {
    "account_id": _account_value(account, "account_id"),
    "name": _account_value(account, "name") or "Account",
    "official_name": _account_value(account, "official_name"),
    "type": _enum_str(_account_value(account, "type")) or "other",
    "subtype": _enum_str(_account_value(account, "subtype")),
    "mask": _account_value(account, "mask"),
    "current_balance": _to_decimal(current_bal),
    "available_balance": _to_decimal(avail_bal),
    "credit_limit": _to_decimal(limit_bal),
    "iso_currency_code": iso_code,
    "unofficial_currency_code": unofficial_code,
  }


def _account_value(account: Any, field: str) -> Any:
  if isinstance(account, dict):
    return account.get(field)
  return getattr(account, field, None)


async def _upsert_transactions(
  db: AsyncSession,
  plaid_item_id: int,
  transactions: list[Any],
) -> None:
  values_by_id: dict[str, dict[str, Any]] = {}
  for transaction in transactions:
    values = _transaction_values(transaction)
    values_by_id[values["transaction_id"]] = values

  values = list(values_by_id.values())
  for row in values:
    pending_transaction_id = row["pending_transaction_id"]
    transaction_id = row["transaction_id"]
    if pending_transaction_id is None:
      continue
    already_posted = exists(
      select(1).where(
        PlaidTransaction.plaid_item_id == plaid_item_id,
        PlaidTransaction.transaction_id == transaction_id,
      )
    )
    await db.execute(
      update(PlaidTransaction)
      .where(
        PlaidTransaction.plaid_item_id == plaid_item_id,
        PlaidTransaction.transaction_id == pending_transaction_id,
        ~already_posted,
      )
      .values(transaction_id=transaction_id)
    )

  for offset in range(0, len(values), 500):
    chunk = values[offset : offset + 500]
    insert_stmt = insert(PlaidTransaction).values(
      [{"plaid_item_id": plaid_item_id, **row} for row in chunk]
    )
    update_values = {
      column: insert_stmt.excluded[column]
      for column in chunk[0]
      if column != "transaction_id"
    }
    update_values["updated_at"] = func.now()
    await db.execute(
      insert_stmt.on_conflict_do_update(
        constraint="uq_plaid_transactions_item_transaction",
        set_=update_values,
      )
    )


async def _remove_transactions(
  db: AsyncSession,
  plaid_item_id: int,
  transactions: list[Any],
) -> int:
  transaction_ids = [
    transaction_id
    for transaction in transactions
    if (transaction_id := _transaction_value(transaction, "transaction_id"))
  ]
  if not transaction_ids:
    return 0
  result = await db.scalars(
    delete(PlaidTransaction)
    .where(
      PlaidTransaction.plaid_item_id == plaid_item_id,
      PlaidTransaction.transaction_id.in_(transaction_ids),
    )
    .returning(PlaidTransaction.id)
  )
  return len(result.all())


def _transaction_values(transaction: Any) -> dict[str, Any]:
  plaid_primary = _plaid_category_primary(transaction)
  plaid_cat = _plaid_category_detailed(transaction)
  return {
    "transaction_id": _transaction_value(transaction, "transaction_id"),
    "account_id": _transaction_value(transaction, "account_id"),
    "pending_transaction_id": _transaction_value(
      transaction, "pending_transaction_id"
    ),
    "amount": Decimal(str(_transaction_value(transaction, "amount"))),
    "transaction_date": _transaction_date(
      _transaction_value(transaction, "date")
    ),
    "authorized_date": _transaction_date(
      _transaction_value(transaction, "authorized_date")
    ),
    "name": _transaction_value(transaction, "name"),
    "merchant_name": _transaction_value(transaction, "merchant_name"),
    "pending": bool(_transaction_value(transaction, "pending")),
    "iso_currency_code": _transaction_value(transaction, "iso_currency_code"),
    "unofficial_currency_code": _transaction_value(
      transaction, "unofficial_currency_code"
    ),
    "plaid_category_primary": plaid_primary,
    "plaid_category_detailed": plaid_cat,
    "is_transfer": _is_transfer_category(plaid_cat),
  }


def _plaid_category_primary(transaction: Any) -> str | None:
  pfc = _transaction_value(transaction, "personal_finance_category")
  if pfc is None:
    return None
  primary = (
    pfc.get("primary")
    if isinstance(pfc, dict)
    else getattr(pfc, "primary", None)
  )
  return primary if isinstance(primary, str) else None


def _plaid_category_detailed(transaction: Any) -> str | None:
  pfc = _transaction_value(transaction, "personal_finance_category")
  if pfc is None:
    return None
  detailed = (
    pfc.get("detailed")
    if isinstance(pfc, dict)
    else getattr(pfc, "detailed", None)
  )
  return detailed if isinstance(detailed, str) else None


def _transaction_value(transaction: Any, field: str) -> Any:
  if isinstance(transaction, dict):
    return transaction.get(field)
  return getattr(transaction, field, None)


def _transaction_date(value: Any) -> date | None:
  if value is None or isinstance(value, date):
    return value
  if isinstance(value, str):
    return date.fromisoformat(value)
  raise TypeError("Plaid transaction date has an unsupported value")


def _get_error_code(exc: plaid.ApiException) -> str | None:
  try:
    error_response = json.loads(exc.body or "{}")
  except (AttributeError, TypeError, ValueError):
    return None
  if not isinstance(error_response, dict):
    return None
  error_code = error_response.get("error_code")
  return error_code if isinstance(error_code, str) else None
