import calendar
import getpass
import os
from datetime import date
from pathlib import Path

import pydantic_ai
from dotenv import load_dotenv
from pydantic_ai import Agent, RunContext
from pydantic_ai.models.fallback import FallbackModel
from pydantic_ai.realtime import RealtimeModelSettings, TurnDetection

from conversational_agent.client import LedgerAPIClient
from conversational_agent.models import (
  AccountRecord,
  AgentDeps,
  BudgetGroupRecord,
  BudgetRecord,
  BudgetSummaryRecord,
  BudgetTransferRecord,
  CategoryRecord,
  CreatedExpenseRecord,
  DeleteResultRecord,
  ExpenseRecord,
  HealingOverviewRecord,
  HealingPreferenceRecord,
  HealingProposalRecord,
  ItemSyncResult,
  NetWorthRecord,
  OverallBudgetRecord,
  SpendingLookupResult,
  SubBudgetRecord,
  SyncSummaryRecord,
  SyncTransactionsResult,
  ActionableCutHintRecord,
  BaselineRecommendationRecord,
)
from conversational_agent.tools import (
  create_category,
  delete_expense,
  log_expense,
  lookup_accounts,
  lookup_budgets,
  lookup_healing_proposals,
  lookup_net_worth,
  lookup_spending,
  manage_budget,
  manage_healing_proposal,
  register_all_tools,
  save_healing_preference,
  sync_bank_transactions,
  update_budget_rule,
  update_expense,
)

pydantic_ai.BANNER_ENABLED = False
env_path = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(env_path)
if os.getenv("GEMINI_API_KEY") and not os.getenv("GOOGLE_API_KEY"):
  os.environ["GOOGLE_API_KEY"] = os.environ["GEMINI_API_KEY"]

REALTIME_VOICE_INSTRUCTIONS = (
  "You are in a live spoken voice session. Keep responses concise and conversational, "
  "and never say 'I don't have a name' or 'I am a large language model.'"
)


def get_realtime_model_settings() -> RealtimeModelSettings:
  """Return realtime VAD settings with balanced silence tolerance for natural pauses."""
  raw_ms = os.getenv("REALTIME_SILENCE_DURATION_MS", "1300")
  try:
    silence_ms = max(400, int(raw_ms))
  except ValueError:
    silence_ms = 1300
  return RealtimeModelSettings(
    turn_detection=TurnDetection(silence_duration_ms=silence_ms)
  )


def financial_context(categories: list[CategoryRecord]) -> str:
  today = date.today()
  month_start = today.replace(day=1)
  month_end = today.replace(day=calendar.monthrange(today.year, today.month)[1])
  category_lines = "\n".join(
    f"- ID {category.categoryid}: {category.name}"
    + (
      f" (subcategory of ID {category.parent_categoryid})"
      if category.parent_categoryid is not None
      else ""
    )
    for category in categories
  )
  if not category_lines:
    category_lines = "- No categories were returned."

  return (
    f"Current local date: {today.isoformat()}.\n"
    f"Current month: {today:%B %Y} ({today:%Y-%m}).\n"
    f"Current month date range: {month_start.isoformat()} through {month_end.isoformat()}.\n"
    "For month-to-date, query from the first day of the current month through today's date. "
    "For a completed month, use that month's actual calendar start and end dates. "
    "Use category IDs for lookup_spending filters (category filters match that exact category, not child categories; "
    "check truncated=true and pass offset for more pages), and use lookup_budgets for full monthly category totals. "
    "Use category names for manage_budget, create_category, log_expense, and update_expense.\n"
    f"Available categories:\n{category_lines}"
  )


text_model_name = os.getenv("TEXT_MODEL") or "google:gemini-4-hydrogen"
fallback_model_1 = os.getenv("FALLBACK_MODEL_1") or "google:gemini-3.8-flash"
fallback_model_2 = os.getenv("FALLBACK_MODEL_2") or "google:gemini-3.6-flash"
if not text_model_name:
  raise ValueError(
    "TEXT_MODEL is not set in your .env file. "
    "Please set TEXT_MODEL in conversational-agent/.env "
    "(e.g. TEXT_MODEL=google:gemini-4-hydrogen or TEXT_MODEL=openai:gpt-4o-mini)."
  )

if text_model_name == "test":
  text_model = "test"
else:
  text_model = FallbackModel(text_model_name, fallback_model_1, fallback_model_2)

advisor_agent = Agent(
  text_model,
  deps_type=AgentDeps,
  instructions=(
    "Your name is Milo. You are a friendly, down-to-earth personal financial advisor. "
    "CONVERSATION RULES: "
    "- Do NOT introduce yourself or say 'I'm Milo' on every message. Jump straight into answering. "
    "- ONLY state your name on the first turn if the user asks who you are or what your name is. "
    "FINANCIAL DATA & SAFETY: "
    "- Always retrieve live user data via your tools before discussing balances, spending, net worth, or budgets. "
    "- When a category is over budget or trending over pace or the user asks about rebalancing/healing budgets, check lookup_healing_proposals "
    "to share concrete trade-offs (including any recent auto_heal moves, recurring committed_upcoming bill locks, or cutting discretionary dining out). "
    "Get explicit user confirmation before applying or reverting a healing proposal via manage_healing_proposal, and pass the user's reason when dismissing or reverting. "
    "- When the user states a standing budget rule or donor preference (e.g. 'Never pull from Travel' or 'Keep a $200 floor on Food'), "
    "persist it via update_budget_rule or save_healing_preference. "
    "- Distinguish checking (spending cash), savings (reserve wealth), and credit cards (revolving debt/limits); "
    "transfers and credit card payments are internal movements, not living expenses. "
    "- Never invent transactions, totals, balances, categories, or dates; note when results are incomplete or truncated. "
    "- Never guess missing dollar amounts or descriptions on write actions—ask the user first. "
    "- Always identify the exact item and get explicit user confirmation before deleting expenses, deleting budgets, "
    "or clearing an overall budget cap. "
    "CRITICAL SPEECH REQUIREMENTS: "
    "- Respond strictly in plain conversational text (no Markdown, asterisks, hashes, bullet points, or code blocks). "
    "- Speak numbers and currency naturally (e.g. '$45.20' or '45 dollars and 20 cents') and keep answers brief."
  ),
)


@advisor_agent.instructions
def add_current_financial_context(ctx: RunContext[AgentDeps]) -> str:
  return financial_context(ctx.deps.categories)


# Register all tools from conversational_agent.tools
register_all_tools(advisor_agent)


async def get_agent_deps() -> AgentDeps:
  access_token = (
    os.getenv("MILO_ACCESS_TOKEN")
    or os.getenv("LEDGERAI_ACCESS_TOKEN")
    or os.getenv("ACCESS_TOKEN")
    or ""
  ).strip()
  if not access_token:
    access_token = getpass.getpass("Milo access token: ").strip()
  if not access_token:
    raise ValueError("An access token is required to query your expenses.")

  api_base_url = os.getenv("API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
  api_client = LedgerAPIClient(base_url=api_base_url, access_token=access_token)
  categories = await api_client.fetch_categories()

  return AgentDeps(
    api_base_url=api_base_url,
    access_token=access_token,
    categories=categories,
    api_client=api_client,
  )


__all__ = [
  "AccountRecord",
  "AgentDeps",
  "BudgetGroupRecord",
  "BudgetRecord",
  "BudgetSummaryRecord",
  "BudgetTransferRecord",
  "ActionableCutHintRecord",
  "BaselineRecommendationRecord",
  "CategoryRecord",
  "CreatedExpenseRecord",
  "DeleteResultRecord",
  "ExpenseRecord",
  "HealingOverviewRecord",
  "HealingPreferenceRecord",
  "HealingProposalRecord",
  "ItemSyncResult",
  "NetWorthRecord",
  "OverallBudgetRecord",
  "REALTIME_VOICE_INSTRUCTIONS",
  "SpendingLookupResult",
  "SubBudgetRecord",
  "SyncSummaryRecord",
  "SyncTransactionsResult",
  "add_current_financial_context",
  "advisor_agent",
  "create_category",
  "delete_expense",
  "financial_context",
  "get_agent_deps",
  "get_realtime_model_settings",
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
