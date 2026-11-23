from datetime import date
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy.dialects import postgresql

from app.budgets.service import _fetch_budgets, _spend_subquery


def test_spend_subquery_only_includes_positive_expenses_and_excludes_income() -> None:
	statement = _spend_subquery(
		user_id=7,
		start=date(2026, 5, 1),
		end=date(2026, 6, 1),
	).select()
	sql = str(statement.compile(dialect=postgresql.dialect()))

	assert "expenses.amount >" in sql
	assert "plaid_transactions.amount >" in sql
	assert "categories.plaid_code" in sql
	assert "plaid_transactions.categoryid" in sql
	assert "plaid_transactions.hidden IS false" in sql
	assert "plaid_transactions.is_transfer IS false" in sql
	assert "plaid_category_primary IS DISTINCT FROM" in sql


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
	assert "categories_1.parent_categoryid = categories.categoryid" in sql
	assert "spend.categoryid = categories_1.categoryid" in sql
	assert "spend.category_userid = categories_1.userid" in sql
	assert "HAVING" in sql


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


def test_build_groups_supports_unbudgeted_category_with_spend() -> None:
	from decimal import Decimal
	from app.budgets.service.reporting import _build_groups

	rows = [
		{
			"categoryid": 2,
			"budgetid": None,
			"name": "Transportation",
			"icon": "directions-car",
			"spent": Decimal("45.00"),
			"amount": Decimal("0.00"),
		}
	]
	groups = _build_groups(rows, {})
	assert len(groups) == 1
	assert groups[0]["name"] == "Transportation"
	assert groups[0]["budgetid"] is None
	assert groups[0]["limit"] == Decimal("0.00")
	assert groups[0]["spent"] == Decimal("45.00")


@pytest.mark.asyncio
async def test_list_budgets_rolls_up_all_spending_into_total_spent() -> None:
	from decimal import Decimal
	from unittest.mock import patch
	from app.budgets.service.reporting import list_budgets

	db = MagicMock()
	# db.execute returns result for _fetch_budgets and _fetch_subcategories_spend
	fetch_result = MagicMock()
	fetch_result.mappings.return_value.all.return_value = [
		{
			"categoryid": 2,
			"budgetid": None,
			"name": "Transportation",
			"icon": "directions-car",
			"spent": Decimal("45.00"),
			"amount": Decimal("0.00"),
		}
	]
	subcat_result = MagicMock()
	subcat_result.mappings.return_value.all.return_value = []
	db.execute = AsyncMock(side_effect=[fetch_result, subcat_result])

	# db.scalar returns:
	# 1. actual_total_spent = Decimal("60.00") (45 in transport + 15 uncategorized)
	# 2. _uncategorized_spent = Decimal("15.00")
	# 3. user_overall budget = Decimal("3000.00")
	db.scalar = AsyncMock(side_effect=[Decimal("60.00"), Decimal("15.00"), Decimal("3000.00")])

	res = await list_budgets(db, user_id=7)
	assert res["total_budget"] == 3000.0
	assert res["total_spent"] == 60.0
	assert res["total_remaining"] == 2940.0
	assert res["uncategorized_spent"] == 15.0
	assert len(res["groups"]) == 1
	assert res["groups"][0]["name"] == "Transportation"
	assert res["groups"][0]["budgetid"] is None
	assert res["groups"][0]["spent"] == 45.0
	assert res["groups"][0]["limit"] == 0.0


