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
from app.budgets.healing.defaults import (
	default_flexibility_for_plaid_code,
	user_local_date,
)
from app.budgets.healing.guardrails import (
	InvalidTransferPlanError,
	UserHealingSettings,
	can_auto_heal,
	maybe_apply_implicit_tier,
	validate_healing_plan,
)
from app.budgets.healing.planner import PlannedTransfer, build_healing_plan
from app.budgets.healing.profiler import (
	HistoricalTx,
	compute_behavioral_profiles,
	compute_burn_rate_metrics,
	detect_recurring_commitments,
	is_projected_overage_actionable,
)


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
	assert default_flexibility_for_plaid_code("GOVERNMENT_AND_NON_PROFIT") == "protected"
	assert default_flexibility_for_plaid_code("INCOME") == "protected"
	assert default_flexibility_for_plaid_code("TRANSFER_OUT") == "protected"
	assert default_flexibility_for_plaid_code("TRANSPORTATION") == "semi_flexible"
	assert default_flexibility_for_plaid_code("FOOD_AND_DRINK") == "elastic"
	assert default_flexibility_for_plaid_code(None) == "elastic"
	assert isinstance(user_local_date("America/New_York"), date)
	assert isinstance(user_local_date("Invalid/Zone"), date)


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


def test_guardrails_block_drawing_flexible_donor_below_spent_or_committed() -> None:
	import pytest

	donor = CategoryBudgetState(
		budgetid=11,
		categoryid=3,
		category_userid=0,
		name="Personal Care",
		icon="label",
		plaid_code="PERSONAL_CARE",
		baseline_limit=Decimal("150.00"),
		effective_limit=Decimal("150.00"),
		adjustment=Decimal("0.00"),
		spent=Decimal("50.00"),
		flexibility="elastic",
		min_floor=None,
		committed_upcoming=Decimal("60.00"),  # e.g., $60 gym membership later this month
	)
	target = _make_state(categoryid=1, name="Entertainment", baseline="100.00", spent="160.00")
	states = {1: target, 3: donor}

	# $50 spent + $60 committed = $110 floor -> max safe transfer is $40.
	validate_healing_plan([(3, Decimal("40.00"))], 1, states, Decimal("0.00"))

	with pytest.raises(InvalidTransferPlanError, match="safe remaining limit"):
		validate_healing_plan([(3, Decimal("45.00"))], 1, states, Decimal("0.00"))


def test_can_auto_heal_enforces_cap_elastic_only_and_avoid_list() -> None:
	ent = _make_state(categoryid=1, name="Entertainment", baseline="200.00", spent="20.00")
	trans = _make_state(
		categoryid=2,
		name="Transportation",
		plaid_code="TRANSPORTATION",
		baseline="200.00",
		spent="20.00",
		flexibility="semi_flexible",
	)
	states = {1: ent, 2: trans}
	settings = UserHealingSettings(auto_heal_enabled=True, auto_heal_max_amount=Decimal("50.00"))

	ok, reason = can_auto_heal(
		covered_amount=Decimal("35.00"),
		shortfall_amount=Decimal("0.00"),
		transfers=[PlannedTransfer(1, 0, "Entertainment", 3, 0, Decimal("35.00"), "discretionary_cut")],
		states_by_cat=states,
		user_settings=settings,
		trigger_kind="actual_overage",
	)
	assert ok is True
	assert reason is None

	# Over $50 cap -> blocked
	ok_cap, _ = can_auto_heal(
		covered_amount=Decimal("60.00"),
		shortfall_amount=Decimal("0.00"),
		transfers=[PlannedTransfer(1, 0, "Entertainment", 3, 0, Decimal("60.00"), "discretionary_cut")],
		states_by_cat=states,
		user_settings=settings,
	)
	assert ok_cap is False

	# semi_flexible donor -> blocked
	ok_semi, _ = can_auto_heal(
		covered_amount=Decimal("30.00"),
		shortfall_amount=Decimal("0.00"),
		transfers=[PlannedTransfer(2, 0, "Transportation", 3, 0, Decimal("30.00"), "chronic_surplus")],
		states_by_cat=states,
		user_settings=settings,
	)
	assert ok_semi is False

	# Projected overage -> blocked
	ok_proj, _ = can_auto_heal(
		covered_amount=Decimal("30.00"),
		shortfall_amount=Decimal("0.00"),
		transfers=[PlannedTransfer(1, 0, "Entertainment", 3, 0, Decimal("30.00"), "discretionary_cut")],
		states_by_cat=states,
		user_settings=settings,
		trigger_kind="projected_overage",
	)
	assert ok_proj is False

	# Avoided donor -> blocked
	ok_avoid, _ = can_auto_heal(
		covered_amount=Decimal("30.00"),
		shortfall_amount=Decimal("0.00"),
		transfers=[PlannedTransfer(1, 0, "Entertainment", 3, 0, Decimal("30.00"), "discretionary_cut")],
		states_by_cat=states,
		user_settings=settings,
		donor_avoid_ids={1},
	)
	assert ok_avoid is False


def test_layer2_recurring_detection_locks_unpaid_gym_membership() -> None:
	txns = [
		HistoricalTx(11, 0, Decimal("60.00"), date(2026, 8, 25), "Planet Fitness #412"),
		HistoricalTx(11, 0, Decimal("60.00"), date(2026, 9, 25), "PLANET FITNESS 412"),
		HistoricalTx(11, 0, Decimal("60.00"), date(2026, 10, 25), "Planet Fitness"),
		HistoricalTx(11, 0, Decimal("20.00"), date(2026, 11, 5), "Sephora"),
	]
	commitments, committed_by_cat = detect_recurring_commitments(
		txns,
		today=date(2026, 11, 12),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
	)
	assert len(commitments) == 1
	assert commitments[0].merchant_key == "planet fitness"
	assert commitments[0].cadence == "monthly"
	assert committed_by_cat[11] == Decimal("60.00")

	# Verify committed $60 reduces safe_elastic_slack on a $150 budget with $20 spent.
	pc_state = CategoryBudgetState(
		budgetid=110,
		categoryid=11,
		category_userid=0,
		name="Personal Care",
		icon="label",
		plaid_code="PERSONAL_CARE",
		baseline_limit=Decimal("150.00"),
		effective_limit=Decimal("150.00"),
		adjustment=Decimal("0.00"),
		spent=Decimal("20.00"),
		flexibility="elastic",
		min_floor=None,
		committed_upcoming=committed_by_cat[11],
	)
	analysis = analyze_category_state(
		pc_state,
		historical_totals=[Decimal("80.00"), Decimal("85.00")],
		txns=[],
		today=date(2026, 11, 12),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
	)
	# $150 - ($20 spent + $60 locked gym) = $70 max safe headroom
	assert analysis.chronic_surplus + analysis.safe_elastic_slack <= Decimal("70.00")


def test_layer2_pacing_burn_rate_and_implicit_tier_respects_user_override() -> None:
	burn_day10, proj_over = compute_burn_rate_metrics(
		spent=Decimal("400.00"),
		effective_limit=Decimal("500.00"),
		projected_eom=Decimal("1200.00"),
		today=date(2026, 11, 10),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
	)
	assert burn_day10 == Decimal("2.40")
	assert proj_over == Decimal("700.00")
	assert is_projected_overage_actionable(
		deficit=Decimal("0.00"),
		spent=Decimal("400.00"),
		effective_limit=Decimal("500.00"),
		projected_overage=proj_over,
		today=date(2026, 11, 10),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
	) is True
	# Day 3 should not trigger projected-overage alert
	assert is_projected_overage_actionable(
		deficit=Decimal("0.00"),
		spent=Decimal("400.00"),
		effective_limit=Decimal("500.00"),
		projected_overage=proj_over,
		today=date(2026, 11, 3),
		month_start=date(2026, 11, 1),
		month_end=date(2026, 12, 1),
	) is False

	# Implicit tier never overrides explicit user setting
	flex_user, src_user = maybe_apply_implicit_tier(
		current_flexibility="elastic",
		flexibility_source="user",
		plaid_code="PERSONAL_CARE",
		completed_months=4,
		elasticity_score=Decimal("0.05"),
		surplus_frequency=Decimal("0.00"),
	)
	assert (flex_user, src_user) == ("elastic", "user")

	flex_imp, src_imp = maybe_apply_implicit_tier(
		current_flexibility="elastic",
		flexibility_source="default",
		plaid_code="PERSONAL_CARE",
		completed_months=4,
		elasticity_score=Decimal("0.05"),
		surplus_frequency=Decimal("0.00"),
	)
	assert (flex_imp, src_imp) == ("protected", "implicit")

	profiles = compute_behavioral_profiles(
		{
			1: {
				date(2026, 7, 1): Decimal("100.00"),
				date(2026, 8, 1): Decimal("100.00"),
				date(2026, 9, 1): Decimal("100.00"),
			},
			2: {
				date(2026, 7, 1): Decimal("350.00"),
				date(2026, 8, 1): Decimal("120.00"),
				date(2026, 9, 1): Decimal("280.00"),
			},
		},
		{1: (0, Decimal("100.00")), 2: (0, Decimal("400.00"))},
		recurring_ratio_by_cat={1: Decimal("1.00")},
	)
	assert profiles[1].elasticity_score < profiles[2].elasticity_score
	assert profiles[2].avg_eom_surplus == Decimal("150.00")
