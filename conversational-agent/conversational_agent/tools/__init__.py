"""Agent tools – one intent-oriented tool per file, registered via register_all_tools()."""

from typing import Any

from pydantic_ai import Agent

from conversational_agent.models import AgentDeps
from conversational_agent.tools.create_category import create_category
from conversational_agent.tools.delete_expense import delete_expense
from conversational_agent.tools.log_expense import log_expense
from conversational_agent.tools.lookup_accounts import lookup_accounts
from conversational_agent.tools.lookup_budgets import lookup_budgets
from conversational_agent.tools.lookup_healing_proposals import lookup_healing_proposals
from conversational_agent.tools.lookup_net_worth import lookup_net_worth
from conversational_agent.tools.lookup_spending import lookup_spending
from conversational_agent.tools.manage_budget import manage_budget
from conversational_agent.tools.manage_healing_proposal import manage_healing_proposal
from conversational_agent.tools.save_healing_preference import save_healing_preference
from conversational_agent.tools.sync_bank_transactions import sync_bank_transactions
from conversational_agent.tools.update_budget_rule import update_budget_rule
from conversational_agent.tools.update_expense import update_expense

__all__ = [
  "create_category",
  "delete_expense",
  "log_expense",
  "lookup_accounts",
  "lookup_budgets",
  "lookup_healing_proposals",
  "lookup_net_worth",
  "lookup_spending",
  "manage_budget",
  "manage_healing_proposal",
  "register_all_tools",
  "save_healing_preference",
  "sync_bank_transactions",
  "update_budget_rule",
  "update_expense",
]

ALL_TOOLS = (
  lookup_spending,
  lookup_accounts,
  lookup_net_worth,
  lookup_budgets,
  lookup_healing_proposals,
  manage_budget,
  manage_healing_proposal,
  save_healing_preference,
  update_budget_rule,
  create_category,
  log_expense,
  update_expense,
  delete_expense,
  sync_bank_transactions,
)


def register_all_tools(agent: Agent[AgentDeps, Any]) -> None:
  """Register every tool function with the given pydantic-ai Agent."""
  for tool_fn in ALL_TOOLS:
    agent.tool(tool_fn)
