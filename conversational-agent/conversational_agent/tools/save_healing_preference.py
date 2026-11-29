"""Tool: persist explicit user self-healing donor preferences from chat or voice."""

from typing import Any

from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.models import AgentDeps, HealingPreferenceRecord
from conversational_agent.tools._helpers import require_known_category

__all__ = ["save_healing_preference"]

_PREFERENCE_ADAPTER = TypeAdapter(HealingPreferenceRecord)


async def save_healing_preference(
  ctx: RunContext[AgentDeps],
  note: str,
  preferred_category_name: str | None = None,
  avoid_category_name: str | None = None,
) -> HealingPreferenceRecord:
  """Save a standing budget reallocation preference stated by the user.

  Args:
    note: Concise natural-language summary (e.g. 'Never pull from Travel; prefer General Merchandise').
    preferred_category_name: Optional top-level category the user prefers pulling surplus from.
    avoid_category_name: Optional top-level category the user wants healing to avoid pulling from.
  """
  cleaned = (note or "").strip()
  if not cleaned:
    raise ModelRetry("A non-empty preference note is required.")

  payload: dict[str, Any] = {"note": cleaned}
  if preferred_category_name and preferred_category_name.strip():
    cat = require_known_category(ctx.deps.categories, preferred_category_name.strip())
    if cat.parent_categoryid is not None:
      raise ModelRetry(
        f"'{cat.name}' is a subcategory; specify its top-level category."
      )
    payload["preferred_categoryid"] = cat.categoryid
  if avoid_category_name and avoid_category_name.strip():
    cat = require_known_category(ctx.deps.categories, avoid_category_name.strip())
    if cat.parent_categoryid is not None:
      raise ModelRetry(
        f"'{cat.name}' is a subcategory; specify its top-level category."
      )
    payload["avoid_categoryid"] = cat.categoryid

  return await ctx.deps.api.post(
    "/budgets/healing/preferences",
    _PREFERENCE_ADAPTER,
    json=payload,
  )
