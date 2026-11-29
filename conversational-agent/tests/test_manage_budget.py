"""Unit tests for manage_budget tool."""

import json
import time
import unittest

import httpx
from pydantic_ai import ModelRetry, RunContext

from conversational_agent.client import _category_cache, close_http_client
from conversational_agent.models import (
  AgentDeps,
  BudgetRecord,
  CategoryRecord,
  DeleteResultRecord,
  OverallBudgetRecord,
)
from conversational_agent.tools.manage_budget import manage_budget


def _make_ctx(handler, categories: list[CategoryRecord]) -> RunContext[AgentDeps]:
  client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
  deps = AgentDeps(
    api_base_url="http://mock-api",
    access_token="test-token",
    categories=list(categories),
    http_client=client,
  )
  return RunContext(deps=deps, model=None, usage=None, prompt=None)


class TestManageBudget(unittest.IsolatedAsyncioTestCase):
  def setUp(self):
    _category_cache.clear()
    self.categories = [
      CategoryRecord(categoryid=1, parent_categoryid=None, name="Food & Dining"),
      CategoryRecord(categoryid=2, parent_categoryid=1, name="Groceries"),
    ]

  async def asyncTearDown(self):
    _category_cache.clear()
    await close_http_client()

  async def test_invalid_inputs_raise_model_retry(self):
    ctx = _make_ctx(lambda _req: httpx.Response(500), self.categories)
    try:
      with self.assertRaises(ModelRetry):
        await manage_budget(ctx, action="set_category", category_name="Groceries", amount=0)
      with self.assertRaises(ModelRetry):
        await manage_budget(ctx, action="set_category", category_name="Groceries", amount=-25.0)
      with self.assertRaises(ModelRetry):
        await manage_budget(ctx, action="set_category", category_name="   ", amount=100.0)
      with self.assertRaises(ModelRetry):
        await manage_budget(ctx, action="set_overall", amount=0)
      with self.assertRaises(ModelRetry):
        await manage_budget(ctx, action="delete_category", category_name="")
    finally:
      await ctx.deps.api._http_client.aclose()

  async def test_set_category_existing_and_brand_new_category(self):
    _category_cache["test-token"] = (time.time(), list(self.categories))
    recorded_payloads: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
      payload = json.loads(request.content.decode())
      recorded_payloads.append(payload)
      if payload.get("categoryid") == 2:
        return httpx.Response(
          200,
          json={
            "budgetid": 42,
            "categoryid": 2,
            "parent_categoryid": 1,
            "name": "Groceries",
            "icon": "cart",
            "amount": 250.0,
            "spent": 0.0,
            "remaining": 250.0,
          },
        )
      return httpx.Response(
        200,
        json={
          "budgetid": 99,
          "categoryid": 10,
          "parent_categoryid": None,
          "name": "Boba",
          "icon": "category",
          "amount": 50.0,
          "spent": 0.0,
          "remaining": 50.0,
        },
      )

    ctx = _make_ctx(handler, self.categories)
    try:
      existing = await manage_budget(
        ctx, action="set_category", category_name="groceries", amount=250.0
      )
      self.assertIsInstance(existing, BudgetRecord)
      self.assertEqual(existing.budgetid, 42)
      self.assertEqual(
        recorded_payloads[0],
        {
          "amount": 250.0,
          "category_name": "Groceries",
          "create_category_if_missing": True,
          "categoryid": 2,
        },
      )

      created = await manage_budget(
        ctx, action="set_category", category_name="Boba", amount=50.0
      )
      self.assertEqual(created.categoryid, 10)
      self.assertIn("Boba", [c.name for c in ctx.deps.categories])
      _, cached_cats = _category_cache["test-token"]
      self.assertIn("Boba", [c.name for c in cached_cats])
    finally:
      await ctx.deps.api._http_client.aclose()

  async def test_delete_category_resolves_budget_id_and_guards_unbudgeted(self):
    calls: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
      calls.append((request.method, request.url.path))
      if request.method == "GET" and request.url.path == "/budgets":
        return httpx.Response(
          200,
          json={
            "month": "2026-11-01",
            "overall_budget": 2000.0,
            "allocated_budget": 500.0,
            "unallocated_budget": 1500.0,
            "total_budget": 500.0,
            "total_spent": 180.0,
            "total_remaining": 320.0,
            "uncategorized_spent": 0.0,
            "days_remaining": 2,
            "groups": [
              {
                "id": 1,
                "budgetid": 15,
                "name": "Food & Dining",
                "icon": "restaurant",
                "spent": 180.0,
                "limit": 500.0,
                "children": [
                  {
                    "id": 2,
                    "budgetid": 0,
                    "name": "Groceries",
                    "icon": "cart",
                    "spent": 120.0,
                    "limit": 0.0,
                  }
                ],
              },
              {
                "id": 3,
                "budgetid": None,
                "name": "Shopping",
                "icon": "bag",
                "spent": 40.0,
                "limit": 0.0,
                "children": [],
              },
            ],
          },
        )
      if request.method == "DELETE" and request.url.path == "/budgets/15":
        return httpx.Response(200, json={"message": "Budget deleted successfully"})
      raise AssertionError(f"Unexpected {request.method} {request.url.path}")

    ctx = _make_ctx(handler, self.categories)
    try:
      with self.assertRaises(ModelRetry) as cm_sub:
        await manage_budget(ctx, action="delete_category", category_name="Groceries")
      self.assertIn("subcategory", str(cm_sub.exception))

      with self.assertRaises(ModelRetry) as cm_none:
        await manage_budget(ctx, action="delete_category", category_name="Shopping")
      self.assertIn("does not have an active monthly budget", str(cm_none.exception))

      deleted = await manage_budget(
        ctx, action="delete_category", category_name="food & dining"
      )
      self.assertIsInstance(deleted, DeleteResultRecord)
      self.assertIn(("DELETE", "/budgets/15"), calls)
    finally:
      await ctx.deps.api._http_client.aclose()

  async def test_set_and_clear_overall_budget(self):
    seen_payloads: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
      payload = json.loads(request.content.decode())
      seen_payloads.append(payload)
      return httpx.Response(200, json={"monthly_budget": payload["amount"]})

    ctx = _make_ctx(handler, self.categories)
    try:
      set_res = await manage_budget(ctx, action="set_overall", amount=3250.5)
      self.assertIsInstance(set_res, OverallBudgetRecord)
      self.assertEqual(set_res.monthly_budget, 3250.5)

      clear_res = await manage_budget(ctx, action="clear_overall")
      self.assertIsNone(clear_res.monthly_budget)
      self.assertEqual(seen_payloads, [{"amount": 3250.5}, {"amount": None}])
    finally:
      await ctx.deps.api._http_client.aclose()

  async def test_backend_422_raises_model_retry(self):
    def handler(_request: httpx.Request) -> httpx.Response:
      return httpx.Response(
        422,
        json={"detail": "Subcategory budgets would exceed the parent budget"},
      )

    ctx = _make_ctx(handler, self.categories)
    try:
      with self.assertRaises(ModelRetry) as cm:
        await manage_budget(
          ctx, action="set_category", category_name="Groceries", amount=25000.0
        )
      self.assertIn("Subcategory budgets would exceed the parent budget", str(cm.exception))
    finally:
      await ctx.deps.api._http_client.aclose()


if __name__ == "__main__":
  unittest.main()
