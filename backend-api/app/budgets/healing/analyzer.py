"""Deterministic spending projection, donor capacity, and transaction analysis."""

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

from sqlalchemy import and_, func, literal, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.budgets.healing.defaults import (
	MIN_DAILY_BUFFER_BY_PLAID,
	discretionary_label_for_code,
	is_essential_detailed_code,
)
from app.budgets.healing.profiler import BehavioralMetrics, compute_burn_rate_metrics
from app.budgets.service.spend import _fetch_budgets, _month_bounds
from app.category.models import Category
from app.expenses.models import Expense
from app.plaid.models import PlaidItem, PlaidTransaction, plaid_effective_categoryid

_TWO_PLACES = Decimal("0.01")


def _q2(value: Decimal) -> Decimal:
	return value.quantize(_TWO_PLACES, rounding=ROUND_HALF_UP)


def _round_to_5(value: Decimal) -> Decimal:
	if value <= Decimal("5"):
		return Decimal("5.00")
	return (value / Decimal("5")).quantize(Decimal("1"), rounding=ROUND_HALF_UP) * Decimal("5.00")


def _subtract_months(month_start: date, count: int) -> date:
	year = month_start.year
	month = month_start.month - count
	while month <= 0:
		month += 12
		year -= 1
	return date(year, month, 1)


@dataclass(frozen=True)
class TransactionFact:
	parent_categoryid: int
	amount: Decimal
	spent_on: date
	merchant: str | None
	detailed_code: str | None
	subcategory_name: str | None


@dataclass(frozen=True)
class CategoryBudgetState:
	budgetid: int
	categoryid: int
	category_userid: int
	name: str
	icon: str | None
	plaid_code: str | None
	baseline_limit: Decimal
	effective_limit: Decimal
	adjustment: Decimal
	spent: Decimal
	flexibility: str
	min_floor: Decimal | None
	committed_upcoming: Decimal = Decimal("0.00")
	flexibility_source: str = "default"
	pending_holds: Decimal = Decimal("0.00")


@dataclass
class CategoryAnalysis:
	state: CategoryBudgetState
	completed_months: int
	historical_median: Decimal
	historical_p75: Decimal
	projected_eom_spend: Decimal
	chronic_surplus: Decimal
	safe_elastic_slack: Decimal
	remaining_raw: Decimal
	deficit: Decimal
	shock_type: str = "gradual_creep"
	trigger_merchants: list[str] = field(default_factory=list)
	essential_spend_mtd: Decimal = Decimal("0.00")
	discretionary_spend_mtd: Decimal = Decimal("0.00")
	discretionary_label: str = "purchases"
	avg_discretionary_ticket: Decimal | None = None
	committed_upcoming: Decimal = Decimal("0.00")
	pending_holds: Decimal = Decimal("0.00")
	burn_rate_index: Decimal = Decimal("0.00")
	projected_overage: Decimal = Decimal("0.00")
	elasticity_score: Decimal = Decimal("0.500")
	avg_eom_surplus: Decimal = Decimal("0.00")
	surplus_frequency: Decimal = Decimal("0.000")
	tight_month_cut_tendency: Decimal = Decimal("0.000")
	trigger_kind: str = "actual_overage"


@dataclass(frozen=True)
class BaselineRecommendation:
	categoryid: int
	category_name: str
	direction: str
	current_baseline: Decimal
	historical_median_spend: Decimal
	suggested_baseline: Decimal
	completed_months_analyzed: int
	message: str


def compute_historical_stats(
	monthly_totals: Iterable[Decimal],
) -> tuple[int, Decimal, Decimal]:
	"""Return (completed_months, median, p75) for historical monthly totals."""
	values = sorted(Decimal(v) for v in monthly_totals if v is not None)
	n = len(values)
	if n == 0:
		return 0, Decimal("0.00"), Decimal("0.00")

	mid = n // 2
	if n % 2 == 1:
		median = values[mid]
	else:
		median = (values[mid - 1] + values[mid]) / Decimal("2")

	if n == 1:
		p75 = values[0]
	else:
		pos = Decimal("0.75") * Decimal(n - 1)
		low = int(pos)
		high = min(low + 1, n - 1)
		frac = pos - Decimal(low)
		p75 = values[low] + frac * (values[high] - values[low])

	return n, _q2(median), _q2(p75)


def project_eom_spend(
	spent_mtd: Decimal,
	today: date,
	month_start: date,
	month_end: date,
	historical_median: Decimal,
	historical_p75: Decimal,
	completed_months: int,
) -> tuple[Decimal, int]:
	"""Return (projected_eom_spend, days_remaining) with early-month damping."""
	days_in_month = max(1, (month_end - month_start).days)
	if today >= month_end:
		return _q2(spent_mtd), 0
	if today < month_start:
		proj = historical_median if completed_months >= 2 else Decimal("0.00")
		return _q2(proj), days_in_month

	days_elapsed = max(1, (today - month_start).days + 1)
	days_remaining = max(0, (month_end - today).days)
	linear_pace = (spent_mtd / Decimal(days_elapsed)) * Decimal(days_in_month)

	# Before day 5, damp noisy linear extrapolation toward historical upper quartile.
	if days_elapsed < 5 and completed_months >= 2:
		weight = Decimal(days_elapsed) / Decimal("5")
		anchor = max(spent_mtd, historical_p75)
		projected = weight * linear_pace + (Decimal("1") - weight) * anchor
	else:
		projected = linear_pace

	return _q2(max(spent_mtd, projected)), days_remaining


def classify_shock(
	txns: list[TransactionFact], effective_limit: Decimal
) -> tuple[str, list[str]]:
	"""Classify an overage as 'lump_sum' or 'gradual_creep' and list top merchants."""
	if not txns:
		return "gradual_creep", []

	amounts = sorted(t.amount for t in txns if t.amount > 0)
	max_amt = amounts[-1] if amounts else Decimal("0")
	median_amt = amounts[len(amounts) // 2] if amounts else Decimal("0")

	is_lump_sum = False
	if effective_limit > 0 and max_amt >= effective_limit * Decimal("0.35"):
		is_lump_sum = True
	elif len(amounts) >= 3 and median_amt > 0 and max_amt >= median_amt * Decimal("3"):
		is_lump_sum = True

	by_merchant: dict[str, Decimal] = {}
	for t in txns:
		label = (t.merchant or "").strip()
		if not label:
			continue
		by_merchant[label] = by_merchant.get(label, Decimal("0")) + t.amount

	top_merchants = [
		name
		for name, _ in sorted(by_merchant.items(), key=lambda kv: kv[1], reverse=True)[:2]
	]
	return ("lump_sum" if is_lump_sum else "gradual_creep"), top_merchants


def analyze_discretionary_breakdown(
	txns: list[TransactionFact], category_name: str
) -> tuple[Decimal, Decimal, str, Decimal | None]:
	"""Split a category's transactions into essential vs. discretionary spend."""
	essential = Decimal("0.00")
	discretionary_txns: list[TransactionFact] = []
	code_totals: dict[str, Decimal] = {}

	for t in txns:
		if t.amount <= 0:
			continue
		sub_lower = (t.subcategory_name or "").lower()
		is_essential = is_essential_detailed_code(t.detailed_code) or any(
			tok in sub_lower for tok in ("grocer", "pharmacy", "gas", "transit")
		)
		if is_essential:
			essential += t.amount
		else:
			discretionary_txns.append(t)
			if t.detailed_code:
				code_totals[t.detailed_code] = (
					code_totals.get(t.detailed_code, Decimal("0")) + t.amount
				)

	discretionary_total = sum((t.amount for t in discretionary_txns), Decimal("0.00"))
	top_code = (
		max(code_totals.items(), key=lambda kv: kv[1])[0] if code_totals else None
	)
	label = discretionary_label_for_code(top_code, category_name)

	avg_ticket: Decimal | None = None
	if discretionary_txns:
		avg_ticket = _q2(discretionary_total / Decimal(len(discretionary_txns)))
	elif txns:
		pos_txns = [t for t in txns if t.amount > 0]
		if pos_txns:
			total = sum((t.amount for t in pos_txns), Decimal("0"))
			avg_ticket = _q2(total / Decimal(len(pos_txns)))

	return _q2(essential), _q2(discretionary_total), label, avg_ticket


def analyze_category_state(
	state: CategoryBudgetState,
	historical_totals: list[Decimal],
	txns: list[TransactionFact],
	today: date,
	month_start: date,
	month_end: date,
	behavioral_profile: BehavioralMetrics | None = None,
) -> CategoryAnalysis:
	"""Run deterministic capacity, pace, shock, and behavioral breakdown analysis."""
	completed_months, median, p75 = compute_historical_stats(historical_totals)
	projected_eom, days_remaining = project_eom_spend(
		spent_mtd=state.spent,
		today=today,
		month_start=month_start,
		month_end=month_end,
		historical_median=median,
		historical_p75=p75,
		completed_months=completed_months,
	)

	remaining_raw = _q2(max(Decimal("0.00"), state.effective_limit - state.spent))
	deficit = _q2(max(Decimal("0.00"), state.spent - state.effective_limit))
	burn_rate, projected_overage = compute_burn_rate_metrics(
		spent=state.spent,
		effective_limit=state.effective_limit,
		projected_eom=projected_eom,
		today=today,
		month_start=month_start,
		month_end=month_end,
	)

	min_daily = MIN_DAILY_BUFFER_BY_PLAID.get(state.plaid_code or "", Decimal("0.00"))
	committed = _q2(max(Decimal("0.00"), state.committed_upcoming))
	daily_floor = state.spent + committed + min_daily * Decimal(max(0, days_remaining))
	protected_floor = max(state.min_floor or Decimal("0.00"), daily_floor)
	headroom = _q2(max(Decimal("0.00"), state.effective_limit - protected_floor))

	if state.flexibility == "protected" or deficit > 0:
		chronic_surplus = Decimal("0.00")
		safe_elastic_slack = Decimal("0.00")
	else:
		# Cold-start safeguard: require >= 2 completed months before claiming chronic surplus.
		if completed_months >= 2:
			raw_surplus = max(
				Decimal("0.00"),
				state.effective_limit - max(projected_eom, p75, state.spent + committed),
			)
			chronic_surplus = _q2(min(headroom, raw_surplus))
		else:
			chronic_surplus = Decimal("0.00")

		if state.flexibility == "elastic":
			safe_elastic_slack = _q2(max(Decimal("0.00"), headroom - chronic_surplus))
		else:
			safe_elastic_slack = Decimal("0.00")

	shock_type, trigger_merchants = classify_shock(txns, state.effective_limit)
	essential_mtd, discretionary_mtd, disc_label, avg_ticket = (
		analyze_discretionary_breakdown(txns, state.name)
	)

	trigger_kind = (
		"actual_overage"
		if deficit > 0
		else ("projected_overage" if projected_overage > 0 else "actual_overage")
	)

	return CategoryAnalysis(
		state=state,
		completed_months=completed_months,
		historical_median=median,
		historical_p75=p75,
		projected_eom_spend=projected_eom,
		chronic_surplus=chronic_surplus,
		safe_elastic_slack=safe_elastic_slack,
		remaining_raw=remaining_raw,
		deficit=deficit,
		shock_type=shock_type,
		trigger_merchants=trigger_merchants,
		essential_spend_mtd=essential_mtd,
		discretionary_spend_mtd=discretionary_mtd,
		discretionary_label=disc_label,
		avg_discretionary_ticket=avg_ticket,
		committed_upcoming=committed,
		pending_holds=state.pending_holds,
		burn_rate_index=burn_rate,
		projected_overage=projected_overage,
		elasticity_score=(
			behavioral_profile.elasticity_score if behavioral_profile else Decimal("0.500")
		),
		avg_eom_surplus=(
			behavioral_profile.avg_eom_surplus if behavioral_profile else Decimal("0.00")
		),
		surplus_frequency=(
			behavioral_profile.surplus_frequency if behavioral_profile else Decimal("0.000")
		),
		tight_month_cut_tendency=(
			behavioral_profile.tight_month_cut_tendency
			if behavioral_profile
			else Decimal("0.000")
		),
		trigger_kind=trigger_kind,
	)


def detect_baseline_drift(
	analyses: list[CategoryAnalysis],
) -> list[BaselineRecommendation]:
	"""Identify categories whose 3+ month median differs >=20% from their baseline."""
	recs: list[BaselineRecommendation] = []
	for item in analyses:
		if item.completed_months < 3:
			continue
		baseline = item.state.baseline_limit
		median = item.historical_median
		if baseline <= 0:
			continue

		diff = baseline - median
		if median <= baseline * Decimal("0.80") and diff >= Decimal("20.00"):
			suggested = _round_to_5(max(median * Decimal("1.10"), item.historical_p75))
			if suggested < baseline:
				recs.append(
					BaselineRecommendation(
						categoryid=item.state.categoryid,
						category_name=item.state.name,
						direction="under_budget",
						current_baseline=baseline,
						historical_median_spend=median,
						suggested_baseline=suggested,
						completed_months_analyzed=item.completed_months,
						message=(
							f"You've averaged ${median:,.0f}/mo on {item.state.name} over the past "
							f"{item.completed_months} months (baseline ${baseline:,.0f}). "
							f"Lowering it to ${suggested:,.0f}/mo frees ${baseline - suggested:,.0f}/mo."
						),
					)
				)
		elif median >= baseline * Decimal("1.20") and (-diff) >= Decimal("20.00"):
			suggested = _round_to_5(median)
			if suggested > baseline:
				recs.append(
					BaselineRecommendation(
						categoryid=item.state.categoryid,
						category_name=item.state.name,
						direction="over_budget",
						current_baseline=baseline,
						historical_median_spend=median,
						suggested_baseline=suggested,
						completed_months_analyzed=item.completed_months,
						message=(
							f"{item.state.name} has averaged ${median:,.0f}/mo over the past "
							f"{item.completed_months} months (baseline ${baseline:,.0f}). "
							f"Consider raising its baseline to ${suggested:,.0f}/mo."
						),
					)
				)
	return recs


async def fetch_historical_monthly_totals(
	db: AsyncSession,
	user_id: int,
	month_start: date,
	lookback_months: int = 6,
) -> tuple[dict[int, list[Decimal]], int]:
	"""Return (categoryid -> list[monthly_spend], user_completed_months) for prior months."""
	hist_start = _subtract_months(month_start, lookback_months)
	child = aliased(Category)
	parent = aliased(Category)

	manual = (
		select(
			func.coalesce(Category.parent_categoryid, Category.categoryid).label("parent_id"),
			func.date_trunc("month", Expense.spent_on).label("m"),
			Expense.amount.label("amount"),
		)
		.select_from(Expense)
		.join(
			Category,
			and_(
				Category.categoryid == Expense.categoryid,
				Category.userid == Expense.category_userid,
			),
		)
		.where(
			Expense.userid == user_id,
			Expense.spent_on >= hist_start,
			Expense.spent_on < month_start,
			func.coalesce(Category.plaid_code, "").notin_(
				("INCOME", "TRANSFER_IN", "TRANSFER_OUT")
			),
		)
	)

	eff_cid = plaid_effective_categoryid()
	plaid = (
		select(
			func.coalesce(parent.parent_categoryid, parent.categoryid).label("parent_id"),
			func.date_trunc("month", PlaidTransaction.transaction_date).label("m"),
			PlaidTransaction.amount.label("amount"),
		)
		.select_from(PlaidTransaction)
		.join(PlaidItem, PlaidTransaction.plaid_item_id == PlaidItem.id)
		.join(
			parent,
			and_(
				parent.categoryid == eff_cid,
				parent.userid == func.coalesce(PlaidTransaction.category_userid, 0),
			),
		)
		.where(
			PlaidItem.user_id == user_id,
			PlaidTransaction.pending.is_(False),
			PlaidTransaction.hidden.is_(False),
			PlaidTransaction.is_transfer.is_(False),
			PlaidTransaction.amount != 0,
			func.coalesce(PlaidTransaction.plaid_category_primary, "").notin_(
				("INCOME", "TRANSFER_IN", "TRANSFER_OUT")
			),
			func.coalesce(parent.plaid_code, "").notin_(
				("INCOME", "TRANSFER_IN", "TRANSFER_OUT")
			),
			PlaidTransaction.transaction_date >= hist_start,
			PlaidTransaction.transaction_date < month_start,
		)
	)

	combined = union_all(manual, plaid).subquery("hist_spend")
	stmt = (
		select(
			combined.c.parent_id,
			combined.c.m,
			func.greatest(Decimal(0), func.sum(combined.c.amount)).label("total"),
		)
		.group_by(combined.c.parent_id, combined.c.m)
	)
	result = await db.execute(stmt)

	by_cat: dict[int, list[Decimal]] = {}
	distinct_months: set[object] = set()
	for row in result.mappings().all():
		pid = int(row["parent_id"])
		by_cat.setdefault(pid, []).append(Decimal(row["total"]))
		distinct_months.add(row["m"])
	return by_cat, len(distinct_months)


async def fetch_month_transactions(
	db: AsyncSession,
	user_id: int,
	start: date,
	end: date,
) -> dict[int, list[TransactionFact]]:
	"""Fetch current-month transactions grouped by top-level parent category ID."""
	manual = (
		select(
			func.coalesce(Category.parent_categoryid, Category.categoryid).label("parent_id"),
			Expense.amount.label("amount"),
			Expense.spent_on.label("spent_on"),
			Expense.merchant.label("merchant"),
			literal(None).label("detailed_code"),
			Category.name.label("cat_name"),
			Category.parent_categoryid.label("raw_parent_id"),
		)
		.select_from(Expense)
		.join(
			Category,
			and_(
				Category.categoryid == Expense.categoryid,
				Category.userid == Expense.category_userid,
			),
		)
		.where(
			Expense.userid == user_id,
			Expense.amount > 0,
			Expense.spent_on >= start,
			Expense.spent_on < end,
		)
	)

	eff_cid = plaid_effective_categoryid()
	plaid_cat = aliased(Category)
	plaid = (
		select(
			func.coalesce(plaid_cat.parent_categoryid, plaid_cat.categoryid).label("parent_id"),
			PlaidTransaction.amount.label("amount"),
			PlaidTransaction.transaction_date.label("spent_on"),
			func.coalesce(
				PlaidTransaction.user_merchant,
				PlaidTransaction.merchant_name,
				PlaidTransaction.name,
			).label("merchant"),
			PlaidTransaction.plaid_category_detailed.label("detailed_code"),
			plaid_cat.name.label("cat_name"),
			plaid_cat.parent_categoryid.label("raw_parent_id"),
		)
		.select_from(PlaidTransaction)
		.join(PlaidItem, PlaidTransaction.plaid_item_id == PlaidItem.id)
		.join(
			plaid_cat,
			and_(
				plaid_cat.categoryid == eff_cid,
				plaid_cat.userid == func.coalesce(PlaidTransaction.category_userid, 0),
			),
		)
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

	stmt = union_all(manual, plaid)
	result = await db.execute(stmt)
	by_parent: dict[int, list[TransactionFact]] = {}
	for row in result.mappings().all():
		pid = int(row["parent_id"])
		sub_name = row["cat_name"] if row["raw_parent_id"] is not None else None
		by_parent.setdefault(pid, []).append(
			TransactionFact(
				parent_categoryid=pid,
				amount=Decimal(row["amount"]),
				spent_on=row["spent_on"],
				merchant=row["merchant"],
				detailed_code=row["detailed_code"],
				subcategory_name=sub_name,
			)
		)
	return by_parent


async def fetch_pending_holds_by_category(
	db: AsyncSession,
	user_id: int,
	start: date,
	end: date,
) -> dict[int, Decimal]:
	"""Return pending non-transfer debit holds per parent category for LLM context only."""
	if not isinstance(db, AsyncSession):
		return {}

	eff_cid = plaid_effective_categoryid()
	plaid_cat = aliased(Category)
	stmt = (
		select(
			func.coalesce(plaid_cat.parent_categoryid, plaid_cat.categoryid).label("parent_id"),
			func.sum(PlaidTransaction.amount).label("total"),
		)
		.select_from(PlaidTransaction)
		.join(PlaidItem, PlaidTransaction.plaid_item_id == PlaidItem.id)
		.join(
			plaid_cat,
			and_(
				plaid_cat.categoryid == eff_cid,
				plaid_cat.userid == func.coalesce(PlaidTransaction.category_userid, 0),
			),
		)
		.where(
			PlaidItem.user_id == user_id,
			PlaidTransaction.pending.is_(True),
			PlaidTransaction.hidden.is_(False),
			PlaidTransaction.is_transfer.is_(False),
			PlaidTransaction.amount > 0,
			func.coalesce(PlaidTransaction.plaid_category_primary, "").notin_(
				("INCOME", "TRANSFER_IN", "TRANSFER_OUT")
			),
			PlaidTransaction.transaction_date >= start,
			PlaidTransaction.transaction_date < end,
		)
		.group_by(func.coalesce(plaid_cat.parent_categoryid, plaid_cat.categoryid))
	)
	rows = (await db.execute(stmt)).mappings().all()
	return {int(r["parent_id"]): _q2(Decimal(r["total"])) for r in rows}


async def load_budget_states(
	db: AsyncSession,
	user_id: int,
	month: date | None = None,
	committed_by_cat: dict[int, Decimal] | None = None,
	pending_by_cat: dict[int, Decimal] | None = None,
) -> tuple[date, date, list[CategoryBudgetState]]:
	"""Load active budgeted top-level categories for `month`."""
	start, end = _month_bounds(month)
	rows = await _fetch_budgets(db, user_id, start, end)
	committed_map = committed_by_cat or {}
	pending_map = pending_by_cat or {}
	states: list[CategoryBudgetState] = []
	for row in rows:
		if row["budgetid"] is None:
			continue
		cid = int(row["categoryid"])
		states.append(
			CategoryBudgetState(
				budgetid=int(row["budgetid"]),
				categoryid=cid,
				category_userid=int(row["category_userid"]),
				name=str(row["name"]),
				icon=row["icon"],
				plaid_code=row["plaid_code"],
				baseline_limit=Decimal(row["baseline_limit"]),
				effective_limit=Decimal(row["amount"]),
				adjustment=Decimal(row["adjustment"]),
				spent=Decimal(row["spent"]),
				flexibility=str(row["flexibility"]),
				min_floor=Decimal(row["min_floor"]) if row["min_floor"] is not None else None,
				committed_upcoming=committed_map.get(cid, Decimal("0.00")),
				flexibility_source=str(row.get("flexibility_source", "default")),
				pending_holds=pending_map.get(cid, Decimal("0.00")),
			)
		)
	return start, end, states
