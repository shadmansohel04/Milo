"""Layer 3 LLM reasoning & negotiation agent for self-healing budgets."""

from collections.abc import Awaitable, Callable
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
import json
import logging
from typing import Any, Literal

import httpx
from pydantic import BaseModel, Field, ValidationError

from app.budgets.healing.analyzer import CategoryAnalysis
from app.budgets.healing.guardrails import (
	InvalidTransferPlanError,
	UserHealingSettings,
	donor_hard_floor,
	validate_healing_plan,
)
from app.budgets.healing.memory import PreferenceContext
from app.budgets.healing.planner import (
	PlannedHeal,
	PlannedTransfer,
	compute_actionable_cuts,
)
from app.core.config import settings

logger = logging.getLogger("app.budgets.healing.llm")
_TWO_PLACES = Decimal("0.01")


def _q2(value: Decimal) -> Decimal:
	return value.quantize(_TWO_PLACES, rounding=ROUND_HALF_UP)


class LLMTransferProposal(BaseModel):
	from_category: str = Field(
		description="Donor category name or plaid_code, or 'UNALLOCATED'."
	)
	to_category: str = Field(description="Overspent target category name or plaid_code.")
	amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)


class LLMHealingDecision(BaseModel):
	action_type: Literal["AUTO_HEAL", "PROPOSE_TRADE_OFF"]
	transfers: list[LLMTransferProposal] = Field(min_length=1)
	reasoning: str = Field(min_length=8, max_length=420)
	confidence: float = Field(default=0.8, ge=0.0, le=1.0)


LLMCaller = Callable[[str, str, str], Awaitable[str]]

_SYSTEM_PROMPT = """You are Milo's Self-Healing Budget Reasoning Agent.
Given a JSON snapshot of a user's monthly budgets, committed recurring bills, historical category elasticity, pacing/burn rate, and past user preferences, propose a balanced reallocation plan to cover a category overage (or projected overage) while keeping the overall monthly budget constant.

STRICT RULES:
1. NEVER pull funds from 'protected' categories.
2. NEVER pull a 'semi_flexible' or 'elastic' category below (spent_mtd + committed_upcoming) or its min_floor.
3. Prefer 'UNALLOCATED' budget first if available, then categories with high chronic surplus/elasticity and low burn_rate_index, respecting user_preferences (never raid avoided donors if alternatives exist).
4. Set action_type = 'AUTO_HEAL' ONLY for low-risk actual_overage heals within auto_heal_max_amount pulling <=50% of safe slack from elastic/unallocated pools with no avoided donors. Use 'PROPOSE_TRADE_OFF' for projected overages, semi_flexible donors, larger moves, or partial heals.
5. Keep reasoning to 1-2 warm, clear, concrete sentences citing dollar amounts and days remaining.
6. Use exact category names (or 'UNALLOCATED') from the JSON payload."""


def build_decision_context(
	*,
	target: CategoryAnalysis,
	all_analyses: list[CategoryAnalysis],
	unallocated_budget: Decimal,
	days_remaining: int,
	today: date,
	month_start: date,
	trigger_kind: str,
	target_amount: Decimal,
	trigger_transactions: list[dict[str, Any]],
	pref_ctx: PreferenceContext,
	user_settings: UserHealingSettings,
) -> dict[str, Any]:
	"""Construct the structured JSON snapshot passed to the Layer 3 LLM agent."""
	by_cid = {a.state.categoryid: a for a in all_analyses}
	preferred_names = [
		by_cid[cid].state.name for cid in sorted(pref_ctx.donor_prefer_ids) if cid in by_cid
	]
	avoided_names = [
		by_cid[cid].state.name for cid in sorted(pref_ctx.donor_avoid_ids) if cid in by_cid
	]

	categories_payload: list[dict[str, Any]] = []
	for a in all_analyses:
		hard_floor = donor_hard_floor(a.state)
		safe_slack = (
			Decimal("0.00")
			if a.state.flexibility == "protected" or a.deficit > 0
			else max(Decimal("0.00"), a.state.effective_limit - hard_floor)
		)
		categories_payload.append(
			{
				"categoryid": a.state.categoryid,
				"plaid_code": a.state.plaid_code,
				"name": a.state.name,
				"flexibility": a.state.flexibility,
				"baseline_limit": float(a.state.baseline_limit),
				"effective_limit": float(a.state.effective_limit),
				"spent_mtd": float(a.state.spent),
				"committed_upcoming": float(a.committed_upcoming),
				"pending_holds": float(a.pending_holds),
				"min_floor": float(a.state.min_floor) if a.state.min_floor is not None else None,
				"available_surplus": float(_q2(safe_slack)),
				"chronic_surplus": float(a.chronic_surplus),
				"burn_rate_index": float(a.burn_rate_index),
				"projected_eom_spend": float(a.projected_eom_spend),
				"avg_eom_surplus": float(a.avg_eom_surplus),
				"surplus_frequency": float(a.surplus_frequency),
				"elasticity_score": float(a.elasticity_score),
				"essential_spend_mtd": float(a.essential_spend_mtd),
				"discretionary_spend_mtd": float(a.discretionary_spend_mtd),
			}
		)

	return {
		"overage_event": {
			"trigger_kind": trigger_kind,
			"target_category": target.state.name,
			"target_plaid_code": target.state.plaid_code,
			"amount_needed": float(target_amount),
			"shock_type": target.shock_type,
			"trigger_merchants": target.trigger_merchants,
			"triggering_transactions": trigger_transactions,
		},
		"month_context": {
			"month": month_start.isoformat(),
			"today": today.isoformat(),
			"day_of_month": today.day,
			"days_remaining": days_remaining,
			"unallocated_budget": float(unallocated_budget),
			"auto_heal_enabled": user_settings.auto_heal_enabled,
			"auto_heal_max_amount": float(user_settings.auto_heal_max_amount),
		},
		"categories": categories_payload,
		"user_preferences": {
			"summary": pref_ctx.preference_summary,
			"preferred_donors": preferred_names,
			"avoided_donors": avoided_names,
			"recent_notes": pref_ctx.recent_notes,
		},
	}


async def _call_gemini_rest(system_prompt: str, user_prompt: str, model: str) -> str:
	api_key = settings.gemini_api_key
	if not api_key:
		raise RuntimeError("GEMINI_API_KEY is not configured.")
	url = (
		f"https://generativelanguage.googleapis.com/v1beta/models/"
		f"{model}:generateContent"
	)
	schema = LLMHealingDecision.model_json_schema()
	payload = {
		"systemInstruction": {"parts": [{"text": system_prompt}]},
		"contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
		"generationConfig": {
			"temperature": 0.2,
			"responseMimeType": "application/json",
			"responseJsonSchema": schema,
		},
	}
	async with httpx.AsyncClient(
		timeout=httpx.Timeout(settings.gemini_healing_timeout_seconds, connect=4.0)
	) as client:
		resp = await client.post(url, params={"key": api_key}, json=payload)
		resp.raise_for_status()
		body = resp.json()
	candidates = body.get("candidates") or []
	parts = ((candidates[0].get("content") or {}).get("parts") or []) if candidates else []
	text = parts[0].get("text", "") if parts else ""
	if not text:
		raise ValueError("Gemini returned empty healing decision content.")
	return text


def _resolve_category(label: str, analyses: list[CategoryAnalysis]) -> CategoryAnalysis | None:
	cleaned = label.strip().lower()
	for a in analyses:
		if a.state.plaid_code and a.state.plaid_code.lower() == cleaned:
			return a
		if a.state.name.strip().lower() == cleaned:
			return a
	return None


def _parse_and_validate_decision(
	raw_json: str,
	*,
	target: CategoryAnalysis,
	all_analyses: list[CategoryAnalysis],
	unallocated_budget: Decimal,
	days_remaining: int,
	trigger_kind: str,
	target_amount: Decimal,
) -> PlannedHeal:
	decision = LLMHealingDecision.model_validate_json(raw_json)
	states_by_cat = {a.state.categoryid: a.state for a in all_analyses}
	donor_by_id = {a.state.categoryid: a for a in all_analyses}

	planned_transfers: list[PlannedTransfer] = []
	validation_pairs: list[tuple[int | None, Decimal]] = []

	for tr in decision.transfers:
		to_cat = _resolve_category(tr.to_category, all_analyses)
		if to_cat is None or to_cat.state.categoryid != target.state.categoryid:
			raise InvalidTransferPlanError(
				f"to_category '{tr.to_category}' must match target '{target.state.name}'."
			)
		amt = _q2(Decimal(tr.amount))
		from_norm = tr.from_category.strip().lower()
		if from_norm in {"unallocated", "unallocated budget", "unallocated_budget"}:
			validation_pairs.append((None, amt))
			planned_transfers.append(
				PlannedTransfer(
					from_categoryid=None,
					from_category_userid=None,
					from_category_name="Unallocated Budget",
					to_categoryid=target.state.categoryid,
					to_category_userid=target.state.category_userid,
					amount=amt,
					strategy="unallocated",
				)
			)
			continue

		donor = _resolve_category(tr.from_category, all_analyses)
		if donor is None:
			raise InvalidTransferPlanError(
				f"Unknown donor category '{tr.from_category}'."
			)
		strategy = (
			"chronic_surplus"
			if donor.chronic_surplus >= amt
			else "discretionary_cut"
		)
		validation_pairs.append((donor.state.categoryid, amt))
		planned_transfers.append(
			PlannedTransfer(
				from_categoryid=donor.state.categoryid,
				from_category_userid=donor.state.category_userid,
				from_category_name=donor.state.name,
				to_categoryid=target.state.categoryid,
				to_category_userid=target.state.category_userid,
				amount=amt,
				strategy=strategy,
			)
		)

	# Layer 1 hard-invariant validation BEFORE accepting LLM proposal.
	validate_healing_plan(
		validation_pairs,
		target.state.categoryid,
		states_by_cat,
		unallocated_budget,
	)

	covered = _q2(sum((t.amount for t in planned_transfers), Decimal("0.00")))
	if covered > target_amount:
		raise InvalidTransferPlanError(
			f"Total transfers (${covered:,.2f}) exceed needed amount (${target_amount:,.2f})."
		)
	shortfall = _q2(max(Decimal("0.00"), target_amount - covered))
	actionable_cuts = compute_actionable_cuts(planned_transfers, donor_by_id, days_remaining)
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
		deficit_snapshot=target_amount,
		covered_amount=covered,
		shortfall_amount=shortfall,
		shock_type=target.shock_type,
		coaching_text=decision.reasoning.strip(),
		transfers=planned_transfers,
		actionable_cuts=actionable_cuts,
		metadata=metadata,
		trigger_kind=trigger_kind,
		execution_mode=(
			"auto_heal" if decision.action_type == "AUTO_HEAL" else "propose_trade_off"
		),
		decision_source="llm",
		llm_confidence=Decimal(str(round(decision.confidence, 3))),
	)


async def decide_healing_with_llm(
	*,
	target: CategoryAnalysis,
	all_analyses: list[CategoryAnalysis],
	unallocated_budget: Decimal,
	days_remaining: int,
	today: date,
	month_start: date,
	trigger_kind: str,
	target_amount: Decimal,
	trigger_transactions: list[dict[str, Any]],
	pref_ctx: PreferenceContext,
	user_settings: UserHealingSettings,
	llm_caller: LLMCaller | None = None,
) -> PlannedHeal | None:
	"""Invoke Layer 3 LLM reasoning with Layer 1 validation and 1 corrective retry."""
	if llm_caller is None and not settings.gemini_api_key:
		return None

	caller = llm_caller or _call_gemini_rest
	context_json = json.dumps(
		build_decision_context(
			target=target,
			all_analyses=all_analyses,
			unallocated_budget=unallocated_budget,
			days_remaining=days_remaining,
			today=today,
			month_start=month_start,
			trigger_kind=trigger_kind,
			target_amount=target_amount,
			trigger_transactions=trigger_transactions,
			pref_ctx=pref_ctx,
			user_settings=user_settings,
		),
		separators=(",", ":"),
	)

	user_prompt = f"Evaluate this budget snapshot and return JSON:\n{context_json}"
	models_to_try = [settings.gemini_healing_model]
	if (
		settings.gemini_healing_fallback_model
		and settings.gemini_healing_fallback_model != settings.gemini_healing_model
	):
		models_to_try.append(settings.gemini_healing_fallback_model)

	last_error: str | None = None
	for attempt in range(2):
		prompt = user_prompt
		if last_error:
			prompt = (
				f"{user_prompt}\n\nPREVIOUS OUTPUT REJECTED BY GUARDRAIL:\n{last_error}\n"
				"Return a valid JSON decision that satisfies all guardrails."
			)
		raw: str | None = None
		for model in models_to_try:
			try:
				raw = await caller(_SYSTEM_PROMPT, prompt, model)
				break
			except Exception as exc:
				logger.warning("Healing LLM call failed on %s: %s", model, exc)
				last_error = str(exc)
		if raw is None:
			return None

		try:
			return _parse_and_validate_decision(
				raw,
				target=target,
				all_analyses=all_analyses,
				unallocated_budget=unallocated_budget,
				days_remaining=days_remaining,
				trigger_kind=trigger_kind,
				target_amount=target_amount,
			)
		except (ValidationError, InvalidTransferPlanError, ValueError) as exc:
			last_error = str(exc)
			logger.info("LLM proposal rejected by Layer 1 (attempt %d): %s", attempt + 1, exc)

	return None
