"""Database orchestration and lifecycle management for self-healing budgets."""

import logging
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi import BackgroundTasks
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth.models import User
from app.plaid.models import PlaidItem
from app.budgets.healing.analyzer import (
	CategoryAnalysis,
	analyze_category_state,
	detect_baseline_drift,
	fetch_historical_monthly_totals,
	fetch_month_transactions,
	load_budget_states,
)
from app.budgets.healing.planner import PlannedHeal, build_healing_plan
from app.budgets.healing.schemas import (
	ActionableCutHint,
	BaselineDriftRecommendation,
	BudgetTransferItem,
	CustomTransferInput,
	HealingOverviewResponse,
	HealingProposalResponse,
)
from app.budgets.models import BudgetTransfer, HealingProposal
from app.budgets.service.hierarchy import _lock_user_budgets
from app.budgets.service.spend import _month_bounds
from app.category.models import Category
from app.db.database import SessionLocal

logger = logging.getLogger("app.budgets.healing")


class ProposalNotFoundError(LookupError):
	"""Raised when a healing proposal does not exist for the user."""


class ProposalStateError(Exception):
	"""Raised when an operation is invalid for the proposal's current status."""


class InvalidTransferPlanError(Exception):
	"""Raised when proposed or custom transfers violate budget invariants."""


def _utc_now() -> datetime:
	return datetime.now(timezone.utc)


def _transfer_signature(
	transfers: list[Any],
) -> list[tuple[int | None, Decimal, str]]:
	return sorted(
		(t.from_categoryid, Decimal(t.amount), t.strategy)
		for t in transfers
	)


async def _load_category_lookup(
	db: AsyncSession, user_id: int
) -> dict[tuple[int, int], Category]:
	rows = await db.scalars(
		select(Category).where(Category.userid.in_((0, user_id)))
	)
	return {(int(c.categoryid), int(c.userid)): c for c in rows.all()}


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
) -> list[CategoryAnalysis]:
	return [
		analyze_category_state(
			state=state,
			historical_totals=hist_totals.get(state.categoryid, []),
			txns=txns_by_cat.get(state.categoryid, []),
			today=today,
			month_start=start,
			month_end=end,
		)
		for state in states
	]


async def get_healing_overview(
	db: AsyncSession,
	user_id: int,
	month: date | None = None,
) -> HealingOverviewResponse:
	"""Return pending proposals, applied healing moves, and chronic drift tips."""
	start, end = _month_bounds(month)
	today = date.today()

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


async def evaluate_user_budgets(
	db: AsyncSession,
	user_id: int,
	month: date | None = None,
) -> HealingOverviewResponse:
	"""Evaluate budgeted categories for `month`, updating or creating healing proposals."""
	await _lock_user_budgets(db, user_id)
	try:
		start, end, states = await load_budget_states(db, user_id, month)
		today = date.today()
		days_remaining = (end - today).days if start <= today < end else 0

		user_overall = await db.scalar(
			select(User.monthly_budget).where(User.userid == user_id)
		)
		allocated_budget = sum(
			(s.effective_limit for s in states), Decimal("0.00")
		)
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

		# Resolve pending proposals whose overage disappeared (e.g. expense deleted/edited).
		for cid, active_prop in list(active_by_cat.items()):
			item = analysis_by_cat.get(cid)
			if item is None or item.deficit <= 0:
				active_prop.status = "resolved"
				active_prop.updated_at = now
				active_by_cat.pop(cid, None)

		available_chronic: dict[int, Decimal] = {
			a.state.categoryid: a.chronic_surplus for a in analyses if a.chronic_surplus > 0
		}
		available_elastic: dict[int, Decimal] = {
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

			plan: PlannedHeal = build_healing_plan(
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

			# Only surface actionable proposals that have at least one valid transfer.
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

				# Supersede old proposal before inserting new one (partial unique index).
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


async def evaluate_user_budgets_background(user_id: int) -> None:
	"""Background-safe wrapper opening a fresh AsyncSession after route commit."""
	try:
		async with SessionLocal() as db:
			await evaluate_user_budgets(db, user_id)
	except Exception:
		logger.exception("Background healing evaluation failed for user %s", user_id)


async def evaluate_plaid_item_budgets_background(item_id: str) -> None:
	"""Resolve PlaidItem owner in a fresh session and evaluate their budgets."""
	try:
		async with SessionLocal() as db:
			user_id = await db.scalar(
				select(PlaidItem.user_id).where(PlaidItem.item_id == item_id)
			)
			if user_id is not None:
				await evaluate_user_budgets(db, int(user_id))
	except Exception:
		logger.exception(
			"Background healing evaluation failed for plaid item %s", item_id
		)


def schedule_healing_for_user(
	background_tasks: BackgroundTasks, db: AsyncSession, user_id: int
) -> None:
	"""Queue background healing evaluation for real DB-backed requests."""
	if isinstance(db, AsyncSession):
		background_tasks.add_task(evaluate_user_budgets_background, user_id)


def schedule_healing_for_plaid_item(
	background_tasks: BackgroundTasks, db: AsyncSession, item_id: str
) -> None:
	"""Queue background healing evaluation for a synced Plaid item."""
	if isinstance(db, AsyncSession):
		background_tasks.add_task(evaluate_plaid_item_budgets_background, item_id)


def _validate_transfers_against_state(
	transfers: list[tuple[int | None, Decimal]],
	target_categoryid: int,
	states_by_cat: dict[int, Any],
	available_unallocated: Decimal,
) -> None:
	if not transfers:
		raise InvalidTransferPlanError("At least one budget transfer is required.")

	unallocated_requested = Decimal("0.00")
	from_totals: dict[int, Decimal] = {}

	for from_cid, amount in transfers:
		if amount <= 0:
			raise InvalidTransferPlanError("Transfer amounts must be positive.")
		if from_cid is None:
			unallocated_requested += amount
			continue
		if from_cid == target_categoryid:
			raise InvalidTransferPlanError("Cannot transfer from a category into itself.")
		donor = states_by_cat.get(from_cid)
		if donor is None:
			raise InvalidTransferPlanError(
				f"Donor category {from_cid} does not have an active budget."
			)
		if donor.flexibility == "protected":
			raise InvalidTransferPlanError(
				f"Category '{donor.name}' is marked protected and cannot donate funds."
			)
		from_totals[from_cid] = from_totals.get(from_cid, Decimal("0.00")) + amount

	if unallocated_requested > available_unallocated:
		raise InvalidTransferPlanError(
			"Transfer from unallocated budget exceeds available unallocated funds."
		)

	for from_cid, total in from_totals.items():
		donor = states_by_cat[from_cid]
		min_allowed = max(Decimal("0.01"), donor.min_floor or Decimal("0.00"))
		if donor.effective_limit - total < min_allowed:
			raise InvalidTransferPlanError(
				f"Transfer exceeds safe remaining limit for '{donor.name}'."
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

		_, _, states = await load_budget_states(db, user_id, proposal.month)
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

		if custom_transfers is not None:
			pairs = [(item.from_categoryid, Decimal(item.amount)) for item in custom_transfers]
			_validate_transfers_against_state(
				pairs,
				int(proposal.target_categoryid),
				states_by_cat,
				available_unallocated,
			)
			proposal.transfers.clear()
			await db.flush()
			covered = Decimal("0.00")
			for from_cid, amt in pairs:
				donor = states_by_cat.get(from_cid) if from_cid is not None else None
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
) -> HealingProposalResponse:
	"""Mark a pending proposal as dismissed."""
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
		categories = await _load_category_lookup(db, user_id)
		result = _serialize_proposal(proposal, categories)
		await db.commit()
		return result
	except Exception:
		await db.rollback()
		raise
