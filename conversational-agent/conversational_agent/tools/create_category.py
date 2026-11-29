"""Tool: create a custom spending category or subcategory."""

from typing import Any

from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.models import AgentDeps, CategoryRecord
from conversational_agent.tools._helpers import require_known_category, sync_new_category

__all__ = ["create_category"]

_CATEGORY_ADAPTER = TypeAdapter(CategoryRecord)


async def create_category(
  ctx: RunContext[AgentDeps],
  name: str,
  parent_category_name: str | None = None,
) -> CategoryRecord:
  """Create a new custom spending category or a 1-level subcategory under an existing top-level category.

  Args:
    name: Name for the new category or subcategory (e.g. 'Pet Care' or 'Boba').
    parent_category_name: Optional existing top-level parent category (e.g. 'Food & Dining').
  """
  clean_name = name.strip() if name else ""
  if not clean_name:
    raise ModelRetry("A non-empty category name must be provided.")
  if len(clean_name) > 100:
    raise ModelRetry("Category name must be 100 characters or fewer.")

  payload: dict[str, Any] = {"name": clean_name}

  if parent_category_name is not None and parent_category_name.strip():
    parent = require_known_category(ctx.deps.categories, parent_category_name)
    if parent.parent_categoryid is not None:
      raise ModelRetry(
        f"'{parent.name}' is already a subcategory; subcategories can only be created under top-level categories."
      )
    payload["parent_categoryid"] = parent.categoryid

  created = await ctx.deps.api.post("/categories", _CATEGORY_ADAPTER, json=payload)
  sync_new_category(ctx, created)
  return created
