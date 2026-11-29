import json
import os
from datetime import date, datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://localhost/test")
os.environ.setdefault("JWT_SECRET_KEY", "1234567890abcdef1234567890abcdef")
os.environ.setdefault("AGENT_SERVICE_URL", "http://127.0.0.1:8001")

import pytest
from fastapi.testclient import TestClient

from app.auth.dependencies import get_current_user
from app.budgets.healing import routes as healing_routes
from app.budgets.healing.analyzer import CategoryAnalysis, CategoryBudgetState
from app.budgets.healing.guardrails import UserHealingSettings
from app.budgets.healing.llm_agent import decide_healing_with_llm
from app.budgets.healing.memory import PreferenceContext, rebuild_user_preference_memory
from app.budgets.models import ReallocationFeedback
from app.category.models import Category
from app.db.database import get_db
from app.plaid.schemas import SyncSummary
from main import app


def _analysis(
	*,
	cid: int,
	name: str,
	plaid_code: str,
	limit: str,
	spent: str,
	flexibility: str = "elastic",
	committed: str = "0.00",
) -> CategoryAnalysis:
	lim = Decimal(limit)
	sp = Decimal(spent)
	state = CategoryBudgetState(
		budgetid=cid * 10,
		categoryid=cid,
		category_userid=0,
		name=name,
		icon="label",
		plaid_code=plaid_code,
		baseline_limit=lim,
		effective_limit=lim,
		adjustment=Decimal("0.00"),
		spent=sp,
		flexibility=flexibility,
		min_floor=None,
		committed_upcoming=Decimal(committed),
	)
	return CategoryAnalysis(
		state=state,
		completed_months=3,
		historical_median=lim,
		historical_p75=lim,
		projected_eom_spend=sp,
		chronic_surplus=max(Decimal("0.00"), lim - sp - Decimal(committed)),
		safe_elastic_slack=Decimal("0.00"),
		remaining_raw=max(Decimal("0.00"), lim - sp),
		deficit=max(Decimal("0.00"), sp - lim),
		committed_upcoming=Decimal(committed),
	)


@pytest.mark.asyncio
async def test_llm_agent_retries_after_layer1_rejection_and_succeeds() -> None:
	dining = _analysis(
		cid=3, name="Food And Drink", plaid_code="FOOD_AND_DRINK", limit="300.00", spent="335.00"
	)
	rent = _analysis(
		cid=12,
		name="Rent And Utilities",
		plaid_code="RENT_AND_UTILITIES",
		limit="1500.00",
		spent="0.00",
		flexibility="protected",
	)
	ent = _analysis(
		cid=2, name="Entertainment", plaid_code="ENTERTAINMENT", limit="200.00", spent="60.00"
	)

	prompts_seen: list[str] = []

	async def fake_llm(sys_p: str, user_p: str, model: str) -> str:
		prompts_seen.append(user_p)
		if len(prompts_seen) == 1:
			# Attempt 1 illegally tries to raid protected Rent And Utilities
			return json.dumps(
				{
					"action_type": "PROPOSE_TRADE_OFF",
					"transfers": [
						{
							"from_category": "Rent And Utilities",
							"to_category": "Food And Drink",
							"amount": 35.0,
						}
					],
					"reasoning": "Pulling $35 from Rent.",
					"confidence": 0.9,
				}
			)
		# Attempt 2 obeys Layer 1 violation feedback and uses Entertainment
		return json.dumps(
			{
				"action_type": "AUTO_HEAL",
				"transfers": [
					{
						"from_category": "Entertainment",
						"to_category": "Food And Drink",
						"amount": 35.0,
					}
				],
				"reasoning": "You went $35 over on Dining. Moved $35 from Entertainment surplus.",
				"confidence": 0.92,
			}
		)

	plan = await decide_healing_with_llm(
		target=dining,
		all_analyses=[dining, rent, ent],
		unallocated_budget=Decimal("0.00"),
		days_remaining=5,
		today=date(2026, 11, 25),
		month_start=date(2026, 11, 1),
		trigger_kind="actual_overage",
		target_amount=Decimal("35.00"),
		trigger_transactions=[{"merchant": "Chipotle", "amount": 35.0, "date": "2026-11-25"}],
		pref_ctx=PreferenceContext(),
		user_settings=UserHealingSettings(),
		llm_caller=fake_llm,
	)

	assert plan is not None
	assert len(prompts_seen) == 2
	assert "PREVIOUS OUTPUT REJECTED BY GUARDRAIL" in prompts_seen[1]
	assert "protected" in prompts_seen[1]
	assert plan.execution_mode == "auto_heal"
	assert plan.decision_source == "llm"
	assert plan.covered_amount == Decimal("35.00")
	assert plan.transfers[0].from_categoryid == 2


@pytest.mark.asyncio
async def test_llm_agent_returns_none_on_persistent_invalid_output_for_fallback() -> None:
	dining = _analysis(
		cid=3, name="Food And Drink", plaid_code="FOOD_AND_DRINK", limit="300.00", spent="335.00"
	)
	ent = _analysis(
		cid=2, name="Entertainment", plaid_code="ENTERTAINMENT", limit="100.00", spent="90.00"
	)

	async def bad_llm(sys_p: str, user_p: str, model: str) -> str:
		# Always tries to draw Entertainment below spent $90
		return json.dumps(
			{
				"action_type": "AUTO_HEAL",
				"transfers": [
					{
						"from_category": "Entertainment",
						"to_category": "Food And Drink",
						"amount": 35.0,
					}
				],
				"reasoning": "Taking $35 from Entertainment.",
				"confidence": 0.8,
			}
		)

	plan = await decide_healing_with_llm(
		target=dining,
		all_analyses=[dining, ent],
		unallocated_budget=Decimal("0.00"),
		days_remaining=5,
		today=date(2026, 11, 25),
		month_start=date(2026, 11, 1),
		trigger_kind="actual_overage",
		target_amount=Decimal("35.00"),
		trigger_transactions=[],
		pref_ctx=PreferenceContext(),
		user_settings=UserHealingSettings(),
		llm_caller=bad_llm,
	)
	assert plan is None


@pytest.mark.asyncio
async def test_rebuild_user_preference_memory_aggregates_feedback() -> None:
	from sqlalchemy.ext.asyncio import AsyncSession

	now = datetime.now(timezone.utc)
	events = [
		ReallocationFeedback(
			id=2,
			userid=7,
			event_type="chat_preference",
			preferred_donor_categoryid=4,
			natural_language_note="Prefer General Merchandise",
			created_at=now,
		),
		ReallocationFeedback(
			id=1,
			userid=7,
			event_type="reverted_auto_heal",
			rejected_donor_categoryid=16,
			natural_language_note="Keep Travel untouched",
			created_at=now,
		),
	]
	cats = [
		Category(categoryid=4, userid=0, name="General Merchandise"),
		Category(categoryid=16, userid=0, name="Travel"),
	]

	db = MagicMock(spec=AsyncSession)
	db.scalars = AsyncMock(
		side_effect=[
			MagicMock(all=lambda: events),
			MagicMock(all=lambda: cats),
		]
	)
	db.execute = AsyncMock()
	db.flush = AsyncMock()
	db.get = AsyncMock(return_value=None)

	await rebuild_user_preference_memory(db, user_id=7)

	stmt = db.execute.await_args.args[0]
	params = stmt.compile().params
	# Check compiled insert values contain preferred 4 and avoided 16
	serialized = json.dumps(params, default=str)
	assert "General Merchandise" in serialized
	assert "Travel" in serialized


def test_sync_summary_keeps_public_dict_clean() -> None:
	summary = SyncSummary(status="success", transactions_added=2)
	summary._affected_transaction_ids = ["tx-1", "tx-2"]
	summary._sync_cursor = "cursor-9"
	assert set(summary.model_dump().keys()) == {
		"accounts_imported",
		"transactions_added",
		"transactions_updated",
		"transactions_removed",
		"status",
		"failure_reason",
	}


def test_preferences_settings_and_recurring_routes(
	monkeypatch: pytest.MonkeyPatch,
) -> None:
	app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(userid=7)
	app.dependency_overrides[get_db] = lambda: AsyncMock()
	try:
		client = TestClient(app)

		pref_resp = {
			"preference_summary": "Avoid Travel.",
			"donor_avoid_ids": [16],
			"donor_prefer_ids": [4],
			"feedback_count": 2,
			"auto_heal_enabled": False,
			"auto_heal_max_amount": 35.0,
			"timezone": "America/New_York",
		}
		monkeypatch.setattr(
			healing_routes, "get_healing_preferences", AsyncMock(return_value=pref_resp)
		)
		monkeypatch.setattr(
			healing_routes, "save_healing_preference", AsyncMock(return_value=pref_resp)
		)
		monkeypatch.setattr(
			healing_routes, "update_healing_settings", AsyncMock(return_value=pref_resp)
		)

		res_get = client.get("/budgets/healing/preferences")
		assert res_get.status_code == 200
		assert res_get.json()["donor_avoid_ids"] == [16]

		res_post = client.post(
			"/budgets/healing/preferences",
			json={"note": "Never pull from Travel", "avoid_categoryid": 16},
		)
		assert res_post.status_code == 200
		assert res_post.json()["preference_summary"] == "Avoid Travel."

		res_patch = client.patch(
			"/budgets/healing/settings",
			json={"auto_heal_enabled": False, "auto_heal_max_amount": 35.0},
		)
		assert res_patch.status_code == 200
		assert res_patch.json()["auto_heal_enabled"] is False
	finally:
		app.dependency_overrides.pop(get_current_user, None)
		app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_evaluate_user_budgets_three_phase_auto_heal_and_gate_downgrade() -> None:
	from sqlalchemy.ext.asyncio import AsyncSession
	from app.auth.models import User
	from app.budgets.healing.service import evaluate_user_budgets
	from app.budgets.models import HealingProposal

	dining = CategoryBudgetState(
		budgetid=1,
		categoryid=3,
		category_userid=0,
		name="Food And Drink",
		icon="restaurant",
		plaid_code="FOOD_AND_DRINK",
		baseline_limit=Decimal("300.00"),
		effective_limit=Decimal("300.00"),
		adjustment=Decimal("0.00"),
		spent=Decimal("335.00"),
		flexibility="elastic",
		min_floor=None,
	)
	ent = CategoryBudgetState(
		budgetid=2,
		categoryid=2,
		category_userid=0,
		name="Entertainment",
		icon="movie",
		plaid_code="ENTERTAINMENT",
		baseline_limit=Decimal("200.00"),
		effective_limit=Decimal("200.00"),
		adjustment=Decimal("0.00"),
		spent=Decimal("40.00"),
		flexibility="elastic",
		min_floor=None,
	)

	user_row = User(
		userid=7,
		username="tester",
		email="t@example.com",
		password_hash="!",
		auto_heal_enabled=True,
		auto_heal_max_amount=Decimal("50.00"),
		timezone="UTC",
	)

	db = MagicMock(spec=AsyncSession)
	db.get = AsyncMock(return_value=user_row)
	db.execute = AsyncMock()
	db.scalar = AsyncMock(return_value=Decimal("1000.00"))
	db.scalars = AsyncMock(return_value=MagicMock(all=lambda: []))
	added_rows: list[object] = []
	db.add = MagicMock(side_effect=lambda obj: added_rows.append(obj))
	db.flush = AsyncMock()
	db.commit = AsyncMock()
	db.rollback = AsyncMock()

	async def fake_llm(sys_p: str, user_p: str, model: str) -> str:
		return json.dumps(
			{
				"action_type": "AUTO_HEAL",
				"transfers": [
					{
						"from_category": "Entertainment",
						"to_category": "Food And Drink",
						"amount": 35.0,
					}
				],
				"reasoning": "Moved $35 from Entertainment surplus to cover Dining.",
				"confidence": 0.95,
			}
		)

	with (
		patch(
			"app.budgets.healing.service.load_budget_states",
			AsyncMock(return_value=(date(2026, 11, 1), date(2026, 12, 1), [dining, ent])),
		),
		patch(
			"app.budgets.healing.service.refresh_user_profiler",
			AsyncMock(return_value=({}, {})),
		),
		patch(
			"app.budgets.healing.service.load_committed_upcoming",
			AsyncMock(return_value={}),
		),
		patch(
			"app.budgets.healing.service.fetch_pending_holds_by_category",
			AsyncMock(return_value={}),
		),
		patch(
			"app.budgets.healing.service.fetch_historical_monthly_totals",
			AsyncMock(return_value=({}, 0)),
		),
		patch(
			"app.budgets.healing.service.fetch_month_transactions",
			AsyncMock(return_value={}),
		),
		patch(
			"app.budgets.healing.service.get_user_preference_context",
			AsyncMock(return_value=PreferenceContext()),
		),
		patch(
			"app.budgets.healing.service.get_healing_overview",
			AsyncMock(
				return_value={
					"month": date(2026, 11, 1),
					"proposals": [],
					"applied_proposals": [],
					"baseline_recommendations": [],
				}
			),
		),
	):
		await evaluate_user_budgets(
			db, user_id=7, month=date(2026, 11, 20), llm_caller=fake_llm
		)

	proposals = [r for r in added_rows if isinstance(r, HealingProposal)]
	assert len(proposals) == 1
	assert proposals[0].status == "applied"
	assert proposals[0].execution_mode == "auto_heal"
	assert proposals[0].decision_source == "llm"
	assert proposals[0].applied_at is not None


@pytest.mark.asyncio
async def test_apply_proposal_blocks_custom_split_below_spent_plus_committed() -> None:
	from sqlalchemy.ext.asyncio import AsyncSession
	from app.budgets.healing.guardrails import InvalidTransferPlanError
	from app.budgets.healing.schemas import CustomTransferInput
	from app.budgets.healing.service import apply_proposal
	from app.budgets.models import HealingProposal

	now = datetime.now(timezone.utc)
	proposal = HealingProposal(
		id=9,
		userid=7,
		month=date(2026, 11, 1),
		target_categoryid=3,
		target_category_userid=0,
		status="proposed",
		deficit_snapshot=Decimal("60.00"),
		covered_amount=Decimal("60.00"),
		shortfall_amount=Decimal("0.00"),
		shock_type="gradual_creep",
		coaching_text="test",
		details={},
		created_at=now,
		updated_at=now,
	)
	states = [
		CategoryBudgetState(
			budgetid=1,
			categoryid=3,
			category_userid=0,
			name="Food And Drink",
			icon="restaurant",
			plaid_code="FOOD_AND_DRINK",
			baseline_limit=Decimal("300.00"),
			effective_limit=Decimal("300.00"),
			adjustment=Decimal("0.00"),
			spent=Decimal("360.00"),
			flexibility="elastic",
			min_floor=None,
		),
		CategoryBudgetState(
			budgetid=2,
			categoryid=2,
			category_userid=0,
			name="Entertainment",
			icon="movie",
			plaid_code="ENTERTAINMENT",
			baseline_limit=Decimal("200.00"),
			effective_limit=Decimal("200.00"),
			adjustment=Decimal("0.00"),
			spent=Decimal("150.00"),
			flexibility="elastic",
			min_floor=None,
			committed_upcoming=Decimal("20.00"),
		),
	]

	db = MagicMock(spec=AsyncSession)
	db.execute = AsyncMock()
	db.scalar = AsyncMock(side_effect=[proposal, Decimal("1000.00")])
	db.get = AsyncMock(return_value=None)
	db.rollback = AsyncMock()

	with (
		patch(
			"app.budgets.healing.service.load_committed_upcoming",
			AsyncMock(return_value={2: Decimal("20.00")}),
		),
		patch(
			"app.budgets.healing.service.load_budget_states",
			AsyncMock(return_value=(date(2026, 11, 1), date(2026, 12, 1), states)),
		),
	):
		# Max safe transfer from Entertainment ($200 - $150 spent - $20 committed = $30)
		with pytest.raises(InvalidTransferPlanError, match="safe remaining limit"):
			await apply_proposal(
				db,
				user_id=7,
				proposal_id=9,
				custom_transfers=[
					CustomTransferInput(from_categoryid=2, amount=Decimal("40.00"))
				],
			)
	db.rollback.assert_awaited_once()


@pytest.mark.asyncio
async def test_revert_auto_heal_logs_reverted_auto_heal_feedback() -> None:
	from sqlalchemy.ext.asyncio import AsyncSession
	from app.budgets.healing.service import revert_proposal
	from app.budgets.models import BudgetTransfer, HealingProposal

	now = datetime.now(timezone.utc)
	proposal = HealingProposal(
		id=21,
		userid=7,
		month=date(2026, 11, 1),
		target_categoryid=3,
		target_category_userid=0,
		status="applied",
		execution_mode="auto_heal",
		deficit_snapshot=Decimal("35.00"),
		covered_amount=Decimal("35.00"),
		shortfall_amount=Decimal("0.00"),
		shock_type="gradual_creep",
		coaching_text="auto",
		details={},
		created_at=now,
		updated_at=now,
		applied_at=now,
	)
	proposal.transfers.append(
		BudgetTransfer(
			id=1,
			proposal_id=21,
			userid=7,
			month=date(2026, 11, 1),
			from_categoryid=2,
			from_category_userid=0,
			to_categoryid=3,
			to_category_userid=0,
			amount=Decimal("35.00"),
			strategy="discretionary_cut",
		)
	)

	db = MagicMock(spec=AsyncSession)
	db.execute = AsyncMock()
	db.scalar = AsyncMock(return_value=proposal)
	db.scalars = AsyncMock(return_value=MagicMock(all=lambda: []))
	db.flush = AsyncMock()
	db.commit = AsyncMock()

	feedback_mock = AsyncMock()
	with patch("app.budgets.healing.service.record_feedback_event", feedback_mock):
		res = await revert_proposal(db, user_id=7, proposal_id=21, reason="Needed Entertainment")

	assert res.status == "reverted"
	feedback_mock.assert_awaited_once()
	assert feedback_mock.await_args.kwargs["event_type"] == "reverted_auto_heal"
	assert feedback_mock.await_args.kwargs["rejected_donor_categoryid"] == 2
	assert feedback_mock.await_args.kwargs["natural_language_note"] == "Needed Entertainment"


@pytest.mark.asyncio
async def test_reconcile_conflicting_heals_reverts_when_donor_budget_lowered() -> None:
	from sqlalchemy.ext.asyncio import AsyncSession
	from app.budgets.models import BudgetTransfer, HealingProposal
	from app.budgets.service.mutations import _reconcile_conflicting_heals

	now = datetime.now(timezone.utc)
	prop = HealingProposal(
		id=33,
		userid=7,
		month=date(2026, 11, 1),
		target_categoryid=3,
		target_category_userid=0,
		status="applied",
		deficit_snapshot=Decimal("50.00"),
		covered_amount=Decimal("50.00"),
		shortfall_amount=Decimal("0.00"),
		shock_type="gradual_creep",
		coaching_text="auto",
		details={},
		created_at=now,
		updated_at=now,
	)
	prop.transfers.append(
		BudgetTransfer(
			id=1,
			proposal_id=33,
			userid=7,
			month=date(2026, 11, 1),
			from_categoryid=2,
			from_category_userid=0,
			to_categoryid=3,
			to_category_userid=0,
			amount=Decimal("50.00"),
			strategy="discretionary_cut",
		)
	)

	db = MagicMock(spec=AsyncSession)
	db.scalars = AsyncMock(return_value=MagicMock(all=lambda: [prop]))
	db.flush = AsyncMock()

	with patch(
		"app.budgets.service.mutations._fetch_budgets",
		AsyncMock(
			return_value=[
				{
					"categoryid": 2,
					"amount": Decimal("50.00"),  # $100 new baseline - $50 transfer = $50
					"spent": Decimal("90.00"),   # already spent $90 > $50!
					"min_floor": None,
				}
			]
		),
	):
		await _reconcile_conflicting_heals(db, user_id=7, affected_categoryid=2)

	assert prop.status == "reverted"
	assert prop.reverted_at is not None
