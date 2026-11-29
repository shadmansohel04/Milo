"""Unit tests for Milo self-healing budget tools."""

import json
import os
import unittest

import httpx
from pydantic_ai import ModelRetry, RunContext
from pydantic_ai.models.test import TestModel
from pydantic_ai.usage import RunUsage

os.environ.setdefault("TEXT_MODEL", "test")
os.environ.setdefault("GEMINI_API_KEY", "fake-key")
os.environ.setdefault("GOOGLE_API_KEY", "fake-key")

from conversational_agent.agent import advisor_agent  # noqa: E402
from conversational_agent.models import AgentDeps, CategoryRecord  # noqa: E402
from conversational_agent.tools import (  # noqa: E402
  lookup_healing_proposals,
  manage_healing_proposal,
)
from conversational_agent.tools.manage_healing_proposal import (  # noqa: E402
  CustomTransferSplit,
)


def _make_ctx(handler) -> RunContext[AgentDeps]:
  http_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
  deps = AgentDeps(
    api_base_url="http://api.test",
    access_token="token-123",
    categories=[
      CategoryRecord(categoryid=2, name="Entertainment", userid=0),
      CategoryRecord(categoryid=3, name="Food And Drink", userid=0),
      CategoryRecord(categoryid=4, name="General Merchandise", userid=0),
      CategoryRecord(categoryid=30, parent_categoryid=3, name="Coffee", userid=7),
    ],
    http_client=http_client,
  )
  return RunContext(deps=deps, model=TestModel(), usage=RunUsage())


def _sample_proposal(status: str = "proposed") -> dict:
  return {
    "id": 12,
    "month": "2026-11-01",
    "target_categoryid": 2,
    "target_category_name": "Entertainment",
    "target_icon": "movie",
    "status": status,
    "deficit_snapshot": 100.0,
    "covered_amount": 100.0,
    "shortfall_amount": 0.0,
    "shock_type": "lump_sum",
    "coaching_text": "Move $100 from Food And Drink.",
    "trigger_merchants": ["Ticketmaster"],
    "actionable_cuts": [],
    "transfers": [],
    "created_at": "2026-11-19T12:00:00Z",
    "applied_at": "2026-11-19T12:05:00Z" if status == "applied" else None,
    "reverted_at": None,
  }


class HealingToolsTest(unittest.IsolatedAsyncioTestCase):
  def test_tools_registered_on_advisor_agent(self) -> None:
    tool_names = set(advisor_agent._function_toolset.tools.keys())
    self.assertIn("lookup_healing_proposals", tool_names)
    self.assertIn("manage_healing_proposal", tool_names)

  async def test_lookup_healing_proposals_get_and_refresh(self) -> None:
    seen: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
      seen.append((request.method, str(request.url)))
      return httpx.Response(
        200,
        json={
          "month": "2026-11-01",
          "proposals": [_sample_proposal("proposed")],
          "applied_proposals": [],
          "baseline_recommendations": [],
        },
      )

    ctx = _make_ctx(handler)
    try:
      overview = await lookup_healing_proposals(ctx)
      self.assertEqual(len(overview.proposals), 1)
      self.assertEqual(overview.proposals[0].target_category_name, "Entertainment")

      refreshed = await lookup_healing_proposals(ctx, refresh=True)
      self.assertEqual(len(refreshed.proposals), 1)
      self.assertEqual(seen[0][0], "GET")
      self.assertTrue(seen[0][1].endswith("/budgets/healing/proposals"))
      self.assertEqual(seen[1][0], "POST")
      self.assertTrue(seen[1][1].endswith("/budgets/healing/evaluate"))
    finally:
      if ctx.deps.http_client:
        await ctx.deps.http_client.aclose()

  async def test_manage_healing_proposal_custom_split_and_lifecycle(self) -> None:
    bodies: list[dict | None] = []
    paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
      paths.append(request.url.path)
      raw = request.content.decode("utf-8")
      bodies.append(json.loads(raw) if raw else None)
      status = "reverted" if request.url.path.endswith("/revert") else "applied"
      return httpx.Response(200, json=_sample_proposal(status))

    ctx = _make_ctx(handler)
    try:
      applied = await manage_healing_proposal(
        ctx,
        proposal_id=12,
        action="apply",
        custom_transfers=[
          CustomTransferSplit(from_category_name="General Merchandise", amount=60.0),
          CustomTransferSplit(from_category_name="Unallocated Budget", amount=40.0),
        ],
      )
      self.assertEqual(applied.status, "applied")
      self.assertEqual(
        bodies[0],
        {
          "transfers": [
            {"from_categoryid": 4, "amount": 60.0},
            {"from_categoryid": None, "amount": 40.0},
          ]
        },
      )

      reverted = await manage_healing_proposal(ctx, proposal_id=12, action="revert")
      self.assertEqual(reverted.status, "reverted")
      self.assertTrue(paths[1].endswith("/budgets/healing/proposals/12/revert"))
    finally:
      if ctx.deps.http_client:
        await ctx.deps.http_client.aclose()

  async def test_manage_healing_proposal_rejects_subcategory_split(self) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
      return httpx.Response(200, json=_sample_proposal())

    ctx = _make_ctx(handler)
    try:
      with self.assertRaises(ModelRetry):
        await manage_healing_proposal(
          ctx,
          proposal_id=12,
          action="apply",
          custom_transfers=[CustomTransferSplit(from_category_name="Coffee", amount=25.0)],
        )
    finally:
      if ctx.deps.http_client:
        await ctx.deps.http_client.aclose()


if __name__ == "__main__":
  unittest.main()
