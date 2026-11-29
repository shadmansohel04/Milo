"""Tool: apply, customize, dismiss, or revert a self-healing budget proposal."""

from typing import Any, Literal

from pydantic import BaseModel, TypeAdapter
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.models import AgentDeps, HealingProposalRecord
from conversational_agent.tools._helpers import require_known_category

__all__ = ["CustomTransferSplit", "manage_healing_proposal"]

_HEALING_PROPOSAL_ADAPTER = TypeAdapter(HealingProposalRecord)


class CustomTransferSplit(BaseModel):
  """Optional user-negotiated donor transfer override when applying a proposal."""

  from_category_name: str | None = None
  amount: float


async def manage_healing_proposal(
  ctx: RunContext[AgentDeps],
  proposal_id: int,
  action: Literal["apply", "dismiss", "revert"],
  custom_transfers: list[CustomTransferSplit] | None = None,
  reason: str | None = None,
) -> HealingProposalRecord:
  """Apply (optionally with custom donor splits), dismiss, or revert a healing proposal.

  Rules:
    - Confirm the exact category transfers and dollar amounts with the user before calling `apply` or `revert`.
    - For `custom_transfers`, use `from_category_name=None` (or `'Unallocated Budget'`) to pull from unallocated monthly budget, or a top-level category name.
    - Pass `reason` when dismissing or reverting so Milo remembers why the user rejected a donor.
  """
  if proposal_id <= 0:
    raise ModelRetry("proposal_id must be a positive integer.")

  if action == "apply":
    payload: dict[str, Any] | None = None
    if custom_transfers is not None:
      if not custom_transfers:
        raise ModelRetry("custom_transfers cannot be an empty list when provided.")
      resolved: list[dict[str, Any]] = []
      for item in custom_transfers:
        amt = round(item.amount, 2)
        if amt <= 0:
          raise ModelRetry("Every custom transfer amount must be greater than 0.")
        name = (item.from_category_name or "").strip()
        if not name or name.lower() in {"unallocated", "unallocated budget"}:
          resolved.append({"from_categoryid": None, "amount": amt})
        else:
          matched = require_known_category(ctx.deps.categories, name)
          if matched.parent_categoryid is not None:
            raise ModelRetry(
              f"'{matched.name}' is a subcategory; transfers must come from top-level budgeted categories."
            )
          resolved.append({"from_categoryid": matched.categoryid, "amount": amt})
      payload = {"transfers": resolved}

    return await ctx.deps.api.post(
      f"/budgets/healing/proposals/{proposal_id}/apply",
      _HEALING_PROPOSAL_ADAPTER,
      json=payload,
    )

  if action == "dismiss":
    body = {"reason": reason.strip()} if reason and reason.strip() else None
    return await ctx.deps.api.post(
      f"/budgets/healing/proposals/{proposal_id}/dismiss",
      _HEALING_PROPOSAL_ADAPTER,
      json=body,
    )

  if action == "revert":
    body = {"reason": reason.strip()} if reason and reason.strip() else None
    return await ctx.deps.api.post(
      f"/budgets/healing/proposals/{proposal_id}/revert",
      _HEALING_PROPOSAL_ADAPTER,
      json=body,
    )

  raise ModelRetry("Invalid action. Use 'apply', 'dismiss', or 'revert'.")
