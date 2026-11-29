"""Deterministic waterfall solver and coaching message builder for budget healing."""

from dataclasses import dataclass, field
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from app.budgets.healing.analyzer import CategoryAnalysis

_TWO_PLACES = Decimal("0.01")


def _q2(value: Decimal) -> Decimal:
	return value.quantize(_TWO_PLACES, rounding=ROUND_HALF_UP)


def _money(value: Decimal) -> str:
	return f"${value:,.2f}"


@dataclass(frozen=True)
class PlannedTransfer:
	from_categoryid: int | None
	from_category_userid: int | None
	from_category_name: str | None
	to_categoryid: int
	to_category_userid: int
	amount: Decimal
	strategy: str


@dataclass(frozen=True)
class PlannedActionableCut:
	categoryid: int
	category_name: str
	cut_amount: Decimal
	old_daily_allowance: Decimal
	new_daily_allowance: Decimal
	discretionary_label: str
	avg_discretionary_ticket: Decimal | None
	suggested_skips: int | None
	essential_spend: Decimal


@dataclass
class PlannedHeal:
	target_categoryid: int
	target_category_userid: int
	deficit_snapshot: Decimal
	covered_amount: Decimal
	shortfall_amount: Decimal
	shock_type: str
	coaching_text: str
	transfers: list[PlannedTransfer] = field(default_factory=list)
	actionable_cuts: list[PlannedActionableCut] = field(default_factory=list)
	metadata: dict[str, Any] = field(default_factory=dict)
	trigger_kind: str = "actual_overage"
	execution_mode: str = "propose_trade_off"
	decision_source: str = "deterministic_fallback"
	llm_confidence: Decimal | None = None

	@property
	def unallocated_used(self) -> Decimal:
		return sum(
			(t.amount for t in self.transfers if t.strategy == "unallocated"),
			Decimal("0.00"),
		)


def compute_actionable_cuts(
	transfers: list[PlannedTransfer],
	donor_by_id: dict[int, CategoryAnalysis],
	days_remaining: int,
) -> list[PlannedActionableCut]:
	"""Build daily allowance & skip hints for discretionary cuts."""
	effective_days = max(1, days_remaining)
	actionable_cuts: list[PlannedActionableCut] = []
	for tr in transfers:
		if tr.strategy != "discretionary_cut" or tr.from_categoryid is None:
			continue
		donor = donor_by_id.get(tr.from_categoryid)
		if donor is None:
			continue
		old_daily = _q2(donor.remaining_raw / Decimal(effective_days))
		new_rem = max(Decimal("0.00"), donor.remaining_raw - tr.amount)
		new_daily = _q2(new_rem / Decimal(effective_days))
		skips: int | None = None
		if donor.avg_discretionary_ticket and donor.avg_discretionary_ticket > 0:
			skips = max(
				1,
				int(
					(tr.amount / donor.avg_discretionary_ticket).to_integral_value(
						rounding=ROUND_HALF_UP
					)
				),
			)

		actionable_cuts.append(
			PlannedActionableCut(
				categoryid=donor.state.categoryid,
				category_name=donor.state.name,
				cut_amount=tr.amount,
				old_daily_allowance=old_daily,
				new_daily_allowance=new_daily,
				discretionary_label=donor.discretionary_label,
				avg_discretionary_ticket=donor.avg_discretionary_ticket,
				suggested_skips=skips,
				essential_spend=donor.essential_spend_mtd,
			)
		)
	return actionable_cuts


def build_healing_plan(
	target: CategoryAnalysis,
	donors: list[CategoryAnalysis],
	available_unallocated: Decimal,
	available_chronic: dict[int, Decimal],
	available_elastic: dict[int, Decimal],
	days_remaining: int,
	*,
	target_amount_override: Decimal | None = None,
	trigger_kind: str = "actual_overage",
	donor_prefer_ids: set[int] | None = None,
	donor_avoid_ids: set[int] | None = None,
) -> PlannedHeal:
	"""Solve a category deficit using the 4-tier donor waterfall and update mutable pools."""
	snapshot_need = _q2(
		target_amount_override if target_amount_override is not None else target.deficit
	)
	needed = snapshot_need
	transfers: list[PlannedTransfer] = []
	donor_by_id = {d.state.categoryid: d for d in donors}
	prefer_ids = donor_prefer_ids or set()
	avoid_ids = donor_avoid_ids or set()

	def _pref_rank(cid: int) -> int:
		if cid in prefer_ids:
			return 2
		if cid in avoid_ids:
			return 0
		return 1

	# Tier 1: Tap unallocated monthly budget first.
	if needed > 0 and available_unallocated > 0:
		take = _q2(min(needed, available_unallocated))
		if take > 0:
			available_unallocated = _q2(available_unallocated - take)
			needed = _q2(needed - take)
			transfers.append(
				PlannedTransfer(
					from_categoryid=None,
					from_category_userid=None,
					from_category_name="Unallocated Budget",
					to_categoryid=target.state.categoryid,
					to_category_userid=target.state.category_userid,
					amount=take,
					strategy="unallocated",
				)
			)

	# Tier 2: Sweep verified chronic under-spenders (respecting preference weights).
	if needed > 0:
		chronic_candidates = [
			d
			for d in donors
			if d.state.categoryid != target.state.categoryid
			and available_chronic.get(d.state.categoryid, Decimal("0")) > 0
		]
		chronic_candidates.sort(
			key=lambda d: (
				_pref_rank(d.state.categoryid),
				available_chronic[d.state.categoryid],
			),
			reverse=True,
		)
		for donor in chronic_candidates:
			if needed <= 0:
				break
			pool = available_chronic[donor.state.categoryid]
			take = _q2(min(needed, pool))
			if take <= 0:
				continue
			available_chronic[donor.state.categoryid] = _q2(pool - take)
			needed = _q2(needed - take)
			transfers.append(
				PlannedTransfer(
					from_categoryid=donor.state.categoryid,
					from_category_userid=donor.state.category_userid,
					from_category_name=donor.state.name,
					to_categoryid=target.state.categoryid,
					to_category_userid=target.state.category_userid,
					amount=take,
					strategy="chronic_surplus",
				)
			)

	# Tier 3: Trim elastic categories, splitting smoothly when >= 2 donors have slack.
	if needed > 0:
		elastic_candidates = [
			d
			for d in donors
			if d.state.categoryid != target.state.categoryid
			and available_elastic.get(d.state.categoryid, Decimal("0")) > 0
		]
		elastic_candidates.sort(
			key=lambda d: (
				_pref_rank(d.state.categoryid),
				available_elastic[d.state.categoryid] / max(Decimal("1"), d.remaining_raw),
				available_elastic[d.state.categoryid],
			),
			reverse=True,
		)

		elastic_takes: dict[int, Decimal] = {}
		# First pass caps each donor at 50% of its safe elastic slack when multiple exist,
		# preventing a single category from taking the entire hit when alternatives exist.
		if len(elastic_candidates) >= 2:
			for donor in elastic_candidates[:2]:
				if needed <= 0:
					break
				pool = available_elastic[donor.state.categoryid]
				soft_cap = _q2(pool * Decimal("0.50"))
				take = _q2(min(needed, soft_cap))
				if take > 0:
					available_elastic[donor.state.categoryid] = _q2(pool - take)
					needed = _q2(needed - take)
					elastic_takes[donor.state.categoryid] = (
						elastic_takes.get(donor.state.categoryid, Decimal("0")) + take
					)

		# Second pass absorbs any remainder up to full safe elastic slack.
		for donor in elastic_candidates:
			if needed <= 0:
				break
			pool = available_elastic[donor.state.categoryid]
			take = _q2(min(needed, pool))
			if take > 0:
				available_elastic[donor.state.categoryid] = _q2(pool - take)
				needed = _q2(needed - take)
				elastic_takes[donor.state.categoryid] = (
					elastic_takes.get(donor.state.categoryid, Decimal("0")) + take
				)

		for cid, amt in elastic_takes.items():
			donor = donor_by_id[cid]
			transfers.append(
				PlannedTransfer(
					from_categoryid=donor.state.categoryid,
					from_category_userid=donor.state.category_userid,
					from_category_name=donor.state.name,
					to_categoryid=target.state.categoryid,
					to_category_userid=target.state.category_userid,
					amount=amt,
					strategy="discretionary_cut",
				)
			)

	covered = _q2(sum((t.amount for t in transfers), Decimal("0.00")))
	shortfall = _q2(max(Decimal("0.00"), snapshot_need - covered))

	actionable_cuts = compute_actionable_cuts(transfers, donor_by_id, days_remaining)

	coaching_text = _compose_coaching_text(
		target=target,
		target_amount=snapshot_need,
		trigger_kind=trigger_kind,
		transfers=transfers,
		actionable_cuts=actionable_cuts,
		shortfall=shortfall,
		days_remaining=days_remaining,
	)

	metadata: dict[str, Any] = {
		"trigger_merchants": target.trigger_merchants,
		"actionable_cuts": [
			{
				"categoryid": c.categoryid,
				"category_name": c.category_name,
				"cut_amount": float(c.cut_amount),
				"old_daily_allowance": float(c.old_daily_allowance),
				"new_daily_allowance": float(c.new_daily_allowance),
				"discretionary_label": c.discretionary_label,
				"avg_discretionary_ticket": (
					float(c.avg_discretionary_ticket)
					if c.avg_discretionary_ticket is not None
					else None
				),
				"suggested_skips": c.suggested_skips,
				"essential_spend": float(c.essential_spend),
			}
			for c in actionable_cuts
		],
	}

	return PlannedHeal(
		target_categoryid=target.state.categoryid,
		target_category_userid=target.state.category_userid,
		deficit_snapshot=snapshot_need,
		covered_amount=covered,
		shortfall_amount=shortfall,
		shock_type=target.shock_type,
		coaching_text=coaching_text,
		transfers=transfers,
		actionable_cuts=actionable_cuts,
		metadata=metadata,
		trigger_kind=trigger_kind,
		execution_mode="propose_trade_off",
		decision_source="deterministic_fallback",
	)


def _compose_coaching_text(
	target: CategoryAnalysis,
	transfers: list[PlannedTransfer],
	actionable_cuts: list[PlannedActionableCut],
	shortfall: Decimal,
	days_remaining: int,
	*,
	target_amount: Decimal | None = None,
	trigger_kind: str = "actual_overage",
) -> str:
	amt = target_amount if target_amount is not None else target.deficit
	merchant_prefix = ""
	if target.trigger_merchants:
		joined = " & ".join(target.trigger_merchants)
		if target.shock_type == "lump_sum":
			merchant_prefix = f"Recent spending ({joined}) pushed "
		else:
			merchant_prefix = f"Steady spending ({joined}) pushed "

	if trigger_kind == "projected_overage":
		opener = (
			f"At your current pace ({target.burn_rate_index}x), {target.state.name} "
			f"is projected to finish {_money(amt)} over budget."
		)
	else:
		opener = f"{merchant_prefix}{target.state.name} {_money(amt)} over budget."
	if not transfers:
		return (
			f"{opener} Other categories don't have safe room to absorb this without "
			"cutting into essentials or your floors."
		)

	parts: list[str] = []
	cuts_by_cat = {c.categoryid: c for c in actionable_cuts}
	days_label = f"{days_remaining} day{'s' if days_remaining != 1 else ''}"

	for tr in transfers:
		if tr.strategy == "unallocated":
			parts.append(f"move {_money(tr.amount)} from your unallocated monthly budget")
		elif tr.strategy == "chronic_surplus":
			parts.append(
				f"use {_money(tr.amount)} from your consistent {tr.from_category_name} surplus"
			)
		elif tr.strategy == "discretionary_cut" and tr.from_categoryid in cuts_by_cat:
			cut = cuts_by_cat[tr.from_categoryid]
			if cut.suggested_skips and days_remaining > 0:
				groceries_note = (
					" while keeping essentials like groceries intact"
					if cut.essential_spend > 0 and "food" in cut.category_name.lower()
					else ""
				)
				parts.append(
					f"trim {_money(cut.cut_amount)} from {cut.category_name} "
					f"(about {cut.suggested_skips} fewer {cut.discretionary_label} over "
					f"the next {days_label}, {_money(cut.new_daily_allowance)}/day left"
					f"{groceries_note})"
				)
			else:
				parts.append(
					f"trim {_money(cut.cut_amount)} from {cut.category_name} "
					f"({_money(cut.new_daily_allowance)}/day remaining)"
				)

	plan_sentence = "To stay within your monthly plan, " + " and ".join(parts) + "."
	if shortfall > 0:
		plan_sentence += (
			f" {_money(shortfall)} remains uncovered to avoid dipping into protected budgets."
		)
	return f"{opener} {plan_sentence}"
