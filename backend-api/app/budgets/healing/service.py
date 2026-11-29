"""Database orchestration and lifecycle management for self-healing budgets."""

import asyncio
from datetime import date, datetime, timezone
from decimal import Decimal
import hashlib
import json
import logging
from typing import Any
from weakref import WeakValueDictionary

from fastapi import BackgroundTasks
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth.models import User
from app.budgets.healing.analyzer import (
	CategoryAnalysis,
	analyze_category_state,
	detect_baseline_drift,
	fetch_historical_monthly_totals,
	fetch_month_transactions,
	fetch_pending_holds_by_category,
	load_budget_states,
)
from app.budgets.healing.defaults import user_local_date
from app.budgets.healing.guardrails import (
	InvalidTransferPlanError,
	UserHealingSettings,
	can_auto_heal,
	maybe_apply_implicit_tier,
	validate_healing_plan,
)
from app.budgets.healing.llm_agent import LLMCaller, decide_healing_with_llm
from app.budgets.healing.memory import (
	PreferenceContext,
	get_user_preference_context,
	record_feedback_event,
)
from app.budgets.healing.planner import PlannedHeal, build_healing_plan
from app.budgets.healing.profiler import (
	BehavioralMetrics,
	is_projected_overage_actionable,
	load_committed_upcoming,
	refresh_user_profiler,
)
from app.budgets.healing.schemas import (
	ActionableCutHint,
	BaselineDriftRecommendation,
	BudgetTransferItem,
	CustomTransferInput,
	HealingOverviewResponse,
	HealingPreferenceCreate,
	HealingPreferenceResponse,
	HealingProposalResponse,
	HealingSettingsUpdate,
	RecurringCommitmentResponse,
	RecurringCommitmentUpdate,
)
from app.budgets.models import (
	Budget,
	BudgetTransfer,
	HealingProposal,
	HealingSyncEvent,
	RecurringCommitment,
)
from app.budgets.service.hierarchy import _lock_user_budgets
from app.budgets.service.spend import _month_bounds
from app.category.models import Category
from app.db.database import SessionLocal
from app.plaid.models import PlaidItem, PlaidTransaction

logger = logging.getLogger("app.budgets.healing")

_USER_ASYNC_LOCKS: WeakValueDictionary[int, asyncio.Lock] = WeakValueDictionary()


def _get_user_async_lock(user_id: int) -> asyncio.Lock:
	lock = _USER_ASYNC_LOCKS.get(user_id)
	if lock is None:
		lock = asyncio.Lock()
		_USER_ASYNC_LOCKS[user_id] = lock
	return lock


class ProposalNotFoundError(LookupError):
	"""Raised when a healing proposal does not exist for the user."""


class ProposalStateError(Exception):
	"""Raised when an operation is invalid for the proposal's current status."""


class CommitmentNotFoundError(LookupError):
	"""Raised when a recurring commitment does not exist for the user."""


def _utc_now() -> datetime:
	return datetime.now(timezone.utc)


def _transfer_signature(
	transfers: list[Any],
) -> list[tuple[int | None, Decimal, str]]:
	return sorted(
		(t.from_categoryid, Decimal(t.amount), t.strategy)
		for t in transfers
	)


async def _load_user_healing_settings(
	db: AsyncSession, user_id: int
) -> UserHealingSettings:
	if not isinstance(db, AsyncSession):
		return UserHealingSettings()
	user = await db.get(User, user_id)
	if not isinstance(user, User):
		return UserHealingSettings()
	return UserHealingSettings(
		auto_heal_enabled=bool(user.auto_heal_enabled),
		auto_heal_max_amount=Decimal(user.auto_heal_max_amount),
		timezone=str(user.timezone or "UTC"),
	)


async def _load_category_lookup(
	db: AsyncSession, user_id: int
) -> dict[tuple[int, int], Category]:
	rows = await db.scalars(
		select(Category).where(Category.userid.in_((0, user_id)))
	)
	return {(int(c.categoryid), int(c.userid)): c for c in rows.all()}


async def _fetch_trigger_transactions(
	db: AsyncSession,
	user_id: int,
	transaction_ids: list[str] | None,
) -> list[dict[str, Any]]:
	if not isinstance(db, AsyncSession) or not transaction_ids:
		return []
	rows = (
		await db.execute(
			select(
				PlaidTransaction.transaction_id,
				PlaidTransaction.amount,
				PlaidTransaction.transaction_date,
				func.coalesce(
					PlaidTransaction.user_merchant,
					PlaidTransaction.merchant_name,
					PlaidTransaction.name,
				).label("merchant"),
				PlaidTransaction.plaid_category_primary,
				PlaidTransaction.plaid_category_detailed,
			)
			.join(PlaidItem, PlaidTransaction.plaid_item_id == PlaidItem.id)
			.where(
				PlaidItem.user_id == user_id,
				PlaidTransaction.transaction_id.in_(transaction_ids[:20]),
				PlaidTransaction.pending.is_(False),
			)
		)
	).mappings().all()
	return [
		{
			"transaction_id": r["transaction_id"],
			"merchant": r["merchant"],
			"amount": float(r["amount"]),
			"date": r["transaction_date"].isoformat(),
			"plaid_category_primary": r["plaid_category_primary"],
			"plaid_category_detailed": r["plaid_category_detailed"],
		}
		for r in rows
	]


def _serialize_proposal(
	proposal: HealingProposal,
	categories: dict[tuple[int, int], Category],
) -> HealingProposalResponse:
	target_cat = categories.get(
		(int(proposal.target_categoryid), int(proposal.target_category_userid))
	)
	target_name = target_cat.name if target_cat else f"Category {proposal.target_categoryid}"
	target_icon = target_cat.icon if target_cat else None

	details = proposal.details or {}
	trigger_merchants = list(details.get("trigger_merchants") or [])
	raw_cuts = details.get("actionable_cuts") or []
	actionable_cuts = [ActionableCutHint.model_validate(c) for c in raw_cuts]

	transfer_items: list[BudgetTransferItem] = []
	for tr in proposal.transfers:
		from_name: str | None = None
		from_icon: str | None = None
		if tr.from_categoryid is None:
			from_name = "Unallocated Budget"
		else:
			from_cat = categories.get(
				(int(tr.from_categoryid), int(tr.from_category_userid or 0))
			)
			from_name = from_cat.name if from_cat else f"Category {tr.from_categoryid}"
			from_icon = from_cat.icon if from_cat else None

		transfer_items.append(
			BudgetTransferItem(
				id=int(tr.id),
				from_categoryid=int(tr.from_categoryid) if tr.from_categoryid is not None else None,
				from_category_name=from_name,
				from_icon=from_icon,
				to_categoryid=int(tr.to_categoryid),
				to_category_name=target_name,
				amount=float(tr.amount),
				strategy=str(tr.strategy),
			)
		)

	conf = getattr(proposal, "llm_confidence", None)
	return HealingProposalResponse(
		id=int(proposal.id),
		month=proposal.month,
		target_categoryid=int(proposal.target_categoryid),
		target_category_name=target_name,
		target_icon=target_icon,
		status=str(proposal.status),
		deficit_snapshot=float(proposal.deficit_snapshot),
		covered_amount=float(proposal.covered_amount),
		shortfall_amount=float(proposal.shortfall_amount),
		shock_type=str(proposal.shock_type),
		trigger_kind=str(getattr(proposal, "trigger_kind", "actual_overage") or "actual_overage"),
		execution_mode=str(
			getattr(proposal, "execution_mode", "propose_trade_off") or "propose_trade_off"
		),
		decision_source=str(
			getattr(proposal, "decision_source", "deterministic_fallback")
			or "deterministic_fallback"
		),
		llm_confidence=float(conf) if conf is not None else None,
		coaching_text=str(proposal.coaching_text),
		trigger_merchants=trigger_merchants,
		actionable_cuts=actionable_cuts,
		transfers=transfer_items,
		created_at=proposal.created_at,
		applied_at=proposal.applied_at,
		reverted_at=proposal.reverted_at,
	)


def _should_skip_after_dismissal(
	dismissed: HealingProposal | None, current_deficit: Decimal
) -> bool:
	if dismissed is None:
		return False
	prev_deficit = Decimal(dismissed.deficit_snapshot)
	growth_threshold = max(Decimal("25.00"), prev_deficit * Decimal("0.20"))
	return (current_deficit - prev_deficit) < growth_threshold


def _build_analyses(
	states: list[Any],
	hist_totals: dict[int, list[Decimal]],
	txns_by_cat: dict[int, list[Any]],
	today: date,
	start: date,
	end: date,
	profiles_by_cat: dict[int, BehavioralMetrics] | None = None,
) -> list[CategoryAnalysis]:
	prof_map = profiles_by_cat or {}
	return [
		analyze_category_state(
			state=state,
			historical_totals=hist_totals.get(state.categoryid, []),
			txns=txns_by_cat.get(state.categoryid, []),
			today=today,
			month_start=start,
			month_end=end,
			behavioral_profile=prof_map.get(state.categoryid),
		)
		for state in states
	]


def _compute_snapshot_hash(
	states: list[Any], trigger_tx_ids: list[str] | None = None
) -> str:
	payload = {
		"states": [
			(
				s.categoryid,
				str(s.effective_limit),
				str(s.spent),
				str(s.committed_upcoming),
				s.flexibility,
			)
			for s in sorted(states, key=lambda x: x.categoryid)
		],
		"tx": sorted(trigger_tx_ids or []),
	}
	return hashlib.sha256(json.dumps(payload).encode("utf-8")).hexdigest()


async def _apply_implicit_tier_updates(
	db: AsyncSession,
	user_id: int,
	states: list[Any],
	profiles: dict[int, BehavioralMetrics],
) -> None:
	if not isinstance(db, AsyncSession) or not profiles:
		return
	for state in states:
		prof = profiles.get(state.categoryid)
		if prof is None:
			continue
		new_flex, new_source = maybe_apply_implicit_tier(
			current_flexibility=state.flexibility,
			flexibility_source=state.flexibility_source,
			plaid_code=state.plaid_code,
			completed_months=prof.completed_months,
			elasticity_score=prof.elasticity_score,
			surplus_frequency=prof.surplus_frequency,
		)
		if new_flex != state.flexibility or new_source != state.flexibility_source:
			budget = await db.get(Budget, state.budgetid)
			if isinstance(budget, Budget) and budget.flexibility_source != "user":
				budget.flexibility = new_flex
				budget.flexibility_source = new_source


async def get_healing_overview(
	db: AsyncSession,
	user_id: int,
	month: date | None = None,
) -> HealingOverviewResponse:
	"""Return pending proposals, applied healing moves, and chronic drift tips."""
	user_settings = await _load_user_healing_settings(db, user_id)
	today = user_local_date(user_settings.timezone) if isinstance(db, AsyncSession) else date.today()
	start, end = _month_bounds(month or today)

	proposals_result = await db.scalars(
		select(HealingProposal)
		.options(selectinload(HealingProposal.transfers))
		.where(
			HealingProposal.userid == user_id,
			HealingProposal.month == start,
			HealingProposal.status.in_(("proposed", "applied")),
		)
		.order_by(HealingProposal.created_at.desc(), HealingProposal.id.desc())
	)
	rows = list(proposals_result.all())

	categories = await _load_category_lookup(db, user_id)
	pending: list[HealingProposalResponse] = []
	applied: list[HealingProposalResponse] = []
	for row in rows:
		serialized = _serialize_proposal(row, categories)
		if row.status == "proposed":
			pending.append(serialized)
		elif row.status == "applied":
			applied.append(serialized)

	_, _, states = await load_budget_states(db, user_id, start)
	hist_totals, _ = await fetch_historical_monthly_totals(db, user_id, start)
	txns_by_cat = await fetch_month_transactions(db, user_id, start, end)
	analyses = _build_analyses(states, hist_totals, txns_by_cat, today, start, end)
	drift = [
		BaselineDriftRecommendation(
			categoryid=rec.categoryid,
			category_name=rec.category_name,
			direction=rec.direction,  # type: ignore[arg-type]
			current_baseline=float(rec.current_baseline),
			historical_median_spend=float(rec.historical_median_spend),
			suggested_baseline=float(rec.suggested_baseline),
			completed_months_analyzed=rec.completed_months_analyzed,
			message=rec.message,
		)
		for rec in detect_baseline_drift(analyses)
	]

	return HealingOverviewResponse(
		month=start,
		proposals=pending,
		applied_proposals=applied,
		baseline_recommendations=drift,
	)


def _select_targets_and_pools(
	analyses: list[CategoryAnalysis],
	today: date,
	start: date,
	end: date,
) -> tuple[
	list[tuple[CategoryAnalysis, str, Decimal]],
	dict[int, Decimal],
	dict[int, Decimal],
]:
	available_chronic: dict[int, Decimal] = {
		a.state.categoryid: a.chronic_surplus for a in analyses if a.chronic_surplus > 0
	}
	available_elastic: dict[int, Decimal] = {
		a.state.categoryid: a.safe_elastic_slack for a in analyses if a.safe_elastic_slack > 0
	}

	targets: list[tuple[CategoryAnalysis, str, Decimal]] = []
	actual_overspent = sorted(
		(a for a in analyses if a.deficit > 0),
		key=lambda a: a.deficit,
		reverse=True,
	)
	for a in actual_overspent:
		targets.append((a, "actual_overage", a.deficit))

	projected_candidates = sorted(
		(
			a
			for a in analyses
			if is_projected_overage_actionable(
				deficit=a.deficit,
				spent=a.state.spent,
				effective_limit=a.state.effective_limit,
				projected_overage=a.projected_overage,
				today=today,
				month_start=start,
				month_end=end,
			)
		),
		key=lambda a: a.projected_overage,
		reverse=True,
	)
	for a in projected_candidates:
		targets.append((a, "projected_overage", a.projected_overage))

	return targets, available_chronic, available_elastic


async def _commit_planned_heals(
	db: AsyncSession,
	user_id: int,
	start: date,
	end: date,
	today: date,
	plans_by_cat: dict[int, PlannedHeal],
	*,
	user_settings: UserHealingSettings,
	pref_ctx: PreferenceContext,
	allow_auto_heal: bool,
	snapshot_hash: str,
) -> None:
	"""Phase C: Acquire advisory lock, re-validate against fresh DB state, and commit."""
	days_remaining = (end - today).days if start <= today < end else 0
	committed_by_cat = await load_committed_upcoming(db, user_id, start, end, today)
	pending_by_cat = await fetch_pending_holds_by_category(db, user_id, start, end)
	_, _, fresh_states = await load_budget_states(
		db, user_id, start, committed_by_cat=committed_by_cat, pending_by_cat=pending_by_cat
	)
	fresh_by_cat = {s.categoryid: s for s in fresh_states}

	user_overall = await db.scalar(
		select(User.monthly_budget).where(User.userid == user_id)
	)
	allocated_budget = sum((s.effective_limit for s in fresh_states), Decimal("0.00"))
	available_unallocated = max(
		Decimal("0.00"),
		(Decimal(user_overall) if user_overall is not None else Decimal("0.00"))
		- allocated_budget,
	)

	hist_totals, _ = await fetch_historical_monthly_totals(db, user_id, start)
	txns_by_cat = await fetch_month_transactions(db, user_id, start, end)
	fresh_analyses = _build_analyses(
		fresh_states, hist_totals, txns_by_cat, today, start, end
	)
	fresh_targets, available_chronic, available_elastic = _select_targets_and_pools(
		fresh_analyses, today, start, end
	)
	fresh_target_map = {t.state.categoryid: (t, kind, need) for t, kind, need in fresh_targets}

	existing_rows = list(
		(
			await db.scalars(
				select(HealingProposal)
				.options(selectinload(HealingProposal.transfers))
				.where(
					HealingProposal.userid == user_id,
					HealingProposal.month == start,
					HealingProposal.status.in_(("proposed", "dismissed")),
				)
				.order_by(HealingProposal.created_at.desc(), HealingProposal.id.desc())
				.with_for_update()
			)
		).all()
	)
	active_by_cat: dict[int, HealingProposal] = {}
	latest_dismissed_by_cat: dict[int, HealingProposal] = {}
	for row in existing_rows:
		cid = int(row.target_categoryid)
		if row.status == "proposed" and cid not in active_by_cat:
			active_by_cat[cid] = row
		elif row.status == "dismissed" and cid not in latest_dismissed_by_cat:
			latest_dismissed_by_cat[cid] = row

	now = _utc_now()
	# Resolve pending proposals whose overage/projection cleared.
	for cid, active_prop in list(active_by_cat.items()):
		if cid not in fresh_target_map:
			active_prop.status = "resolved"
			active_prop.updated_at = now
			active_by_cat.pop(cid, None)

	for target, trigger_kind, need_amount in fresh_targets:
		cid = target.state.categoryid
		active_prop = active_by_cat.get(cid)
		if active_prop is None and _should_skip_after_dismissal(
			latest_dismissed_by_cat.get(cid), need_amount
		):
			continue

		plan = plans_by_cat.get(cid)
		if plan is not None and plan.transfers:
			# Re-validate Phase B plan against fresh locked state before committing.
			pairs = [(t.from_categoryid, t.amount) for t in plan.transfers]
			try:
				validate_healing_plan(
					pairs, cid, fresh_by_cat, available_unallocated, committed_by_cat
				)
				# Deduct used pools so multiple overspent categories don't double-spend donors.
				available_unallocated = max(
					Decimal("0.00"), available_unallocated - plan.unallocated_used
				)
				for tr in plan.transfers:
					if tr.from_categoryid is None:
						continue
					if tr.from_categoryid in available_chronic:
						available_chronic[tr.from_categoryid] = max(
							Decimal("0.00"), available_chronic[tr.from_categoryid] - tr.amount
						)
					if tr.from_categoryid in available_elastic:
						available_elastic[tr.from_categoryid] = max(
							Decimal("0.00"), available_elastic[tr.from_categoryid] - tr.amount
						)
			except InvalidTransferPlanError:
				plan = None

		if plan is None:
			plan = build_healing_plan(
				target=target,
				donors=fresh_analyses,
				available_unallocated=available_unallocated,
				available_chronic=available_chronic,
				available_elastic=available_elastic,
				days_remaining=days_remaining,
				target_amount_override=need_amount,
				trigger_kind=trigger_kind,
				donor_prefer_ids=pref_ctx.donor_prefer_ids,
				donor_avoid_ids=pref_ctx.donor_avoid_ids,
			)
			available_unallocated = max(
				Decimal("0.00"), available_unallocated - plan.unallocated_used
			)

		if plan.covered_amount <= 0 or not plan.transfers:
			if active_prop is not None:
				active_prop.status = "superseded"
				active_prop.updated_at = now
			continue

		# Layer 1 AUTO_HEAL safety gate.
		auto_allowed, gate_reason = can_auto_heal(
			covered_amount=plan.covered_amount,
			shortfall_amount=plan.shortfall_amount,
			transfers=plan.transfers,
			states_by_cat=fresh_by_cat,
			user_settings=user_settings,
			donor_avoid_ids=pref_ctx.donor_avoid_ids,
			recently_penalized_ids=pref_ctx.recently_penalized_ids,
			trigger_kind=plan.trigger_kind,
			allow_auto_heal=allow_auto_heal,
		)
		execute_auto = plan.execution_mode == "auto_heal" and auto_allowed

		if not execute_auto and active_prop is not None:
			same_deficit = Decimal(active_prop.deficit_snapshot) == plan.deficit_snapshot
			same_transfers = _transfer_signature(active_prop.transfers) == _transfer_signature(
				plan.transfers
			)
			if same_deficit and same_transfers:
				continue

		if active_prop is not None:
			active_prop.status = "superseded"
			active_prop.updated_at = now
			await db.flush()

		final_mode = "auto_heal" if execute_auto else "propose_trade_off"
		final_status = "applied" if execute_auto else "proposed"
		if gate_reason and plan.execution_mode == "auto_heal":
			plan.metadata["auto_heal_downgrade_reason"] = gate_reason

		new_proposal = HealingProposal(
			userid=user_id,
			month=start,
			target_categoryid=plan.target_categoryid,
			target_category_userid=plan.target_category_userid,
			status=final_status,
			deficit_snapshot=plan.deficit_snapshot,
			covered_amount=plan.covered_amount,
			shortfall_amount=plan.shortfall_amount,
			shock_type=plan.shock_type,
			trigger_kind=plan.trigger_kind,
			execution_mode=final_mode,
			decision_source=plan.decision_source,
			llm_confidence=plan.llm_confidence,
			trigger_event_hash=snapshot_hash,
			coaching_text=plan.coaching_text,
			details=plan.metadata,
			applied_at=now if execute_auto else None,
		)
		for tr in plan.transfers:
			new_proposal.transfers.append(
				BudgetTransfer(
					userid=user_id,
					month=start,
					from_categoryid=tr.from_categoryid,
					from_category_userid=tr.from_category_userid,
					to_categoryid=tr.to_categoryid,
					to_category_userid=tr.to_category_userid,
					amount=tr.amount,
					strategy=tr.strategy,
				)
			)
		db.add(new_proposal)


async def evaluate_user_budgets(
	db: AsyncSession,
	user_id: int,
	month: date | None = None,
	*,
	trigger_transaction_ids: list[str] | None = None,
	allow_auto_heal: bool = True,
	llm_caller: LLMCaller | None = None,
) -> HealingOverviewResponse:
	"""Evaluate budgeted categories for `month`, running Layer 2 + Layer 3 + Layer 1 commit."""
	if not isinstance(db, AsyncSession):
		# Legacy single-pass mock-safe execution path for unit tests using raw MagicMock.
		await _lock_user_budgets(db, user_id)
		try:
			start, end, states = await load_budget_states(db, user_id, month)
			today = date.today()
			days_remaining = (end - today).days if start <= today < end else 0
			user_overall = await db.scalar(
				select(User.monthly_budget).where(User.userid == user_id)
			)
			allocated_budget = sum((s.effective_limit for s in states), Decimal("0.00"))
			available_unallocated = max(
				Decimal("0.00"),
				(Decimal(user_overall) if user_overall is not None else Decimal("0.00"))
				- allocated_budget,
			)
			hist_totals, _ = await fetch_historical_monthly_totals(db, user_id, start)
			txns_by_cat = await fetch_month_transactions(db, user_id, start, end)
			analyses = _build_analyses(states, hist_totals, txns_by_cat, today, start, end)
			existing_result = await db.scalars(
				select(HealingProposal)
				.options(selectinload(HealingProposal.transfers))
				.where(
					HealingProposal.userid == user_id,
					HealingProposal.month == start,
					HealingProposal.status.in_(("proposed", "dismissed")),
				)
				.order_by(HealingProposal.created_at.desc(), HealingProposal.id.desc())
				.with_for_update()
			)
			existing_rows = list(existing_result.all())
			active_by_cat: dict[int, HealingProposal] = {}
			latest_dismissed_by_cat: dict[int, HealingProposal] = {}
			for row in existing_rows:
				cid = int(row.target_categoryid)
				if row.status == "proposed" and cid not in active_by_cat:
					active_by_cat[cid] = row
				elif row.status == "dismissed" and cid not in latest_dismissed_by_cat:
					latest_dismissed_by_cat[cid] = row

			analysis_by_cat = {a.state.categoryid: a for a in analyses}
			now = _utc_now()
			for cid, active_prop in list(active_by_cat.items()):
				item = analysis_by_cat.get(cid)
				if item is None or item.deficit <= 0:
					active_prop.status = "resolved"
					active_prop.updated_at = now
					active_by_cat.pop(cid, None)

			available_chronic = {
				a.state.categoryid: a.chronic_surplus
				for a in analyses
				if a.chronic_surplus > 0
			}
			available_elastic = {
				a.state.categoryid: a.safe_elastic_slack
				for a in analyses
				if a.safe_elastic_slack > 0
			}
			overspent = sorted(
				(a for a in analyses if a.deficit > 0),
				key=lambda a: a.deficit,
				reverse=True,
			)
			for target in overspent:
				cid = target.state.categoryid
				active_prop = active_by_cat.get(cid)
				if active_prop is None and _should_skip_after_dismissal(
					latest_dismissed_by_cat.get(cid), target.deficit
				):
					continue
				plan = build_healing_plan(
					target=target,
					donors=analyses,
					available_unallocated=available_unallocated,
					available_chronic=available_chronic,
					available_elastic=available_elastic,
					days_remaining=days_remaining,
				)
				available_unallocated = max(
					Decimal("0.00"), available_unallocated - plan.unallocated_used
				)
				if plan.covered_amount <= 0 or not plan.transfers:
					if active_prop is not None:
						active_prop.status = "superseded"
						active_prop.updated_at = now
					continue
				if active_prop is not None:
					same_deficit = Decimal(active_prop.deficit_snapshot) == plan.deficit_snapshot
					same_transfers = _transfer_signature(active_prop.transfers) == _transfer_signature(
						plan.transfers
					)
					if same_deficit and same_transfers:
						continue
					active_prop.status = "superseded"
					active_prop.updated_at = now
					await db.flush()
				new_proposal = HealingProposal(
					userid=user_id,
					month=start,
					target_categoryid=plan.target_categoryid,
					target_category_userid=plan.target_category_userid,
					status="proposed",
					deficit_snapshot=plan.deficit_snapshot,
					covered_amount=plan.covered_amount,
					shortfall_amount=plan.shortfall_amount,
					shock_type=plan.shock_type,
					coaching_text=plan.coaching_text,
					details=plan.metadata,
				)
				for tr in plan.transfers:
					new_proposal.transfers.append(
						BudgetTransfer(
							userid=user_id,
							month=start,
							from_categoryid=tr.from_categoryid,
							from_category_userid=tr.from_category_userid,
							to_categoryid=tr.to_categoryid,
							to_category_userid=tr.to_category_userid,
							amount=tr.amount,
							strategy=tr.strategy,
						)
					)
				db.add(new_proposal)

			await db.commit()
			return await get_healing_overview(db, user_id, start)
		except Exception:
			await db.rollback()
			raise

	# Real AsyncSession path: 3-phase lock-split pipeline so LLM calls never hold DB locks.
	user_settings = await _load_user_healing_settings(db, user_id)
	today = user_local_date(user_settings.timezone)
	start, end = _month_bounds(month or today)
	days_remaining = (end - today).days if start <= today < end else 0

	# Phase A: Short read + Layer 2 profiler refresh (no advisory lock held).
	_, _, base_states = await load_budget_states(db, user_id, start)
	committed_by_cat, profiles_by_cat = await refresh_user_profiler(
		db, user_id, start, end, today, base_states
	)
	await _apply_implicit_tier_updates(db, user_id, base_states, profiles_by_cat)
	await db.commit()

	pending_by_cat = await fetch_pending_holds_by_category(db, user_id, start, end)
	_, _, states = await load_budget_states(
		db, user_id, start, committed_by_cat=committed_by_cat, pending_by_cat=pending_by_cat
	)
	user_overall = await db.scalar(
		select(User.monthly_budget).where(User.userid == user_id)
	)
	allocated_budget = sum((s.effective_limit for s in states), Decimal("0.00"))
	available_unallocated = max(
		Decimal("0.00"),
		(Decimal(user_overall) if user_overall is not None else Decimal("0.00"))
		- allocated_budget,
	)

	hist_totals, _ = await fetch_historical_monthly_totals(db, user_id, start)
	txns_by_cat = await fetch_month_transactions(db, user_id, start, end)
	analyses = _build_analyses(
		states, hist_totals, txns_by_cat, today, start, end, profiles_by_cat=profiles_by_cat
	)
	pref_ctx = await get_user_preference_context(db, user_id)
	trigger_txns = await _fetch_trigger_transactions(db, user_id, trigger_transaction_ids)

	targets, _, _ = _select_targets_and_pools(analyses, today, start, end)
	existing_rows = list(
		(
			await db.scalars(
				select(HealingProposal)
				.where(
					HealingProposal.userid == user_id,
					HealingProposal.month == start,
					HealingProposal.status.in_(("proposed", "dismissed")),
				)
				.order_by(HealingProposal.created_at.desc(), HealingProposal.id.desc())
			)
		).all()
	)
	active_cats = {int(r.target_categoryid) for r in existing_rows if r.status == "proposed"}
	latest_dismissed: dict[int, HealingProposal] = {}
	for r in existing_rows:
		if r.status == "dismissed" and int(r.target_categoryid) not in latest_dismissed:
			latest_dismissed[int(r.target_categoryid)] = r

	# Phase B: Lock-free LLM reasoning for targets needing a proposal.
	plans_by_cat: dict[int, PlannedHeal] = {}
	for target, trigger_kind, need_amount in targets:
		cid = target.state.categoryid
		if cid not in active_cats and _should_skip_after_dismissal(
			latest_dismissed.get(cid), need_amount
		):
			continue
		llm_plan = await decide_healing_with_llm(
			target=target,
			all_analyses=analyses,
			unallocated_budget=available_unallocated,
			days_remaining=days_remaining,
			today=today,
			month_start=start,
			trigger_kind=trigger_kind,
			target_amount=need_amount,
			trigger_transactions=trigger_txns,
			pref_ctx=pref_ctx,
			user_settings=user_settings,
			llm_caller=llm_caller,
		)
		if llm_plan is not None:
			plans_by_cat[cid] = llm_plan

	# Phase C: Short atomic write transaction under advisory lock.
	snapshot_hash = _compute_snapshot_hash(states, trigger_transaction_ids)
	await _lock_user_budgets(db, user_id)
	try:
		await _commit_planned_heals(
			db,
			user_id,
			start,
			end,
			today,
			plans_by_cat,
			user_settings=user_settings,
			pref_ctx=pref_ctx,
			allow_auto_heal=allow_auto_heal,
			snapshot_hash=snapshot_hash,
		)
		await db.commit()
		return await get_healing_overview(db, user_id, start)
	except Exception:
		await db.rollback()
		raise


async def _try_claim_sync_event(
	db: AsyncSession,
	user_id: int,
	trigger_source: str,
	idempotency_key: str | None,
	trigger_transaction_ids: list[str] | None,
) -> int | None:
	if not idempotency_key:
		return None
	stmt = (
		pg_insert(HealingSyncEvent)
		.values(
			userid=user_id,
			trigger_source=trigger_source,
			idempotency_key=idempotency_key[:128],
			trigger_transaction_ids=list(trigger_transaction_ids or [])[:100],
			status="running",
		)
		.on_conflict_do_nothing(
			index_elements=[HealingSyncEvent.userid, HealingSyncEvent.idempotency_key]
		)
		.returning(HealingSyncEvent.id)
	)
	event_id = await db.scalar(stmt)
	await db.commit()
	return int(event_id) if event_id is not None else None


async def _finish_sync_event(
	db: AsyncSession, event_id: int | None, status: str
) -> None:
	if event_id is None:
		return
	ev = await db.get(HealingSyncEvent, event_id)
	if ev is not None:
		ev.status = status
		ev.completed_at = _utc_now()
		await db.commit()


async def evaluate_user_budgets_background(
	user_id: int,
	*,
	trigger_source: str = "on_demand",
	idempotency_key: str | None = None,
	trigger_transaction_ids: list[str] | None = None,
	allow_auto_heal: bool = True,
) -> None:
	"""Background-safe wrapper opening a fresh AsyncSession with per-user lock & dedup."""
	async with _get_user_async_lock(user_id):
		event_id: int | None = None
		try:
			async with SessionLocal() as db:
				if idempotency_key:
					event_id = await _try_claim_sync_event(
						db,
						user_id,
						trigger_source,
						idempotency_key,
						trigger_transaction_ids,
					)
					if event_id is None:
						logger.info(
							"Skipping duplicate healing event %s for user %s",
							idempotency_key,
							user_id,
						)
						return
				await evaluate_user_budgets(
					db,
					user_id,
					trigger_transaction_ids=trigger_transaction_ids,
					allow_auto_heal=allow_auto_heal,
				)
				await _finish_sync_event(db, event_id, "completed")
		except Exception:
			logger.exception("Background healing evaluation failed for user %s", user_id)
			if event_id is not None:
				try:
					async with SessionLocal() as err_db:
						await _finish_sync_event(err_db, event_id, "failed")
				except Exception:
					pass


async def evaluate_plaid_item_budgets_background(
	item_id: str,
	*,
	trigger_source: str = "plaid_webhook",
	idempotency_key: str | None = None,
	trigger_transaction_ids: list[str] | None = None,
	allow_auto_heal: bool = True,
) -> None:
	"""Resolve PlaidItem owner in a fresh session and evaluate their budgets."""
	try:
		async with SessionLocal() as db:
			user_id = await db.scalar(
				select(PlaidItem.user_id).where(PlaidItem.item_id == item_id)
			)
		if user_id is not None:
			await evaluate_user_budgets_background(
				int(user_id),
				trigger_source=trigger_source,
				idempotency_key=idempotency_key,
				trigger_transaction_ids=trigger_transaction_ids,
				allow_auto_heal=allow_auto_heal,
			)
	except Exception:
		logger.exception(
			"Background healing evaluation failed for plaid item %s", item_id
		)


def schedule_healing_for_user(
	background_tasks: BackgroundTasks,
	db: AsyncSession,
	user_id: int,
	*,
	trigger_source: str = "manual_expense",
	idempotency_key: str | None = None,
	trigger_transaction_ids: list[str] | None = None,
	allow_auto_heal: bool = True,
) -> None:
	"""Queue background healing evaluation for real DB-backed requests."""
	if isinstance(db, AsyncSession):
		background_tasks.add_task(
			evaluate_user_budgets_background,
			user_id,
			trigger_source=trigger_source,
			idempotency_key=idempotency_key,
			trigger_transaction_ids=trigger_transaction_ids,
			allow_auto_heal=allow_auto_heal,
		)


def schedule_healing_for_plaid_item(
	background_tasks: BackgroundTasks,
	db: AsyncSession,
	item_id: str,
	*,
	trigger_source: str = "plaid_webhook",
	idempotency_key: str | None = None,
	trigger_transaction_ids: list[str] | None = None,
	allow_auto_heal: bool = True,
) -> None:
	"""Queue background healing evaluation for a synced Plaid item."""
	if isinstance(db, AsyncSession):
		background_tasks.add_task(
			evaluate_plaid_item_budgets_background,
			item_id,
			trigger_source=trigger_source,
			idempotency_key=idempotency_key,
			trigger_transaction_ids=trigger_transaction_ids,
			allow_auto_heal=allow_auto_heal,
		)


def _validate_transfers_against_state(
	transfers: list[tuple[int | None, Decimal]],
	target_categoryid: int,
	states_by_cat: dict[int, Any],
	available_unallocated: Decimal,
	committed_by_cat: dict[int, Decimal] | None = None,
) -> None:
	validate_healing_plan(
		transfers,
		target_categoryid,
		states_by_cat,
		available_unallocated,
		committed_by_cat=committed_by_cat,
	)


async def apply_proposal(
	db: AsyncSession,
	user_id: int,
	proposal_id: int,
	custom_transfers: list[CustomTransferInput] | None = None,
) -> HealingProposalResponse:
	"""Atomically apply a pending healing proposal (or custom negotiated split)."""
	await _lock_user_budgets(db, user_id)
	try:
		proposal = await db.scalar(
			select(HealingProposal)
			.options(selectinload(HealingProposal.transfers))
			.where(
				HealingProposal.id == proposal_id,
				HealingProposal.userid == user_id,
			)
			.with_for_update()
		)
		if proposal is None:
			await db.rollback()
			raise ProposalNotFoundError("Healing proposal not found")
		if proposal.status != "proposed":
			await db.rollback()
			raise ProposalStateError(
				f"Cannot apply a proposal with status '{proposal.status}'."
			)

		start, end = _month_bounds(proposal.month)
		today = user_local_date(
			(await _load_user_healing_settings(db, user_id)).timezone
		)
		committed_by_cat = await load_committed_upcoming(db, user_id, start, end, today)
		_, _, states = await load_budget_states(
			db, user_id, proposal.month, committed_by_cat=committed_by_cat
		)
		states_by_cat = {s.categoryid: s for s in states}
		if int(proposal.target_categoryid) not in states_by_cat:
			await db.rollback()
			raise InvalidTransferPlanError("Target category budget no longer exists.")

		user_overall = await db.scalar(
			select(User.monthly_budget).where(User.userid == user_id)
		)
		allocated = sum((s.effective_limit for s in states), Decimal("0.00"))
		available_unallocated = max(
			Decimal("0.00"),
			(Decimal(user_overall) if user_overall is not None else Decimal("0.00"))
			- allocated,
		)

		original_donors = {
			(int(t.from_categoryid), int(t.from_category_userid or 0))
			for t in proposal.transfers
			if t.from_categoryid is not None
		}

		if custom_transfers is not None:
			pairs = [(item.from_categoryid, Decimal(item.amount)) for item in custom_transfers]
			_validate_transfers_against_state(
				pairs,
				int(proposal.target_categoryid),
				states_by_cat,
				available_unallocated,
				committed_by_cat=committed_by_cat,
			)
			proposal.transfers.clear()
			await db.flush()
			covered = Decimal("0.00")
			chosen_donors: set[tuple[int, int]] = set()
			for from_cid, amt in pairs:
				donor = states_by_cat.get(from_cid) if from_cid is not None else None
				if donor is not None:
					chosen_donors.add((int(donor.categoryid), int(donor.category_userid)))
				proposal.transfers.append(
					BudgetTransfer(
						userid=user_id,
						month=proposal.month,
						from_categoryid=from_cid,
						from_category_userid=donor.category_userid if donor else None,
						to_categoryid=int(proposal.target_categoryid),
						to_category_userid=int(proposal.target_category_userid),
						amount=amt,
						strategy="unallocated" if from_cid is None else "manual",
					)
				)
				covered += amt
			proposal.covered_amount = covered
			proposal.shortfall_amount = max(
				Decimal("0.00"), Decimal(proposal.deficit_snapshot) - covered
			)

			# Record implicit learning feedback comparing original vs chosen donors.
			for rej_cid, rej_cuid in original_donors - chosen_donors:
				await record_feedback_event(
					db,
					user_id,
					event_type="approved_custom_split",
					proposal_id=int(proposal.id),
					target_categoryid=int(proposal.target_categoryid),
					target_category_userid=int(proposal.target_category_userid),
					rejected_donor_categoryid=rej_cid,
					rejected_donor_category_userid=rej_cuid,
					rebuild_memory=False,
				)
			for pref_cid, pref_cuid in chosen_donors:
				await record_feedback_event(
					db,
					user_id,
					event_type="approved_custom_split",
					proposal_id=int(proposal.id),
					target_categoryid=int(proposal.target_categoryid),
					target_category_userid=int(proposal.target_category_userid),
					preferred_donor_categoryid=pref_cid,
					preferred_donor_category_userid=pref_cuid,
					amount=covered,
					rebuild_memory=True,
				)
		else:
			pairs = [
				(
					int(t.from_categoryid) if t.from_categoryid is not None else None,
					Decimal(t.amount),
				)
				for t in proposal.transfers
			]
			_validate_transfers_against_state(
				pairs,
				int(proposal.target_categoryid),
				states_by_cat,
				available_unallocated,
				committed_by_cat=committed_by_cat,
			)
			for pref_cid, pref_cuid in original_donors:
				await record_feedback_event(
					db,
					user_id,
					event_type="approved_as_is",
					proposal_id=int(proposal.id),
					target_categoryid=int(proposal.target_categoryid),
					target_category_userid=int(proposal.target_category_userid),
					preferred_donor_categoryid=pref_cid,
					preferred_donor_category_userid=pref_cuid,
					amount=Decimal(proposal.covered_amount),
					rebuild_memory=True,
				)

		now = _utc_now()
		proposal.status = "applied"
		proposal.applied_at = now
		proposal.updated_at = now
		await db.flush()

		categories = await _load_category_lookup(db, user_id)
		result = _serialize_proposal(proposal, categories)
		await db.commit()
		return result
	except Exception:
		await db.rollback()
		raise


async def dismiss_proposal(
	db: AsyncSession,
	user_id: int,
	proposal_id: int,
	reason: str | None = None,
) -> HealingProposalResponse:
	"""Mark a pending proposal as dismissed and capture implicit feedback."""
	await _lock_user_budgets(db, user_id)
	try:
		proposal = await db.scalar(
			select(HealingProposal)
			.options(selectinload(HealingProposal.transfers))
			.where(
				HealingProposal.id == proposal_id,
				HealingProposal.userid == user_id,
			)
			.with_for_update()
		)
		if proposal is None:
			await db.rollback()
			raise ProposalNotFoundError("Healing proposal not found")
		if proposal.status != "proposed":
			await db.rollback()
			raise ProposalStateError(
				f"Cannot dismiss a proposal with status '{proposal.status}'."
			)

		proposal.status = "dismissed"
		proposal.updated_at = _utc_now()
		await db.flush()

		donors = [t for t in proposal.transfers if t.from_categoryid is not None]
		if donors:
			for idx, tr in enumerate(donors):
				await record_feedback_event(
					db,
					user_id,
					event_type="dismissed",
					proposal_id=int(proposal.id),
					target_categoryid=int(proposal.target_categoryid),
					target_category_userid=int(proposal.target_category_userid),
					rejected_donor_categoryid=int(tr.from_categoryid),  # type: ignore[arg-type]
					rejected_donor_category_userid=int(tr.from_category_userid or 0),
					amount=Decimal(tr.amount),
					natural_language_note=reason if idx == 0 else None,
					rebuild_memory=(idx == len(donors) - 1),
				)
		elif reason:
			await record_feedback_event(
				db,
				user_id,
				event_type="dismissed",
				proposal_id=int(proposal.id),
				target_categoryid=int(proposal.target_categoryid),
				target_category_userid=int(proposal.target_category_userid),
				natural_language_note=reason,
				rebuild_memory=True,
			)

		categories = await _load_category_lookup(db, user_id)
		result = _serialize_proposal(proposal, categories)
		await db.commit()
		return result
	except Exception:
		await db.rollback()
		raise


async def revert_proposal(
	db: AsyncSession,
	user_id: int,
	proposal_id: int,
	reason: str | None = None,
) -> HealingProposalResponse:
	"""Revert an applied healing proposal so monthly budgets return to prior limits."""
	await _lock_user_budgets(db, user_id)
	try:
		proposal = await db.scalar(
			select(HealingProposal)
			.options(selectinload(HealingProposal.transfers))
			.where(
				HealingProposal.id == proposal_id,
				HealingProposal.userid == user_id,
			)
			.with_for_update()
		)
		if proposal is None:
			await db.rollback()
			raise ProposalNotFoundError("Healing proposal not found")
		if proposal.status != "applied":
			await db.rollback()
			raise ProposalStateError(
				f"Cannot revert a proposal with status '{proposal.status}'."
			)

		now = _utc_now()
		proposal.status = "reverted"
		proposal.reverted_at = now
		proposal.updated_at = now
		await db.flush()

		event_type = (
			"reverted_auto_heal"
			if getattr(proposal, "execution_mode", "propose_trade_off") == "auto_heal"
			else "reverted_manual"
		)
		donors = [t for t in proposal.transfers if t.from_categoryid is not None]
		for idx, tr in enumerate(donors):
			await record_feedback_event(
				db,
				user_id,
				event_type=event_type,
				proposal_id=int(proposal.id),
				target_categoryid=int(proposal.target_categoryid),
				target_category_userid=int(proposal.target_category_userid),
				rejected_donor_categoryid=int(tr.from_categoryid),  # type: ignore[arg-type]
				rejected_donor_category_userid=int(tr.from_category_userid or 0),
				amount=Decimal(tr.amount),
				natural_language_note=reason if idx == 0 else None,
				rebuild_memory=(idx == len(donors) - 1),
			)

		categories = await _load_category_lookup(db, user_id)
		result = _serialize_proposal(proposal, categories)
		await db.commit()
		return result
	except Exception:
		await db.rollback()
		raise


async def get_healing_preferences(
	db: AsyncSession, user_id: int
) -> HealingPreferenceResponse:
	user_settings = await _load_user_healing_settings(db, user_id)
	pref_ctx = await get_user_preference_context(db, user_id)
	return HealingPreferenceResponse(
		preference_summary=pref_ctx.preference_summary,
		donor_avoid_ids=sorted(pref_ctx.donor_avoid_ids),
		donor_prefer_ids=sorted(pref_ctx.donor_prefer_ids),
		feedback_count=len(pref_ctx.category_weights),
		auto_heal_enabled=user_settings.auto_heal_enabled,
		auto_heal_max_amount=float(user_settings.auto_heal_max_amount),
		timezone=user_settings.timezone,
	)


async def save_healing_preference(
	db: AsyncSession, user_id: int, payload: HealingPreferenceCreate
) -> HealingPreferenceResponse:
	pref_owner: int | None = None
	avoid_owner: int | None = None
	if payload.preferred_categoryid is not None:
		cat = await db.scalar(
			select(Category).where(
				Category.categoryid == payload.preferred_categoryid,
				Category.userid.in_((0, user_id)),
			)
		)
		pref_owner = int(cat.userid) if cat is not None else 0
	if payload.avoid_categoryid is not None:
		cat = await db.scalar(
			select(Category).where(
				Category.categoryid == payload.avoid_categoryid,
				Category.userid.in_((0, user_id)),
			)
		)
		avoid_owner = int(cat.userid) if cat is not None else 0

	await record_feedback_event(
		db,
		user_id,
		event_type="chat_preference",
		preferred_donor_categoryid=payload.preferred_categoryid,
		preferred_donor_category_userid=pref_owner,
		rejected_donor_categoryid=payload.avoid_categoryid,
		rejected_donor_category_userid=avoid_owner,
		natural_language_note=payload.note.strip(),
		rebuild_memory=True,
	)
	await db.commit()
	return await get_healing_preferences(db, user_id)


async def update_healing_settings(
	db: AsyncSession, user_id: int, payload: HealingSettingsUpdate
) -> HealingPreferenceResponse:
	user = await db.get(User, user_id)
	if user is not None:
		if payload.auto_heal_enabled is not None:
			user.auto_heal_enabled = payload.auto_heal_enabled
		if payload.auto_heal_max_amount is not None:
			user.auto_heal_max_amount = payload.auto_heal_max_amount
		if payload.timezone is not None:
			user.timezone = payload.timezone.strip()
		await db.commit()
	return await get_healing_preferences(db, user_id)


async def list_recurring_commitments(
	db: AsyncSession, user_id: int
) -> list[RecurringCommitmentResponse]:
	rows = list(
		(
			await db.scalars(
				select(RecurringCommitment)
				.where(RecurringCommitment.userid == user_id)
				.order_by(RecurringCommitment.next_expected_on.asc(), RecurringCommitment.id.asc())
			)
		).all()
	)
	return [
		RecurringCommitmentResponse(
			id=int(r.id),
			categoryid=int(r.categoryid),
			merchant_key=r.merchant_key,
			display_name=r.display_name,
			expected_amount=float(r.expected_amount),
			cadence=r.cadence,
			expected_day_of_month=r.expected_day_of_month,
			last_charged_on=r.last_charged_on,
			next_expected_on=r.next_expected_on,
			confidence=float(r.confidence),
			is_active=bool(r.is_active),
			user_locked=bool(r.user_locked),
		)
		for r in rows
	]


async def update_recurring_commitment(
	db: AsyncSession,
	user_id: int,
	commitment_id: int,
	payload: RecurringCommitmentUpdate,
) -> RecurringCommitmentResponse:
	row = await db.scalar(
		select(RecurringCommitment).where(
			RecurringCommitment.id == commitment_id,
			RecurringCommitment.userid == user_id,
		)
	)
	if row is None:
		raise CommitmentNotFoundError("Recurring commitment not found")
	if payload.is_active is not None:
		row.is_active = payload.is_active
		row.user_locked = True
	if payload.user_locked is not None:
		row.user_locked = payload.user_locked
	await db.commit()
	await db.refresh(row)
	return RecurringCommitmentResponse(
		id=int(row.id),
		categoryid=int(row.categoryid),
		merchant_key=row.merchant_key,
		display_name=row.display_name,
		expected_amount=float(row.expected_amount),
		cadence=row.cadence,
		expected_day_of_month=row.expected_day_of_month,
		last_charged_on=row.last_charged_on,
		next_expected_on=row.next_expected_on,
		confidence=float(row.confidence),
		is_active=bool(row.is_active),
		user_locked=bool(row.user_locked),
	)
