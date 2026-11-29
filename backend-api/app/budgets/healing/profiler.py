"""Layer 2 behavioral profiler: recurring bill locks, elasticity, and pacing metrics."""

from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
import re
from statistics import median as py_median, stdev as py_stdev
from typing import Any, Mapping

from sqlalchemy import and_, func, literal, or_, select, union_all
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.budgets.models import CategoryBehavioralProfile, RecurringCommitment
from app.category.models import Category
from app.expenses.models import Expense
from app.plaid.models import PlaidItem, PlaidTransaction, plaid_effective_categoryid

_TWO_PLACES = Decimal("0.01")
_THREE_PLACES = Decimal("0.001")
_NON_SPEND_CODES = ("INCOME", "TRANSFER_IN", "TRANSFER_OUT")


def _q2(value: Decimal) -> Decimal:
	return value.quantize(_TWO_PLACES, rounding=ROUND_HALF_UP)


def _q3(value: Decimal) -> Decimal:
	return value.quantize(_THREE_PLACES, rounding=ROUND_HALF_UP)


def _subtract_months(month_start: date, count: int) -> date:
	year = month_start.year
	month = month_start.month - count
	while month <= 0:
		month += 12
		year -= 1
	return date(year, month, 1)


def _add_months_clamped(d: date, months: int, target_day: int | None = None) -> date:
	import calendar

	total_month = (d.year * 12 + (d.month - 1)) + months
	year = total_month // 12
	month = (total_month % 12) + 1
	max_day = calendar.monthrange(year, month)[1]
	day = min(target_day or d.day, max_day)
	return date(year, month, day)


def normalize_merchant_key(merchant: str | None) -> str:
	"""Normalize a merchant string so store numbers/hashes collapse to one key."""
	if not merchant:
		return ""
	cleaned = merchant.lower().strip()
	cleaned = re.sub(r"#\s*\d+", " ", cleaned)
	cleaned = re.sub(r"\b\d{3,}\b", " ", cleaned)
	cleaned = re.sub(r"[^a-z0-9\s]", " ", cleaned)
	cleaned = re.sub(r"\s+", " ", cleaned).strip()
	return cleaned[:255]


@dataclass(frozen=True)
class HistoricalTx:
	parent_categoryid: int
	category_userid: int
	amount: Decimal
	spent_on: date
	merchant: str | None


@dataclass(frozen=True)
class DetectedCommitment:
	categoryid: int
	category_userid: int
	merchant_key: str
	display_name: str
	expected_amount: Decimal
	cadence: str
	expected_day_of_month: int | None
	last_charged_on: date
	next_expected_on: date
	confidence: Decimal
	already_charged_this_month: bool


@dataclass(frozen=True)
class BehavioralMetrics:
	categoryid: int
	category_userid: int
	completed_months: int
	median_spend: Decimal
	p75_spend: Decimal
	avg_eom_surplus: Decimal
	surplus_frequency: Decimal
	elasticity_score: Decimal
	tight_month_cut_tendency: Decimal
	recommended_flexibility: str | None


def _classify_cadence(gaps: list[int]) -> tuple[str, int] | None:
	if not gaps:
		return None
	med = py_median(gaps)
	if 25 <= med <= 35:
		return "monthly", 30
	if 12 <= med <= 16 and len(gaps) >= 2:
		return "biweekly", 14
	if 5 <= med <= 9 and len(gaps) >= 3:
		return "weekly", 7
	if 82 <= med <= 98:
		return "quarterly", 90
	return None


def _advance_next_expected(
	last_charged: date, cadence: str, target_day: int | None, month_start: date
) -> date:
	nxt = last_charged
	for _ in range(24):
		if cadence == "monthly":
			nxt = _add_months_clamped(nxt, 1, target_day)
		elif cadence == "quarterly":
			nxt = _add_months_clamped(nxt, 3, target_day)
		elif cadence == "biweekly":
			nxt = nxt + timedelta(days=14)
		else:
			nxt = nxt + timedelta(days=7)
		if nxt >= month_start:
			return nxt
	return nxt


def detect_recurring_commitments(
	txns: list[HistoricalTx],
	today: date,
	month_start: date,
	month_end: date,
) -> tuple[list[DetectedCommitment], dict[int, Decimal]]:
	"""Identify recurring fixed-amount merchants and unpaid committed amounts for this month."""
	grouped: dict[tuple[int, int, str], list[HistoricalTx]] = {}
	for tx in txns:
		if tx.amount <= 0:
			continue
		mkey = normalize_merchant_key(tx.merchant)
		if not mkey:
			continue
		grouped.setdefault((tx.parent_categoryid, tx.category_userid, mkey), []).append(tx)

	commitments: list[DetectedCommitment] = []
	committed_by_cat: dict[int, Decimal] = {}

	for (cid, cuid, mkey), items in grouped.items():
		items_sorted = sorted(items, key=lambda t: t.spent_on)
		# Collapse duplicate same-day charges into one occurrence per date.
		by_day: dict[date, HistoricalTx] = {}
		for t in items_sorted:
			by_day[t.spent_on] = t
		unique_days = sorted(by_day.values(), key=lambda t: t.spent_on)
		if len(unique_days) < 2:
			continue

		gaps = [
			(unique_days[i].spent_on - unique_days[i - 1].spent_on).days
			for i in range(1, len(unique_days))
		]
		cadence_info = _classify_cadence(gaps)
		if cadence_info is None:
			continue
		cadence, expected_gap = cadence_info

		amounts = [float(t.amount) for t in unique_days]
		med_amt = Decimal(str(py_median(amounts)))
		if med_amt <= 0:
			continue
		tolerance = max(med_amt * Decimal("0.15"), Decimal("5.00"))
		in_band = [t for t in unique_days if abs(t.amount - med_amt) <= tolerance]
		if len(in_band) < 2 or len(in_band) < len(unique_days) * 0.65:
			continue

		gap_consistency = sum(1 for g in gaps if abs(g - expected_gap) <= max(5, expected_gap * 0.25))
		confidence_raw = Decimal(gap_consistency) / Decimal(max(1, len(gaps)))
		count_bonus = min(Decimal("0.20"), Decimal(len(in_band)) * Decimal("0.04"))
		confidence = _q3(min(Decimal("0.990"), max(Decimal("0.500"), confidence_raw * Decimal("0.80") + count_bonus)))

		last_tx = in_band[-1]
		day_of_month = (
			int(py_median([t.spent_on.day for t in in_band]))
			if cadence in {"monthly", "quarterly"}
			else None
		)
		next_expected = _advance_next_expected(
			last_tx.spent_on, cadence, day_of_month, month_start
		)

		already_charged = any(
			month_start <= t.spent_on <= today and t.spent_on < month_end
			for t in in_band
		)
		display_name = (last_tx.merchant or mkey.title()).strip()[:255]
		expected_amt = _q2(med_amt)

		commitments.append(
			DetectedCommitment(
				categoryid=cid,
				category_userid=cuid,
				merchant_key=mkey,
				display_name=display_name,
				expected_amount=expected_amt,
				cadence=cadence,
				expected_day_of_month=day_of_month,
				last_charged_on=last_tx.spent_on,
				next_expected_on=next_expected,
				confidence=confidence,
				already_charged_this_month=already_charged,
			)
		)

		if (
			not already_charged
			and month_start <= next_expected < month_end
			and next_expected >= today - timedelta(days=3)
		):
			committed_by_cat[cid] = _q2(
				committed_by_cat.get(cid, Decimal("0.00")) + expected_amt
			)

	return commitments, committed_by_cat


def compute_behavioral_profiles(
	hist_by_cat_month: Mapping[int, Mapping[date, Decimal]],
	baselines_by_cat: Mapping[int, tuple[int, Decimal]],
	recurring_ratio_by_cat: Mapping[int, Decimal] | None = None,
) -> dict[int, BehavioralMetrics]:
	"""Compute category elasticity, surplus history, and tight-month cut tendency."""
	# Total spend per historical month across all categories to identify tight months.
	month_totals: dict[date, Decimal] = {}
	for cat_months in hist_by_cat_month.values():
		for m, amt in cat_months.items():
			month_totals[m] = month_totals.get(m, Decimal("0.00")) + amt

	all_month_vals = sorted(float(v) for v in month_totals.values() if v > 0)
	overall_med = Decimal(str(py_median(all_month_vals))) if all_month_vals else Decimal("0.00")
	tight_months = {m for m, tot in month_totals.items() if overall_med > 0 and tot >= overall_med}

	profiles: dict[int, BehavioralMetrics] = {}
	rec_ratios = recurring_ratio_by_cat or {}

	for cid, (cuid, baseline) in baselines_by_cat.items():
		by_month = hist_by_cat_month.get(cid, {})
		values = sorted(max(Decimal("0.00"), Decimal(v)) for v in by_month.values())
		n = len(values)
		if n == 0:
			profiles[cid] = BehavioralMetrics(
				categoryid=cid,
				category_userid=cuid,
				completed_months=0,
				median_spend=Decimal("0.00"),
				p75_spend=Decimal("0.00"),
				avg_eom_surplus=Decimal("0.00"),
				surplus_frequency=Decimal("0.000"),
				elasticity_score=Decimal("0.500"),
				tight_month_cut_tendency=Decimal("0.000"),
				recommended_flexibility=None,
			)
			continue

		med = Decimal(str(py_median([float(v) for v in values])))
		if n == 1:
			p75 = values[0]
		else:
			pos = Decimal("0.75") * Decimal(n - 1)
			low = int(pos)
			high = min(low + 1, n - 1)
			frac = pos - Decimal(low)
			p75 = values[low] + frac * (values[high] - values[low])

		if baseline > 0:
			surpluses = [max(Decimal("0.00"), baseline - v) for v in values]
			avg_surplus = sum(surpluses, Decimal("0.00")) / Decimal(n)
			surplus_freq = Decimal(sum(1 for v in values if v <= baseline)) / Decimal(n)
		else:
			avg_surplus = Decimal("0.00")
			surplus_freq = Decimal("0.000")

		mean_val = sum((float(v) for v in values), 0.0) / n
		if n >= 2 and mean_val > 0:
			cv = min(1.0, py_stdev([float(v) for v in values]) / mean_val)
		else:
			cv = 0.25

		# Tight-month cut tendency: how much user cuts this category when total spend is high.
		tight_vals = [float(by_month[m]) for m in tight_months if m in by_month]
		normal_vals = [float(amt) for m, amt in by_month.items() if m not in tight_months]
		cut_tendency = Decimal("0.000")
		if tight_vals and normal_vals:
			norm_avg = sum(normal_vals) / len(normal_vals)
			tight_avg = sum(tight_vals) / len(tight_vals)
			if norm_avg > 0 and tight_avg < norm_avg:
				cut_tendency = _q3(
					min(Decimal("1.000"), Decimal(str((norm_avg - tight_avg) / norm_avg)))
				)

		rec_ratio = float(rec_ratios.get(cid, Decimal("0.0")))
		elastic_raw = (
			0.45 * cv
			+ 0.30 * float(surplus_freq)
			+ 0.25 * float(cut_tendency)
			- 0.35 * rec_ratio
		)
		elasticity = _q3(Decimal(str(min(1.0, max(0.0, elastic_raw)))))

		rec_flex: str | None = None
		if n >= 3:
			if elasticity <= Decimal("0.150") and surplus_freq <= Decimal("0.200"):
				rec_flex = "protected"
			elif elasticity >= Decimal("0.650") and surplus_freq >= Decimal("0.650"):
				rec_flex = "elastic"
			else:
				rec_flex = "semi_flexible"

		profiles[cid] = BehavioralMetrics(
			categoryid=cid,
			category_userid=cuid,
			completed_months=n,
			median_spend=_q2(med),
			p75_spend=_q2(p75),
			avg_eom_surplus=_q2(avg_surplus),
			surplus_frequency=_q3(surplus_freq),
			elasticity_score=elasticity,
			tight_month_cut_tendency=cut_tendency,
			recommended_flexibility=rec_flex,
		)

	return profiles


def compute_burn_rate_metrics(
	*,
	spent: Decimal,
	effective_limit: Decimal,
	projected_eom: Decimal,
	today: date,
	month_start: date,
	month_end: date,
) -> tuple[Decimal, Decimal]:
	"""Return (burn_rate_index, projected_overage) for current-month pacing."""
	days_in_month = max(1, (month_end - month_start).days)
	if today < month_start:
		return Decimal("0.00"), Decimal("0.00")
	days_elapsed = min(days_in_month, max(1, (today - month_start).days + 1))
	elapsed_ratio = Decimal(days_elapsed) / Decimal(days_in_month)

	if effective_limit <= 0:
		return Decimal("0.00"), _q2(max(Decimal("0.00"), projected_eom))

	spend_ratio = spent / effective_limit
	burn_rate = _q2(spend_ratio / max(elapsed_ratio, Decimal("0.05")))
	projected_overage = _q2(max(Decimal("0.00"), projected_eom - effective_limit))
	return burn_rate, projected_overage


def is_projected_overage_actionable(
	*,
	deficit: Decimal,
	spent: Decimal,
	effective_limit: Decimal,
	projected_overage: Decimal,
	today: date,
	month_start: date,
	month_end: date,
) -> bool:
	"""Gate projected-overage triggers to avoid noisy early-month false alarms."""
	if deficit > 0 or effective_limit <= 0:
		return False
	if today < month_start or today >= month_end:
		return False
	days_elapsed = (today - month_start).days + 1
	if days_elapsed < 7:
		return False
	spend_ratio = spent / effective_limit
	if spend_ratio < Decimal("0.70"):
		return False
	min_proj_over = max(Decimal("25.00"), effective_limit * Decimal("0.15"))
	return projected_overage >= min_proj_over


async def fetch_lookback_transactions(
	db: AsyncSession,
	user_id: int,
	hist_start: date,
	end_date: date,
) -> list[HistoricalTx]:
	"""Fetch 6-month + current-month transactions grouped to top-level parent category."""
	manual = (
		select(
			func.coalesce(Category.parent_categoryid, Category.categoryid).label("parent_id"),
			Category.userid.label("cat_userid"),
			Expense.amount.label("amount"),
			Expense.spent_on.label("spent_on"),
			Expense.merchant.label("merchant"),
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
			Expense.spent_on < end_date,
			func.coalesce(Category.plaid_code, "").notin_(_NON_SPEND_CODES),
		)
	)

	eff_cid = plaid_effective_categoryid()
	plaid_cat = aliased(Category)
	plaid = (
		select(
			func.coalesce(plaid_cat.parent_categoryid, plaid_cat.categoryid).label("parent_id"),
			plaid_cat.userid.label("cat_userid"),
			PlaidTransaction.amount.label("amount"),
			PlaidTransaction.transaction_date.label("spent_on"),
			func.coalesce(
				PlaidTransaction.user_merchant,
				PlaidTransaction.merchant_name,
				PlaidTransaction.name,
			).label("merchant"),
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
			PlaidTransaction.amount != 0,
			func.coalesce(PlaidTransaction.plaid_category_primary, "").notin_(_NON_SPEND_CODES),
			func.coalesce(plaid_cat.plaid_code, "").notin_(_NON_SPEND_CODES),
			PlaidTransaction.transaction_date >= hist_start,
			PlaidTransaction.transaction_date < end_date,
		)
	)

	rows = (await db.execute(union_all(manual, plaid))).mappings().all()
	return [
		HistoricalTx(
			parent_categoryid=int(r["parent_id"]),
			category_userid=int(r["cat_userid"]),
			amount=Decimal(r["amount"]),
			spent_on=r["spent_on"],
			merchant=r["merchant"],
		)
		for r in rows
	]


async def load_committed_upcoming(
	db: AsyncSession,
	user_id: int,
	month_start: date,
	month_end: date,
	today: date,
	txns_mtd: list[HistoricalTx] | None = None,
) -> dict[int, Decimal]:
	"""Sum active recurring commitments due in the remainder of the current month."""
	if not isinstance(db, AsyncSession):
		return {}

	rows = list(
		(
			await db.scalars(
				select(RecurringCommitment).where(
					RecurringCommitment.userid == user_id,
					RecurringCommitment.is_active.is_(True),
					RecurringCommitment.next_expected_on >= max(month_start, today - timedelta(days=3)),
					RecurringCommitment.next_expected_on < month_end,
				)
			)
		).all()
	)
	if not rows:
		return {}

	charged_keys: set[tuple[int, str]] = set()
	if txns_mtd:
		for tx in txns_mtd:
			if tx.amount > 0 and month_start <= tx.spent_on <= today:
				mk = normalize_merchant_key(tx.merchant)
				if mk:
					charged_keys.add((tx.parent_categoryid, mk))

	totals: dict[int, Decimal] = {}
	for row in rows:
		cid = int(row.categoryid)
		if (cid, row.merchant_key) in charged_keys:
			continue
		totals[cid] = _q2(totals.get(cid, Decimal("0.00")) + Decimal(row.expected_amount))
	return totals


async def refresh_user_profiler(
	db: AsyncSession,
	user_id: int,
	month_start: date,
	month_end: date,
	today: date,
	states: list[Any],
	lookback_months: int = 6,
) -> tuple[dict[int, Decimal], dict[int, BehavioralMetrics]]:
	"""Compute & persist Layer 2 recurring commitments and category behavioral profiles."""
	if not isinstance(db, AsyncSession):
		return {}, {}

	hist_start = _subtract_months(month_start, lookback_months)
	all_txns = await fetch_lookback_transactions(db, user_id, hist_start, month_end)
	txns_mtd = [t for t in all_txns if t.spent_on >= month_start]

	detected, _ = detect_recurring_commitments(all_txns, today, month_start, month_end)

	# Respect user_locked / disabled rows already stored in recurring_commitments.
	existing_rows = {
		(int(r.categoryid), r.merchant_key): r
		for r in (
			await db.scalars(
				select(RecurringCommitment).where(RecurringCommitment.userid == user_id)
			)
		).all()
	}

	for comm in detected:
		existing = existing_rows.get((comm.categoryid, comm.merchant_key))
		if existing is not None and existing.user_locked:
			# Preserve user lock & active toggle; only refresh last_charged_on.
			existing.last_charged_on = comm.last_charged_on
			existing.next_expected_on = comm.next_expected_on
			continue
		stmt = pg_insert(RecurringCommitment).values(
			userid=user_id,
			categoryid=comm.categoryid,
			category_userid=comm.category_userid,
			merchant_key=comm.merchant_key,
			display_name=comm.display_name,
			expected_amount=comm.expected_amount,
			cadence=comm.cadence,
			expected_day_of_month=comm.expected_day_of_month,
			last_charged_on=comm.last_charged_on,
			next_expected_on=comm.next_expected_on,
			confidence=comm.confidence,
			is_active=True,
			user_locked=False,
		)
		stmt = stmt.on_conflict_do_update(
			index_elements=[
				RecurringCommitment.userid,
				RecurringCommitment.categoryid,
				RecurringCommitment.category_userid,
				RecurringCommitment.merchant_key,
			],
			set_={
				"display_name": stmt.excluded.display_name,
				"expected_amount": stmt.excluded.expected_amount,
				"cadence": stmt.excluded.cadence,
				"expected_day_of_month": stmt.excluded.expected_day_of_month,
				"last_charged_on": stmt.excluded.last_charged_on,
				"next_expected_on": stmt.excluded.next_expected_on,
				"confidence": stmt.excluded.confidence,
				"updated_at": func.now(),
			},
		)
		await db.execute(stmt)

	committed_by_cat = await load_committed_upcoming(
		db, user_id, month_start, month_end, today, txns_mtd=txns_mtd
	)

	# Build per-category per-month totals for completed prior months.
	hist_by_cat_month: dict[int, dict[date, Decimal]] = {}
	for tx in all_txns:
		if tx.spent_on >= month_start:
			continue
		m = tx.spent_on.replace(day=1)
		cat_map = hist_by_cat_month.setdefault(tx.parent_categoryid, {})
		cat_map[m] = cat_map.get(m, Decimal("0.00")) + tx.amount

	for cat_map in hist_by_cat_month.values():
		for m, val in list(cat_map.items()):
			if val < 0:
				cat_map[m] = Decimal("0.00")

	baselines_by_cat = {
		int(s.categoryid): (int(s.category_userid), Decimal(s.baseline_limit))
		for s in states
	}
	recurring_monthly_totals: dict[int, Decimal] = {}
	for comm in detected:
		if comm.cadence == "monthly":
			recurring_monthly_totals[comm.categoryid] = (
				recurring_monthly_totals.get(comm.categoryid, Decimal("0.00"))
				+ comm.expected_amount
			)
	recurring_ratio_by_cat: dict[int, Decimal] = {}
	for cid, (_, baseline) in baselines_by_cat.items():
		if baseline > 0 and cid in recurring_monthly_totals:
			recurring_ratio_by_cat[cid] = min(
				Decimal("1.0"), recurring_monthly_totals[cid] / baseline
			)

	profiles = compute_behavioral_profiles(
		hist_by_cat_month, baselines_by_cat, recurring_ratio_by_cat=recurring_ratio_by_cat
	)

	for prof in profiles.values():
		p_stmt = pg_insert(CategoryBehavioralProfile).values(
			userid=user_id,
			categoryid=prof.categoryid,
			category_userid=prof.category_userid,
			as_of_month=month_start,
			completed_months=prof.completed_months,
			median_spend=prof.median_spend,
			p75_spend=prof.p75_spend,
			avg_eom_surplus=prof.avg_eom_surplus,
			surplus_frequency=prof.surplus_frequency,
			elasticity_score=prof.elasticity_score,
			tight_month_cut_tendency=prof.tight_month_cut_tendency,
			recommended_flexibility=prof.recommended_flexibility,
		)
		p_stmt = p_stmt.on_conflict_do_update(
			index_elements=[
				CategoryBehavioralProfile.userid,
				CategoryBehavioralProfile.categoryid,
				CategoryBehavioralProfile.category_userid,
				CategoryBehavioralProfile.as_of_month,
			],
			set_={
				"completed_months": p_stmt.excluded.completed_months,
				"median_spend": p_stmt.excluded.median_spend,
				"p75_spend": p_stmt.excluded.p75_spend,
				"avg_eom_surplus": p_stmt.excluded.avg_eom_surplus,
				"surplus_frequency": p_stmt.excluded.surplus_frequency,
				"elasticity_score": p_stmt.excluded.elasticity_score,
				"tight_month_cut_tendency": p_stmt.excluded.tight_month_cut_tendency,
				"recommended_flexibility": p_stmt.excluded.recommended_flexibility,
				"updated_at": func.now(),
			},
		)
		await db.execute(p_stmt)

	await db.flush()
	return committed_by_cat, profiles


async def enrich_budget_groups_with_pacing(
	db: AsyncSession,
	user_id: int,
	month_start: date,
	month_end: date,
	today: date,
	groups: list[dict[str, Any]],
) -> None:
	"""Attach committed_upcoming and burn_rate_index to GET /budgets groups."""
	committed_by_cat = await load_committed_upcoming(db, user_id, month_start, month_end, today)
	for g in groups:
		cid = int(g["id"])
		limit = Decimal(g["limit"])
		spent = Decimal(g["spent"])
		committed = committed_by_cat.get(cid, Decimal("0.00"))
		g["committed_upcoming"] = committed
		days_in_month = max(1, (month_end - month_start).days)
		if month_start <= today < month_end and limit > 0:
			days_elapsed = max(1, (today - month_start).days + 1)
			elapsed_ratio = Decimal(days_elapsed) / Decimal(days_in_month)
			burn_rate = _q2((spent / limit) / max(elapsed_ratio, Decimal("0.05")))
		else:
			burn_rate = Decimal("0.00")
		g["burn_rate_index"] = burn_rate
