from datetime import date
from decimal import Decimal
from typing import Any, Mapping

from sqlalchemy import and_, func, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.sql.selectable import Subquery

from app.budgets.models import Budget
from app.category.models import Category
from app.expenses.models import Expense
from app.plaid.models import (
	PlaidItem,
	PlaidTransaction,
	plaid_effective_categoryid,
)


def _month_bounds(month: date | None) -> tuple[date, date]:
	"""Return the first day of the month containing `month` (default: today) and next month start."""
	start = (month or date.today()).replace(day=1)
	next_start = date(start.year + (start.month == 12), start.month % 12 + 1, 1)
	return start, next_start


def _spend_subquery(user_id: int, start: date, end: date) -> Subquery:
	"""All of the user's expense transaction amounts in [start, end)."""
	manual = select(
		Expense.categoryid.label("categoryid"),
		Expense.category_userid.label("category_userid"),
		Expense.amount.label("amount"),
	).where(
		Expense.userid == user_id,
		Expense.amount > 0,
		Expense.spent_on >= start,
		Expense.spent_on < end,
	)

	# Pending rows are skipped because they re-post as new rows.
	plaid = (
		select(
			plaid_effective_categoryid().label("categoryid"),
			func.coalesce(PlaidTransaction.category_userid, 0).label(
				"category_userid"
			),
			PlaidTransaction.amount.label("amount"),
		)
		.join(PlaidItem, PlaidTransaction.plaid_item_id == PlaidItem.id)
		.where(
			PlaidItem.user_id == user_id,
			PlaidTransaction.pending.is_(False),
			PlaidTransaction.hidden.is_(False),
			PlaidTransaction.is_transfer.is_(False),
			PlaidTransaction.amount > 0,
			PlaidTransaction.plaid_category_primary.is_distinct_from("INCOME"),
			PlaidTransaction.transaction_date >= start,
			PlaidTransaction.transaction_date < end,
		)
	)
	return union_all(manual, plaid).subquery("spend")


async def _fetch_budgets(
	db: AsyncSession,
	user_id: int,
	start: date,
	end: date,
	budgetid: int | None = None,
) -> list[Mapping[str, Any]]:
	"""Fetch parent category budget rows along with aggregate spending for the given date range.

	A parent category aggregates spending in its own category plus its direct subcategories.
	When budgetid is None, all budgeted categories plus unbudgeted categories with active spending
	are returned.
	"""
	child = aliased(Category)
	spend = _spend_subquery(user_id, start, end)

	statement = (
		select(
			Budget.budgetid,
			Category.categoryid,
			func.coalesce(Budget.amount, Decimal(0)).label("amount"),
			Category.parent_categoryid,
			Category.name,
			Category.icon,
			func.coalesce(func.sum(spend.c.amount), 0).label("spent"),
		)
		.select_from(Category)
		.outerjoin(
			Budget,
			and_(
				Budget.categoryid == Category.categoryid,
				Budget.category_userid == Category.userid,
				Budget.userid == user_id,
			),
		)
		.outerjoin(
			child,
			and_(
				child.userid.in_((0, user_id)),
				or_(
					child.categoryid == Category.categoryid,
					child.parent_categoryid == Category.categoryid,
				),
			),
		)
		.outerjoin(
			spend,
			and_(
				spend.c.categoryid == child.categoryid,
				spend.c.category_userid == child.userid,
			),
		)
		.where(
			Category.parent_categoryid.is_(None),
			Category.userid.in_((0, user_id)),
		)
		.group_by(
			Budget.budgetid,
			Category.categoryid,
			Category.userid,
			Budget.amount,
			Category.parent_categoryid,
			Category.name,
			Category.icon,
		)
		.order_by(Category.name, Budget.budgetid)
	)
	if budgetid is not None:
		statement = statement.where(Budget.budgetid == budgetid)
	else:
		statement = statement.having(
			or_(
				Budget.budgetid.is_not(None),
				func.coalesce(func.sum(spend.c.amount), 0) > 0,
			)
		)

	result = await db.execute(statement)
	return list(result.mappings().all())


async def _uncategorized_spent(
	db: AsyncSession, user_id: int, start: date, end: date
) -> Decimal:
	"""Signed transaction amounts with no effective category in [start, end)."""
	spend = _spend_subquery(user_id, start, end)
	total = await db.scalar(
		select(func.coalesce(func.sum(spend.c.amount), 0)).where(
			spend.c.categoryid.is_(None)
		)
	)
	return Decimal(total or 0)


async def _fetch_subcategories_spend(
	db: AsyncSession,
	user_id: int,
	start: date,
	end: date,
	parent_ids: set[int],
) -> dict[int, list[dict[str, Any]]]:
	"""Fetch subcategories under parent_ids and their spending for the month."""
	if not parent_ids:
		return {}

	spend = _spend_subquery(user_id, start, end)
	statement = (
		select(
			Category.categoryid,
			Category.parent_categoryid,
			Category.name,
			Category.icon,
			func.coalesce(func.sum(spend.c.amount), 0).label("spent"),
		)
		.select_from(Category)
		.outerjoin(
			spend,
			and_(
				spend.c.categoryid == Category.categoryid,
				spend.c.category_userid == Category.userid,
			),
		)
		.where(
			Category.parent_categoryid.in_(parent_ids),
			Category.userid.in_((0, user_id)),
		)
		.group_by(
			Category.categoryid,
			Category.parent_categoryid,
			Category.name,
			Category.icon,
		)
		.order_by(Category.name, Category.categoryid)
	)
	result = await db.execute(statement)
	by_parent: dict[int, list[dict[str, Any]]] = {pid: [] for pid in parent_ids}
	for r in result.mappings().all():
		pid = r["parent_categoryid"]
		if pid in by_parent:
			by_parent[pid].append({
				"id": r["categoryid"],
				"budgetid": 0,
				"name": r["name"],
				"icon": r["icon"],
				"spent": r["spent"],
				"limit": Decimal(0),
			})
	return by_parent


async def _fetch_parents(
	db: AsyncSession, category_ids: set[int], user_id: int | None = None
) -> dict[int, Category]:
	"""Look up parent categories by primary key, scoping by tenant when user_id is provided."""
	if not category_ids:
		return {}

	statement = select(Category).where(Category.categoryid.in_(category_ids))
	if user_id is not None:
		statement = statement.where(Category.userid.in_((0, user_id)))

	result = await db.scalars(statement)
	return {category.categoryid: category for category in result.all()}

