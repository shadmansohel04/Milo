"""Layer 1 deterministic guardrails, hard invariants, and AUTO_HEAL safety gates."""

from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Mapping, Sequence

from app.budgets.healing.defaults import NON_BUDGETABLE_PLAID_CODES


class InvalidTransferPlanError(Exception):
	"""Raised when proposed, LLM-generated, or custom transfers violate budget invariants."""


@dataclass(frozen=True)
class UserHealingSettings:
	auto_heal_enabled: bool = True
	auto_heal_max_amount: Decimal = Decimal("50.00")
	timezone: str = "UTC"


def donor_hard_floor(donor: Any, committed_override: Decimal | None = None) -> Decimal:
	"""Minimum limit that must remain for a flexible donor category.

	A reallocation can never draw a flexible category below its already-spent
	amount plus unpaid recurring commitments (or user-defined min_floor),
	and never below $0.01 for an active category budget.
	"""
	spent = Decimal(getattr(donor, "spent", Decimal("0.00")))
	committed = (
		committed_override
		if committed_override is not None
		else Decimal(getattr(donor, "committed_upcoming", Decimal("0.00")))
	)
	min_floor = getattr(donor, "min_floor", None)
	floor_val = Decimal(min_floor) if min_floor is not None else Decimal("0.00")
	return max(Decimal("0.01"), spent + committed, floor_val)


def validate_healing_plan(
	transfers: Sequence[tuple[int | None, Decimal]],
	target_categoryid: int,
	states_by_cat: Mapping[int, Any],
	available_unallocated: Decimal,
	committed_by_cat: Mapping[int, Decimal] | None = None,
) -> None:
	"""Validate all Layer 1 hard invariants for any proposed or custom transfer list."""
	if not transfers:
		raise InvalidTransferPlanError("At least one budget transfer is required.")

	target = states_by_cat.get(target_categoryid)
	if target is not None and getattr(target, "plaid_code", None) in NON_BUDGETABLE_PLAID_CODES:
		raise InvalidTransferPlanError(
			f"Category '{target.name}' is not a spendable budget category."
		)

	unallocated_requested = Decimal("0.00")
	from_totals: dict[int, Decimal] = {}

	for from_cid, raw_amount in transfers:
		amount = Decimal(raw_amount)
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
		if getattr(donor, "plaid_code", None) in NON_BUDGETABLE_PLAID_CODES:
			raise InvalidTransferPlanError(
				f"Category '{donor.name}' cannot donate budget funds."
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
		committed = (
			committed_by_cat.get(from_cid)
			if committed_by_cat is not None
			else None
		)
		hard_floor = donor_hard_floor(donor, committed_override=committed)
		if Decimal(donor.effective_limit) - total < hard_floor:
			raise InvalidTransferPlanError(
				f"Transfer exceeds safe remaining limit for '{donor.name}' "
				f"(must retain at least ${hard_floor:,.2f} for spend, bills, and floor)."
			)


def can_auto_heal(
	*,
	covered_amount: Decimal,
	shortfall_amount: Decimal,
	transfers: Sequence[Any],
	states_by_cat: Mapping[int, Any],
	user_settings: UserHealingSettings,
	donor_avoid_ids: set[int] | None = None,
	recently_penalized_ids: set[int] | None = None,
	trigger_kind: str = "actual_overage",
	allow_auto_heal: bool = True,
) -> tuple[bool, str | None]:
	"""Layer 1 gate verifying whether a validated plan may execute autonomously."""
	if not allow_auto_heal:
		return False, "Auto-heal suppressed for initial/historical backfill."
	if not user_settings.auto_heal_enabled:
		return False, "Auto-heal is disabled by user preference."
	if trigger_kind != "actual_overage":
		return False, "Projected overages always require user confirmation."
	if shortfall_amount > 0:
		return False, "Partial heals require user confirmation."
	if covered_amount <= 0:
		return False, "No funds covered."
	if covered_amount > user_settings.auto_heal_max_amount:
		return False, (
			f"Transfer amount ${covered_amount:,.2f} exceeds auto-heal cap "
			f"${user_settings.auto_heal_max_amount:,.2f}."
		)
	if not transfers:
		return False, "No transfers to execute."

	avoid = donor_avoid_ids or set()
	penalized = recently_penalized_ids or set()

	from_totals: dict[int, Decimal] = {}
	for tr in transfers:
		from_cid = getattr(tr, "from_categoryid", None)
		amount = Decimal(getattr(tr, "amount", Decimal("0.00")))
		if from_cid is None:
			continue
		from_totals[int(from_cid)] = from_totals.get(int(from_cid), Decimal("0.00")) + amount

	for from_cid, total in from_totals.items():
		donor = states_by_cat.get(from_cid)
		if donor is None:
			return False, f"Missing donor category {from_cid}."
		if donor.flexibility != "elastic":
			return False, f"Donor '{donor.name}' is '{donor.flexibility}', not 'elastic'."
		if from_cid in avoid or from_cid in penalized:
			return False, f"Donor '{donor.name}' has negative user feedback."
		safe_slack = max(Decimal("0.00"), Decimal(donor.effective_limit) - donor_hard_floor(donor))
		if safe_slack <= 0 or total > safe_slack * Decimal("0.50"):
			return False, f"Auto-heal would consume >50% of safe slack in '{donor.name}'."

	return True, None


def maybe_apply_implicit_tier(
	*,
	current_flexibility: str,
	flexibility_source: str,
	plaid_code: str | None,
	completed_months: int,
	elasticity_score: Decimal,
	surplus_frequency: Decimal,
) -> tuple[str, str]:
	"""Recommend implicit flexibility adaptation from transaction history.

	Never overrides explicit user rules (`flexibility_source == 'user'`).
	"""
	if flexibility_source == "user" or completed_months < 3:
		return current_flexibility, flexibility_source
	if plaid_code in NON_BUDGETABLE_PLAID_CODES:
		return "protected", "default"

	if elasticity_score <= Decimal("0.15") and surplus_frequency <= Decimal("0.20"):
		return "protected", "implicit"
	if (
		current_flexibility == "semi_flexible"
		and elasticity_score >= Decimal("0.70")
		and surplus_frequency >= Decimal("0.75")
	):
		return "elastic", "implicit"
	return current_flexibility, flexibility_source
