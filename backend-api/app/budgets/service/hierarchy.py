from decimal import Decimal

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.budgets.models import Budget
from app.budgets.service.exceptions import BudgetHierarchyError
from app.category.models import Category


def _money(value: Decimal) -> str:
	"""Format a Decimal as a currency string."""
	return f"${value:,.2f}"


async def _lock_user_budgets(db: AsyncSession, user_id: int) -> None:
	"""Serialize budget writes per user until commit/rollback.

	The parent >= children rule spans several rows, so two concurrent requests could
	each pass the check and together break it. A transaction-scoped advisory lock
	makes them take turns.
	"""
	await db.execute(select(func.pg_advisory_xact_lock(user_id)))


async def _children_total(
	db: AsyncSession,
	user_id: int,
	parent_categoryid: int,
	exclude_budgetid: int | None = None,
) -> Decimal:
	"""Sum of existing subcategory budgets under parent_categoryid (always 0 in parent-only budgets)."""
	return Decimal(0)


async def _enforce_hierarchy(
	db: AsyncSession,
	user_id: int,
	category: Category,
	amount: Decimal,
	budgetid: int | None = None,
) -> None:
	"""A budget can only be set for a top-level category.

	Subcategories roll up into their parent category's budget and cannot have separate budgets.
	Call with the user lock held. Rolls back (releasing the lock) before raising.
	"""
	if category.parent_categoryid is not None:
		await db.rollback()
		raise BudgetHierarchyError("Budgets can only be set for top-level categories.")


