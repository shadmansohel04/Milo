"""Shared validation and category-resolution helpers for agent tools."""

from typing import Literal

from pydantic_ai import ModelRetry, RunContext

from conversational_agent.client import upsert_cached_category
from conversational_agent.models import AgentDeps, CategoryRecord

__all__ = [
  "require_known_category",
  "resolve_category",
  "sync_new_category",
  "validate_expense_source",
]


def resolve_category(
  categories: list[CategoryRecord],
  category_name: str,
) -> CategoryRecord | None:
  """Match a category by name case-insensitively, preferring user-owned entries."""
  target = category_name.strip().lower()
  if not target:
    return None
  matches = [c for c in categories if c.name.strip().lower() == target]
  if not matches:
    return None
  return max(matches, key=lambda c: c.userid)


def require_known_category(
  categories: list[CategoryRecord],
  category_name: str,
) -> CategoryRecord:
  """Resolve a category name or raise ModelRetry with available options."""
  matched = resolve_category(categories, category_name)
  if matched is not None:
    return matched
  sample = ", ".join(c.name for c in categories[:15])
  suffix = f" Available categories include: {sample}." if sample else ""
  raise ModelRetry(
    f"Category '{category_name}' was not found.{suffix} "
    "Use an existing category name or create it first with create_category."
  )


def sync_new_category(ctx: RunContext[AgentDeps], category: CategoryRecord) -> None:
  """Add a newly created category to the active session and shared TTL cache."""
  if category.categoryid not in {cat.categoryid for cat in ctx.deps.categories}:
    ctx.deps.categories.append(category)
  upsert_cached_category(ctx.deps.access_token, category)


def validate_expense_source(source: str) -> Literal["manual", "plaid"]:
  """Validate and normalize expense source ('manual' or 'plaid')."""
  normalized = source.strip().lower()
  if normalized == "manual":
    return "manual"
  if normalized == "plaid":
    return "plaid"
  raise ModelRetry("Expense source must be 'manual' or 'plaid'.")
