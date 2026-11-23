from datetime import date
from decimal import Decimal
from typing import Any, Mapping

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.budgets.service.spend import (
	_fetch_budgets,
	_fetch_subcategories_spend,
	_month_bounds,
	_spend_subquery,
	_uncategorized_spent,
)
from app.category.models import Category


def _to_item(row: Mapping[str, Any]) -> dict[str, Any]:
	"""Convert a database query row mapping to a response dict."""
	amount: Decimal = row["amount"]
	spent: Decimal = row["spent"]
	return {
		"budgetid": row["budgetid"],
		"categoryid": row["categoryid"],
		"parent_categoryid": row["parent_categoryid"],
		"name": row["name"],
		"icon": row["icon"],
		"amount": float(amount),
		"spent": float(spent),
		"remaining": float(amount - spent),
	}


def _build_groups(
	rows: list[Mapping[str, Any]],
	subcategories: dict[int, list[dict[str, Any]]],
) -> list[dict[str, Any]]:
	"""Build budget groups: one per budgeted category with subcategories as children."""
	groups: list[dict[str, Any]] = []
	for row in rows:
		cid = row["categoryid"]
		groups.append({
			"id": cid,
			"budgetid": row["budgetid"],
			"name": row["name"],
			"icon": row["icon"],
			"spent": row["spent"],
			"limit": row["amount"],
			"children": subcategories.get(cid, []),
		})
	return sorted(groups, key=lambda g: g["name"])


def _group_out(group: dict[str, Any]) -> dict[str, Any]:
	"""Format a group structure with float numeric fields for schema validation."""
	return {
		**group,
		"spent": float(group["spent"]),
		"limit": float(group["limit"]),
		"children": [
			{**c, "spent": float(c["spent"]), "limit": float(c["limit"])}
			for c in group["children"]
		],
	}


async def _get_budget_item(
	db: AsyncSession, user_id: int, budgetid: int
) -> dict[str, Any]:
	"""Fetch a single budget item with its current month spent and remaining amounts."""
	start, end = _month_bounds(None)
	rows = await _fetch_budgets(db, user_id, start, end, budgetid=budgetid)
	if not rows:
		raise ValueError(f"Budget with id {budgetid} not found for user {user_id}")
	return _to_item(rows[0])


async def get_budget(
	db: AsyncSession, user_id: int, budgetid: int, month: date | None = None
) -> dict[str, Any] | None:
	"""Fetch details and progress for a single budget in the given month."""
	start, end = _month_bounds(month)
	rows = await _fetch_budgets(db, user_id, start, end, budgetid=budgetid)
	return _to_item(rows[0]) if rows else None


async def list_budgets(
	db: AsyncSession, user_id: int, month: date | None = None
) -> dict[str, Any]:
	"""Summarize monthly category budgets, spending, and uncategorized expenses."""
	start, end = _month_bounds(month)
	rows = await _fetch_budgets(db, user_id, start, end)

	parent_ids = {r["categoryid"] for r in rows}
	subcategories = await _fetch_subcategories_spend(
		db, user_id, start, end, parent_ids
	)
	groups = _build_groups(rows, subcategories)

	spend = _spend_subquery(user_id, start, end)
	actual_total_spent = await db.scalar(
		select(func.coalesce(func.sum(spend.c.amount), 0)).select_from(spend)
	)
	total_spent = Decimal(actual_total_spent or 0)

	uncategorized = await _uncategorized_spent(db, user_id, start, end)
	grouped_spent = sum((g["spent"] for g in groups), Decimal(0))
	effective_uncategorized = max(uncategorized, total_spent - grouped_spent)

	user_overall = await db.scalar(
		select(User.monthly_budget).where(User.userid == user_id)
	)
	allocated_budget = sum((g["limit"] for g in groups), Decimal(0))
	effective_overall = max(user_overall or Decimal(0), allocated_budget)

	today = date.today()
	days_remaining = (end - today).days if start <= today < end else 0

	return {
		"month": start,
		"overall_budget": float(user_overall) if user_overall is not None else None,
		"allocated_budget": float(allocated_budget),
		"unallocated_budget": float(max(Decimal(0), effective_overall - allocated_budget)),
		"total_budget": float(effective_overall),
		"total_spent": float(total_spent),
		"total_remaining": float(effective_overall - total_spent),
		"uncategorized_spent": float(effective_uncategorized),
		"days_remaining": days_remaining,
		"groups": [_group_out(g) for g in groups],
	}

