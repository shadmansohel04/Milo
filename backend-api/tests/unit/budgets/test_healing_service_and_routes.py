import os
from datetime import date, datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://localhost/test")
os.environ.setdefault("JWT_SECRET_KEY", "1234567890abcdef1234567890abcdef")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.dialects import postgresql

from app.auth.dependencies import get_current_user
from app.budgets import routes as budget_routes
from app.budgets.healing import routes as healing_routes
from app.budgets.healing.service import (
	InvalidTransferPlanError,
	ProposalStateError,
	apply_proposal,
	evaluate_user_budgets,
)
from app.budgets.models import Budget, BudgetTransfer, HealingProposal
from app.budgets.service.spend import _fetch_budgets
from app.category.models import Category
from app.db.database import get_db
from main import app


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch):
	monkeypatch.setitem(
		app.dependency_overrides,
		get_current_user,
		lambda: SimpleNamespace(userid=7),
	)
	monkeypatch.setitem(app.dependency_overrides, get_db, lambda: AsyncMock())
	return TestClient(app)


@pytest.mark.asyncio
async def test_fetch_budgets_includes_month_scoped_applied_adjustments() -> None:
	db = MagicMock()
	result = MagicMock()
	result.mappings.return_value.all.return_value = []
	db.execute = AsyncMock(return_value=result)

	await _fetch_budgets(
		db,
		user_id=7,
		start=date(2026, 11, 1),
		end=date(2026, 12, 1),
	)

	sql = str(db.execute.await_args.args[0].compile(dialect=postgresql.dialect()))
	assert "budget_transfers" in sql
	assert "healing_proposals" in sql
	assert "applied_adjustments" in sql
	assert "budgets.flexibility" in sql


def test_patch_budget_rules_route(monkeypatch: pytest.MonkeyPatch, client: TestClient) -> None:
	monkeypatch.setattr(
		budget_routes,
		"update_budget_rules",
		AsyncMock(
			return_value={
				"budgetid": 5,
				"categoryid": 12,
				"parent_categoryid": None,
				"name": "Rent And Utilities",
				"icon": "flash-on",
				"amount": 1800.0,
				"baseline_limit": 1800.0,
				"adjustment": 0.0,
				"flexibility": "protected",
				"min_floor": 1500.0,
				"spent": 0.0,
				"remaining": 1800.0,
			}
		),
	)

	res = client.patch(
		"/budgets/5/rules",
		json={"flexibility": "protected", "min_floor": 1500.0},
	)
	assert res.status_code == 200
	data = res.json()
	assert data["flexibility"] == "protected"
	assert data["min_floor"] == 1500.0


def test_healing_routes_precedence_and_error_mapping(
	monkeypatch: pytest.MonkeyPatch, client: TestClient
) -> None:
	now = datetime.now(timezone.utc)
	sample_proposal = {
		"id": 11,
		"month": "2026-11-01",
		"target_categoryid": 2,
		"target_category_name": "Entertainment",
		"target_icon": "movie",
		"status": "applied",
		"deficit_snapshot": 120.0,
		"covered_amount": 120.0,
		"shortfall_amount": 0.0,
		"shock_type": "lump_sum",
		"coaching_text": "Moved $120 from Food And Drink.",
		"trigger_merchants": ["Ticketmaster"],
		"actionable_cuts": [],
		"transfers": [],
		"created_at": now.isoformat(),
		"applied_at": now.isoformat(),
		"reverted_at": None,
	}

	monkeypatch.setattr(
		healing_routes,
		"get_healing_overview",
		AsyncMock(
			return_value={
				"month": "2026-11-01",
				"proposals": [],
				"applied_proposals": [sample_proposal],
				"baseline_recommendations": [],
			}
		),
	)
	res = client.get("/budgets/healing/proposals")
	assert res.status_code == 200
	assert len(res.json()["applied_proposals"]) == 1

	monkeypatch.setattr(
		healing_routes,
		"apply_proposal",
		AsyncMock(side_effect=InvalidTransferPlanError("Exceeds safe limit")),
	)
	bad_apply = client.post("/budgets/healing/proposals/11/apply", json={})
	assert bad_apply.status_code == 422

	monkeypatch.setattr(
		healing_routes,
		"revert_proposal",
		AsyncMock(side_effect=ProposalStateError("Already reverted")),
	)
	bad_revert = client.post("/budgets/healing/proposals/11/revert")
	assert bad_revert.status_code == 409


@pytest.mark.asyncio
async def test_evaluate_user_budgets_resolves_cleared_overages_and_skips_dismissed() -> None:
	from app.budgets.healing.analyzer import CategoryBudgetState

	now = datetime.now(timezone.utc)
	prop_resolved = HealingProposal(
		id=1,
		userid=7,
		month=date(2026, 11, 1),
		target_categoryid=2,
		target_category_userid=0,
		status="proposed",
		deficit_snapshot=Decimal("50.00"),
		covered_amount=Decimal("50.00"),
		shortfall_amount=Decimal("0.00"),
		shock_type="gradual_creep",
		coaching_text="old",
		details={},
		created_at=now,
		updated_at=now,
	)
	prop_dismissed = HealingProposal(
		id=2,
		userid=7,
		month=date(2026, 11, 1),
		target_categoryid=3,
		target_category_userid=0,
		status="dismissed",
		deficit_snapshot=Decimal("100.00"),
		covered_amount=Decimal("100.00"),
		shortfall_amount=Decimal("0.00"),
		shock_type="lump_sum",
		coaching_text="dismissed",
		details={},
		created_at=now,
		updated_at=now,
	)

	states = [
		CategoryBudgetState(
			budgetid=10,
			categoryid=2,
			category_userid=0,
			name="Entertainment",
			icon="movie",
			plaid_code="ENTERTAINMENT",
			baseline_limit=Decimal("100.00"),
			effective_limit=Decimal("100.00"),
			adjustment=Decimal("0.00"),
			spent=Decimal("80.00"),  # no longer over budget
			flexibility="elastic",
			min_floor=None,
		),
		CategoryBudgetState(
			budgetid=11,
			categoryid=3,
			category_userid=0,
			name="Food And Drink",
			icon="restaurant",
			plaid_code="FOOD_AND_DRINK",
			baseline_limit=Decimal("400.00"),
			effective_limit=Decimal("400.00"),
			adjustment=Decimal("0.00"),
			spent=Decimal("510.00"),  # deficit = 110 (< 100 + max(25, 20) = 125)
			flexibility="elastic",
			min_floor=None,
		),
		CategoryBudgetState(
			budgetid=12,
			categoryid=4,
			category_userid=0,
			name="General Merchandise",
			icon="shopping-bag",
			plaid_code="GENERAL_MERCHANDISE",
			baseline_limit=Decimal("300.00"),
			effective_limit=Decimal("300.00"),
			adjustment=Decimal("0.00"),
			spent=Decimal("50.00"),
			flexibility="elastic",
			min_floor=None,
		),
	]

	db = MagicMock()
	db.execute = AsyncMock()
	db.scalar = AsyncMock(return_value=Decimal("1000.00"))
	db.scalars = AsyncMock(return_value=MagicMock(all=lambda: [prop_resolved, prop_dismissed]))
	db.add = MagicMock()
	db.flush = AsyncMock()
	db.commit = AsyncMock()
	db.rollback = AsyncMock()

	overview_mock = AsyncMock(
		return_value={
			"month": date(2026, 11, 1),
			"proposals": [],
			"applied_proposals": [],
			"baseline_recommendations": [],
		}
	)

	with (
		patch(
			"app.budgets.healing.service.load_budget_states",
			AsyncMock(return_value=(date(2026, 11, 1), date(2026, 12, 1), states)),
		),
		patch(
			"app.budgets.healing.service.fetch_historical_monthly_totals",
			AsyncMock(return_value=({}, 0)),
		),
		patch(
			"app.budgets.healing.service.fetch_month_transactions",
			AsyncMock(return_value={}),
		),
		patch("app.budgets.healing.service.get_healing_overview", overview_mock),
	):
		await evaluate_user_budgets(db, user_id=7, month=date(2026, 11, 15))

	assert prop_resolved.status == "resolved"
	# Dismissed proposal for category 3 should suppress re-creation for +$10 bump
	db.add.assert_not_called()
	db.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_apply_proposal_blocks_protected_donor_on_custom_split() -> None:
	from app.budgets.healing.analyzer import CategoryBudgetState
	from app.budgets.healing.schemas import CustomTransferInput

	proposal = HealingProposal(
		id=9,
		userid=7,
		month=date(2026, 11, 1),
		target_categoryid=2,
		target_category_userid=0,
		status="proposed",
		deficit_snapshot=Decimal("100.00"),
		covered_amount=Decimal("100.00"),
		shortfall_amount=Decimal("0.00"),
		shock_type="lump_sum",
		coaching_text="test",
		details={},
		created_at=datetime.now(timezone.utc),
		updated_at=datetime.now(timezone.utc),
	)
	states = [
		CategoryBudgetState(
			budgetid=1,
			categoryid=2,
			category_userid=0,
			name="Entertainment",
			icon="movie",
			plaid_code="ENTERTAINMENT",
			baseline_limit=Decimal("100.00"),
			effective_limit=Decimal("100.00"),
			adjustment=Decimal("0.00"),
			spent=Decimal("200.00"),
			flexibility="elastic",
			min_floor=None,
		),
		CategoryBudgetState(
			budgetid=2,
			categoryid=99,
			category_userid=0,
			name="Rent And Utilities",
			icon="flash-on",
			plaid_code="RENT_AND_UTILITIES",
			baseline_limit=Decimal("1500.00"),
			effective_limit=Decimal("1500.00"),
			adjustment=Decimal("0.00"),
			spent=Decimal("0.00"),
			flexibility="protected",
			min_floor=None,
		),
	]

	db = MagicMock()
	db.execute = AsyncMock()
	db.scalar = AsyncMock(side_effect=[proposal, Decimal("2000.00")])
	db.rollback = AsyncMock()

	with patch(
		"app.budgets.healing.service.load_budget_states",
		AsyncMock(return_value=(date(2026, 11, 1), date(2026, 12, 1), states)),
	):
		with pytest.raises(InvalidTransferPlanError, match="protected"):
			await apply_proposal(
				db,
				user_id=7,
				proposal_id=9,
				custom_transfers=[
					CustomTransferInput(from_categoryid=99, amount=Decimal("100.00"))
				],
			)
	db.rollback.assert_awaited_once()
