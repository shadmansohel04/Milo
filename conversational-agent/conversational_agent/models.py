"""Shared Pydantic models used across the agent and its tools."""

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import TYPE_CHECKING

import httpx
from pydantic import BaseModel

if TYPE_CHECKING:
  from conversational_agent.client import LedgerAPIClient

__all__ = [
  "ExpenseRecord",
  "CreatedExpenseRecord",
  "DeleteResultRecord",
  "SpendingLookupResult",
  "AccountRecord",
  "NetWorthRecord",
  "CategoryRecord",
  "BudgetRecord",
  "OverallBudgetRecord",
  "SubBudgetRecord",
  "BudgetGroupRecord",
  "BudgetSummaryRecord",
  "BudgetTransferRecord",
  "ActionableCutHintRecord",
  "HealingProposalRecord",
  "BaselineRecommendationRecord",
  "HealingOverviewRecord",
  "HealingPreferenceRecord",
  "SyncSummaryRecord",
  "ItemSyncResult",
  "SyncTransactionsResult",
  "AgentDeps",
]


class ExpenseRecord(BaseModel):
  source: str
  id: int
  amount: float
  spent_on: date
  merchant: str | None = None
  description: str
  
  # Manual-specific fields
  categoryid: int | None = None
  
  # Plaid-specific fields
  transaction_id: str | None = None
  account_id: str | None = None
  pending: bool | None = None
  currency: str | None = None
  is_transfer: bool = False
  account_name: str | None = None
  account_mask: str | None = None
  account_type: str | None = None
  account_subtype: str | None = None


class CreatedExpenseRecord(BaseModel):
  expenseid: int
  categoryid: int | None = None
  amount: float
  note: str
  merchant: str | None = None
  spent_on: date


class DeleteResultRecord(BaseModel):
  message: str


class SpendingLookupResult(BaseModel):
  expenses: list[ExpenseRecord]
  count: int
  limit: int
  truncated: bool


class AccountRecord(BaseModel):
  account_id: str
  item_id: str | None = None
  name: str
  official_name: str | None = None
  type: str
  subtype: str | None = None
  mask: str | None = None
  current_balance: float | None = None
  available_balance: float | None = None
  credit_limit: float | None = None
  iso_currency_code: str | None = "USD"
  is_active: bool


class NetWorthRecord(BaseModel):
  net_worth: float
  total_assets: float
  total_liabilities: float
  depository_total: float
  credit_total: float
  manual_cash: float = 0.0
  currency: str = "USD"
  account_count: int


class CategoryRecord(BaseModel):
  categoryid: int
  parent_categoryid: int | None = None
  name: str
  icon: str | None = None
  userid: int = 0
  is_custom: bool = False


class BudgetRecord(BaseModel):
  budgetid: int
  categoryid: int
  parent_categoryid: int | None = None
  name: str
  icon: str | None = None
  amount: float
  baseline_limit: float | None = None
  adjustment: float = 0.0
  flexibility: str = "elastic"
  flexibility_source: str = "default"
  min_floor: float | None = None
  committed_upcoming: float = 0.0
  burn_rate_index: float = 0.0
  spent: float
  remaining: float


class OverallBudgetRecord(BaseModel):
  monthly_budget: float | None = None


class SubBudgetRecord(BaseModel):
  id: int
  budgetid: int
  name: str
  icon: str | None = None
  spent: float
  limit: float


class BudgetGroupRecord(BaseModel):
  id: int
  budgetid: int | None = None
  name: str
  icon: str | None = None
  spent: float
  limit: float
  baseline_limit: float | None = None
  adjustment: float = 0.0
  flexibility: str = "elastic"
  flexibility_source: str = "default"
  min_floor: float | None = None
  committed_upcoming: float = 0.0
  burn_rate_index: float = 0.0
  children: list[SubBudgetRecord]


class BudgetTransferRecord(BaseModel):
  id: int
  from_categoryid: int | None = None
  from_category_name: str | None = None
  from_icon: str | None = None
  to_categoryid: int
  to_category_name: str
  amount: float
  strategy: str


class ActionableCutHintRecord(BaseModel):
  categoryid: int
  category_name: str
  cut_amount: float
  old_daily_allowance: float
  new_daily_allowance: float
  discretionary_label: str
  avg_discretionary_ticket: float | None = None
  suggested_skips: int | None = None
  essential_spend: float = 0.0


class HealingProposalRecord(BaseModel):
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
  trigger_merchants: list[str] = []
  actionable_cuts: list[ActionableCutHintRecord] = []
  transfers: list[BudgetTransferRecord] = []
  created_at: datetime
  applied_at: datetime | None = None
  reverted_at: datetime | None = None


class HealingPreferenceRecord(BaseModel):
  preference_summary: str = ""
  donor_avoid_ids: list[int] = []
  donor_prefer_ids: list[int] = []
  feedback_count: int = 0
  auto_heal_enabled: bool = True
  auto_heal_max_amount: float = 50.0
  timezone: str = "UTC"


class BaselineRecommendationRecord(BaseModel):
  categoryid: int
  category_name: str
  direction: str
  current_baseline: float
  historical_median_spend: float
  suggested_baseline: float
  completed_months_analyzed: int
  message: str


class HealingOverviewRecord(BaseModel):
  month: date
  proposals: list[HealingProposalRecord]
  applied_proposals: list[HealingProposalRecord]
  baseline_recommendations: list[BaselineRecommendationRecord]


class BudgetSummaryRecord(BaseModel):
  month: date
  overall_budget: float | None = None
  allocated_budget: float = 0.0
  unallocated_budget: float = 0.0
  total_budget: float
  total_spent: float
  total_remaining: float
  uncategorized_spent: float
  days_remaining: int
  groups: list[BudgetGroupRecord]


class SyncSummaryRecord(BaseModel):
  accounts_imported: int = 0
  transactions_added: int = 0
  transactions_updated: int = 0
  transactions_removed: int = 0
  status: str
  failure_reason: str | None = None


class ItemSyncResult(SyncSummaryRecord):
  item_id: str


class SyncTransactionsResult(BaseModel):
  items: list[ItemSyncResult]
  total_added: int
  total_updated: int
  total_removed: int


@dataclass(frozen=True)
class AgentDeps:
  api_base_url: str
  access_token: str
  categories: list[CategoryRecord]
  http_client: httpx.AsyncClient | None = field(default=None, repr=False, compare=False)
  api_client: "LedgerAPIClient | None" = field(default=None, repr=False, compare=False)

  def __post_init__(self) -> None:
    if self.api_client is None:
      from conversational_agent.client import LedgerAPIClient

      object.__setattr__(
        self,
        "api_client",
        LedgerAPIClient(
          base_url=self.api_base_url,
          access_token=self.access_token,
          http_client=self.http_client,
        ),
      )

  @property
  def api(self) -> "LedgerAPIClient":
    if self.api_client is None:
      raise RuntimeError("AgentDeps.api_client was not initialized")
    return self.api_client
