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
