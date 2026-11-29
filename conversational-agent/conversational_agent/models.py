"""Shared Pydantic models used across the agent and its tools."""

from dataclasses import dataclass, field
from datetime import date
from typing import TYPE_CHECKING

import httpx
from pydantic import BaseModel

if TYPE_CHECKING:
  from conversational_agent.client import LedgerAPIClient

__all__ = [
  "ExpenseRecord",
  "SpendingLookupResult",
  "AccountRecord",
  "NetWorthRecord",
  "CategoryRecord",
  "BudgetRecord",
  "SubBudgetRecord",
  "BudgetGroupRecord",
  "BudgetSummaryRecord",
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


class SpendingLookupResult(BaseModel):
  expenses: list[ExpenseRecord]
  count: int
  limit: int
  truncated: bool


class AccountRecord(BaseModel):
  account_id: str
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
  parent_categoryid: int | None
  name: str


class BudgetRecord(BaseModel):
  budgetid: int
  categoryid: int
  parent_categoryid: int | None = None
  name: str
  icon: str | None = None
  amount: float
  spent: float
  remaining: float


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
  children: list[SubBudgetRecord]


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
