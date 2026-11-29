from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class BudgetTransferItem(BaseModel):
	id: int
	from_categoryid: int | None = None
	from_category_name: str | None = None
	from_icon: str | None = None
	to_categoryid: int
	to_category_name: str
	amount: float
	strategy: str


class CustomTransferInput(BaseModel):
	model_config = ConfigDict(extra="forbid")

	from_categoryid: int | None = Field(default=None, gt=0)
	amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)


class ApplyProposalRequest(BaseModel):
	model_config = ConfigDict(extra="forbid")

	transfers: list[CustomTransferInput] | None = None


class DismissProposalRequest(BaseModel):
	model_config = ConfigDict(extra="forbid")

	reason: str | None = Field(default=None, max_length=500)


class HealingPreferenceCreate(BaseModel):
	model_config = ConfigDict(extra="forbid")

	note: str = Field(min_length=1, max_length=500)
	preferred_categoryid: int | None = Field(default=None, gt=0)
	avoid_categoryid: int | None = Field(default=None, gt=0)


class HealingPreferenceResponse(BaseModel):
	preference_summary: str
	donor_avoid_ids: list[int] = Field(default_factory=list)
	donor_prefer_ids: list[int] = Field(default_factory=list)
	feedback_count: int = 0
	auto_heal_enabled: bool = True
	auto_heal_max_amount: float = 50.0
	timezone: str = "UTC"


class HealingSettingsUpdate(BaseModel):
	model_config = ConfigDict(extra="forbid")

	auto_heal_enabled: bool | None = None
	auto_heal_max_amount: Decimal | None = Field(
		default=None, ge=0, max_digits=12, decimal_places=2
	)
	timezone: str | None = Field(default=None, min_length=1, max_length=64)


class RecurringCommitmentResponse(BaseModel):
	id: int
	categoryid: int
	merchant_key: str
	display_name: str
	expected_amount: float
	cadence: str
	expected_day_of_month: int | None = None
	last_charged_on: date
	next_expected_on: date
	confidence: float
	is_active: bool
	user_locked: bool


class RecurringCommitmentUpdate(BaseModel):
	model_config = ConfigDict(extra="forbid")

	is_active: bool | None = None
	user_locked: bool | None = None


class ActionableCutHint(BaseModel):
	categoryid: int
	category_name: str
	cut_amount: float
	old_daily_allowance: float
	new_daily_allowance: float
	discretionary_label: str
	avg_discretionary_ticket: float | None = None
	suggested_skips: int | None = None
	essential_spend: float = 0.0


class HealingProposalResponse(BaseModel):
	id: int
	month: date
	target_categoryid: int
	target_category_name: str
	target_icon: str | None = None
	status: str
	deficit_snapshot: float
	covered_amount: float
	shortfall_amount: float
	shock_type: str
	trigger_kind: str = "actual_overage"
	execution_mode: str = "propose_trade_off"
	decision_source: str = "deterministic_fallback"
	llm_confidence: float | None = None
	coaching_text: str
	trigger_merchants: list[str] = Field(default_factory=list)
	actionable_cuts: list[ActionableCutHint] = Field(default_factory=list)
	transfers: list[BudgetTransferItem] = Field(default_factory=list)
	created_at: datetime
	applied_at: datetime | None = None
	reverted_at: datetime | None = None


class BaselineDriftRecommendation(BaseModel):
	categoryid: int
	category_name: str
	direction: Literal["under_budget", "over_budget"]
	current_baseline: float
	historical_median_spend: float
	suggested_baseline: float
	completed_months_analyzed: int
	message: str


class HealingOverviewResponse(BaseModel):
	month: date
	proposals: list[HealingProposalResponse]
	applied_proposals: list[HealingProposalResponse]
	baseline_recommendations: list[BaselineDriftRecommendation]
