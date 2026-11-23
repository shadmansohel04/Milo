from datetime import date
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy.dialects import postgresql

from app.budgets.service import _fetch_budgets, _spend_subquery


def test_spend_subquery_uses_signed_amounts_and_effective_plaid_categories() -> None:
	statement = _spend_subquery(
		user_id=7,
		start=date(2026, 5, 1),
		end=date(2026, 6, 1),
	).select()
	sql = str(statement.compile(dialect=postgresql.dialect()))

	assert "expenses.amount" in sql
	assert "plaid_transactions.amount" in sql
	assert "categories.plaid_code" in sql
	assert "plaid_transactions.categoryid" in sql
	assert "plaid_transactions.hidden IS false" in sql
	assert "plaid_transactions.is_transfer IS false" in sql
	assert "plaid_transactions.amount <" not in sql


@pytest.mark.asyncio
async def test_budget_query_rolls_parent_categories_into_child_spend() -> None:
	db = MagicMock()
	result = MagicMock()
	result.mappings.return_value.all.return_value = []
	db.execute = AsyncMock(return_value=result)

	await _fetch_budgets(
		db,
		user_id=7,
		start=date(2026, 5, 1),
		end=date(2026, 6, 1),
	)

	statement = db.execute.await_args.args[0]
	sql = str(statement.compile(dialect=postgresql.dialect()))
	assert "categories_1.parent_categoryid = budgets.categoryid" in sql
	assert "spend.categoryid = categories_1.categoryid" in sql
	assert "spend.category_userid = categories_1.userid" in sql


def test_build_groups_includes_subcategories_as_children() -> None:
	from decimal import Decimal
	from app.budgets.service.reporting import _build_groups

	rows = [
		{
			"categoryid": 1,
			"budgetid": 10,
			"name": "Food & Dining",
			"icon": "restaurant",
			"spent": Decimal("25.50"),
			"amount": Decimal("500.00"),
		}
	]
	subcategories = {
		1: [
			{
				"id": 101,
				"budgetid": 0,
				"name": "Coffee",
				"icon": "local-cafe",
				"spent": Decimal("5.50"),
				"limit": Decimal(0),
			}
		]
	}

	groups = _build_groups(rows, subcategories)
	assert len(groups) == 1
	assert groups[0]["name"] == "Food & Dining"
	assert groups[0]["spent"] == Decimal("25.50")
	assert len(groups[0]["children"]) == 1
	assert groups[0]["children"][0]["name"] == "Coffee"
	assert groups[0]["children"][0]["spent"] == Decimal("5.50")

