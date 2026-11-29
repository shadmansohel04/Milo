from datetime import date
from decimal import Decimal

from app.budgets.healing.analyzer import (
	CategoryBudgetState,
	TransactionFact,
	analyze_category_state,
	analyze_discretionary_breakdown,
	classify_shock,
	compute_historical_stats,
	detect_baseline_drift,
	project_eom_spend,
)
from app.budgets.healing.defaults import default_flexibility_for_plaid_code
from app.budgets.healing.planner import build_healing_plan


def _make_state(
	*,
	categoryid: int = 1,
	name: str = "Entertainment",
	plaid_code: str | None = "ENTERTAINMENT",
	baseline: str = "100.00",
	effective: str | None = None,
	spent: str = "0.00",
	flexibility: str = "elastic",
	min_floor: str | None = None,
) -> CategoryBudgetState:
	eff = Decimal(effective) if effective is not None else Decimal(baseline)
	base = Decimal(baseline)
	return CategoryBudgetState(
		budgetid=categoryid * 10,
		categoryid=categoryid,
		category_userid=0,
		name=name,
		icon="label",
		plaid_code=plaid_code,
		baseline_limit=base,
		effective_limit=eff,
		adjustment=eff - base,
		spent=Decimal(spent),
		flexibility=flexibility,
		min_floor=Decimal(min_floor) if min_floor is not None else None,
	)


def test_default_flexibility_mappings() -> None:
	assert default_flexibility_for_plaid_code("RENT_AND_UTILITIES") == "protected"
	assert default_flexibility_for_plaid_code("LOAN_PAYMENTS") == "protected"
	assert default_flexibility_for_plaid_code("MEDICAL") == "protected"
	assert default_flexibility_for_plaid_code("BANK_FEES") == "protected"
	assert default_flexibility_for_plaid_code("TRANSPORTATION") == "semi_flexible"
	assert default_flexibility_for_plaid_code("FOOD_AND_DRINK") == "elastic"
	assert default_flexibility_for_plaid_code(None) == "elastic"


def test_historical_stats_and_early_month_damping() -> None:
	count, median, p75 = compute_historical_stats(
		[Decimal("90"), Decimal("100"), Decimal("120")]
	)
	assert count == 3
	assert median == Decimal("100.00")
	assert p75 == Decimal("110.00")

	# Day 2: damped toward historical p75 rather than extrapolating $40 * 15 = $600
	proj_day2, rem_day2 = project_eom_spend(
		spent_mtd=Decimal("40.00"),
		today=date(2026, 11, 2),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
		historical_median=median,
		historical_p75=p75,
		completed_months=3,
	)
	assert rem_day2 == 29
	assert proj_day2 < Decimal("350.00")

	# Day 15: linear pace = 100 / 15 * 30 = $200
	proj_day15, rem_day15 = project_eom_spend(
		spent_mtd=Decimal("100.00"),
		today=date(2026, 11, 15),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
		historical_median=median,
		historical_p75=p75,
		completed_months=3,
	)
	assert rem_day15 == 16
	assert proj_day15 == Decimal("200.00")


def test_cold_start_skips_chronic_surplus_but_preserves_elastic_slack() -> None:
	transport = _make_state(
		categoryid=2,
		name="Transportation",
		plaid_code="TRANSPORTATION",
		baseline="200.00",
		spent="40.00",
		flexibility="semi_flexible",
	)
	food = _make_state(
		categoryid=3,
		name="Food And Drink",
		plaid_code="FOOD_AND_DRINK",
		baseline="500.00",
		spent="200.00",
		flexibility="elastic",
	)

	# Only 1 completed month -> cold start
	t_analysis = analyze_category_state(
		transport,
		historical_totals=[Decimal("95.00")],
		txns=[],
		today=date(2026, 11, 19),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
	)
	assert t_analysis.chronic_surplus == Decimal("0.00")
	assert t_analysis.safe_elastic_slack == Decimal("0.00")

	f_analysis = analyze_category_state(
		food,
		historical_totals=[],
		txns=[],
		today=date(2026, 11, 19),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
	)
	# 12 days remaining * $8/day buffer = $96 floor above $200 spent -> $296 protected -> $204 slack
	assert f_analysis.chronic_surplus == Decimal("0.00")
	assert f_analysis.safe_elastic_slack == Decimal("204.00")


def test_protected_category_and_realism_floor_never_raided() -> None:
	rent = _make_state(
		categoryid=4,
		name="Rent And Utilities",
		plaid_code="RENT_AND_UTILITIES",
		baseline="1800.00",
		spent="0.00",
		flexibility="protected",
	)
	tight_food = _make_state(
		categoryid=3,
		name="Food And Drink",
		plaid_code="FOOD_AND_DRINK",
		baseline="300.00",
		spent="220.00",
		flexibility="elastic",
	)

	r_analysis = analyze_category_state(
		rent,
		historical_totals=[Decimal("1800.00"), Decimal("1800.00")],
		txns=[],
		today=date(2026, 11, 19),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
	)
	assert r_analysis.chronic_surplus == Decimal("0.00")
	assert r_analysis.safe_elastic_slack == Decimal("0.00")

	# $220 spent + 12 days * $8/day = $316 > $300 limit -> 0 safe slack
	f_analysis = analyze_category_state(
		tight_food,
		historical_totals=[],
		txns=[],
		today=date(2026, 11, 19),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
	)
	assert f_analysis.safe_elastic_slack == Decimal("0.00")


def test_shock_classification_and_discretionary_food_breakdown() -> None:
	ent_txns = [
		TransactionFact(1, Decimal("180.00"), date(2026, 11, 18), "Ticketmaster", "ENTERTAINMENT_SPORTING_EVENTS_AMUSEMENT_PARKS_AND_MUSEUMS", None),
		TransactionFact(1, Decimal("20.00"), date(2026, 11, 5), "AMC", "ENTERTAINMENT_TV_AND_MOVIES", None),
	]
	shock, merchants = classify_shock(ent_txns, Decimal("100.00"))
	assert shock == "lump_sum"
	assert merchants[0] == "Ticketmaster"

	food_txns = [
		TransactionFact(3, Decimal("90.00"), date(2026, 11, 4), "Trader Joe's", "FOOD_AND_DRINK_GROCERIES", None),
		TransactionFact(3, Decimal("28.00"), date(2026, 11, 8), "Sweetgreen", "FOOD_AND_DRINK_RESTAURANT", None),
		TransactionFact(3, Decimal("22.00"), date(2026, 11, 12), "Chipotle", "FOOD_AND_DRINK_RESTAURANT", None),
	]
	essential, disc, label, avg_ticket = analyze_discretionary_breakdown(
		food_txns, "Food And Drink"
	)
	assert essential == Decimal("90.00")
	assert disc == Decimal("50.00")
	assert label == "restaurant meals"
	assert avg_ticket == Decimal("25.00")


def test_waterfall_planner_prioritizes_unallocated_then_surplus_then_elastic() -> None:
	today = date(2026, 11, 19)
	start = date(2026, 11, 1)
	end = date(2026, 12, 1)

	entertainment = analyze_category_state(
		_make_state(
			categoryid=1,
			name="Entertainment",
			plaid_code="ENTERTAINMENT",
			baseline="100.00",
			spent="250.00",
		),
		historical_totals=[Decimal("95.00"), Decimal("100.00")],
		txns=[
			TransactionFact(1, Decimal("220.00"), date(2026, 11, 18), "Ticketmaster", None, None),
		],
		today=today,
		month_start=start,
		month_end=end,
	)
	transport = analyze_category_state(
		_make_state(
			categoryid=2,
			name="Transportation",
			plaid_code="TRANSPORTATION",
			baseline="200.00",
			spent="40.00",
			flexibility="semi_flexible",
		),
		historical_totals=[Decimal("100.00"), Decimal("105.00"), Decimal("110.00")],
		txns=[],
		today=today,
		month_start=start,
		month_end=end,
	)
	food = analyze_category_state(
		_make_state(
			categoryid=3,
			name="Food And Drink",
			plaid_code="FOOD_AND_DRINK",
			baseline="500.00",
			spent="200.00",
			flexibility="elastic",
		),
		historical_totals=[Decimal("480.00"), Decimal("490.00"), Decimal("500.00")],
		txns=[
			TransactionFact(3, Decimal("120.00"), date(2026, 11, 3), "Whole Foods", "FOOD_AND_DRINK_GROCERIES", None),
			TransactionFact(3, Decimal("25.00"), date(2026, 11, 10), "Thai Place", "FOOD_AND_DRINK_RESTAURANT", None),
		],
		today=today,
		month_start=start,
		month_end=end,
	)

	available_chronic = {2: transport.chronic_surplus}
	available_elastic = {3: food.safe_elastic_slack}

	plan = build_healing_plan(
		target=entertainment,
		donors=[transport, food],
		available_unallocated=Decimal("20.00"),
		available_chronic=available_chronic,
		available_elastic=available_elastic,
		days_remaining=12,
	)

	assert plan.deficit_snapshot == Decimal("150.00")
	assert plan.covered_amount == Decimal("150.00")
	assert plan.shortfall_amount == Decimal("0.00")
	assert plan.shock_type == "lump_sum"
	strategies = [t.strategy for t in plan.transfers]
	assert strategies == ["unallocated", "chronic_surplus", "discretionary_cut"]
	assert plan.unallocated_used == Decimal("20.00")
	# Transport chronic surplus = 200 - max(63.16, 107.50) = $92.50 -> takes $92.50
	assert plan.transfers[1].amount == Decimal("92.50")
	# Remaining $37.50 comes from Food And Drink with restaurant skip guidance
	assert plan.transfers[2].amount == Decimal("37.50")
	assert "Ticketmaster" in plan.coaching_text
	assert "Transportation" in plan.coaching_text
	assert "groceries intact" in plan.coaching_text


def test_detect_baseline_drift_flags_consistent_underspend() -> None:
	today = date(2026, 11, 15)
	transport = analyze_category_state(
		_make_state(
			categoryid=2,
			name="Transportation",
			plaid_code="TRANSPORTATION",
			baseline="200.00",
			spent="40.00",
			flexibility="semi_flexible",
		),
		historical_totals=[Decimal("95.00"), Decimal("100.00"), Decimal("110.00")],
		txns=[],
		today=today,
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
	)
	recs = detect_baseline_drift([transport])
	assert len(recs) == 1
	assert recs[0].direction == "under_budget"
	assert recs[0].suggested_baseline < Decimal("200.00")
