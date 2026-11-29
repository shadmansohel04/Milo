"""Unit tests for LedgerAPIClient, lookup tools, and unified realtime instructions."""

from contextlib import asynccontextmanager
from datetime import date
import os
import unittest

import httpx
from pydantic import TypeAdapter
from pydantic_ai import ModelRetry, RunContext, ToolFailed
from pydantic_ai.models.test import TestModel
from pydantic_ai.realtime import RealtimeModel, RealtimeModelProfile
from starlette.testclient import TestClient

os.environ.setdefault("TEXT_MODEL", "test")
os.environ.setdefault("GEMINI_API_KEY", "fake-key")
os.environ.setdefault("GOOGLE_API_KEY", "fake-key")

from conversational_agent.agent import (  # noqa: E402
  REALTIME_VOICE_INSTRUCTIONS,
  advisor_agent,
)
from conversational_agent.client import (  # noqa: E402
  LedgerAPIClient,
  close_http_client,
  get_http_client,
)
from conversational_agent.server import app  # noqa: E402
from conversational_agent.models import (  # noqa: E402
  AccountRecord,
  AgentDeps,
  BudgetSummaryRecord,
  CategoryRecord,
  NetWorthRecord,
  SpendingLookupResult,
)
from conversational_agent.tools import (  # noqa: E402
  lookup_accounts,
  lookup_budgets,
  lookup_net_worth,
  lookup_spending,
)


def _make_ctx(handler) -> RunContext[AgentDeps]:
  http_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
  deps = AgentDeps(
    api_base_url="http://mock-api/",
    access_token="secret-jwt",
    categories=[
      CategoryRecord(categoryid=1, parent_categoryid=None, name="Food & Dining"),
      CategoryRecord(categoryid=2, parent_categoryid=1, name="Groceries"),
    ],
    http_client=http_client,
  )
  return RunContext(deps=deps, model=None, usage=None, prompt=None)


class _FakeRealtimeModel(RealtimeModel):
  def __init__(self) -> None:
    super().__init__(profile=RealtimeModelProfile(context_window=32000))

  @property
  def model_name(self) -> str:
    return "fake-realtime-model"

  @property
  def system(self) -> str:
    return "test"

  @asynccontextmanager
  async def connect(self, *, messages, model_settings, model_request_parameters):
    raise NotImplementedError
    yield  # pragma: no cover


class TestLedgerAPIClientAndTools(unittest.IsolatedAsyncioTestCase):
  async def asyncTearDown(self):
    await close_http_client()

  async def test_shared_http_client_pool_lifecycle(self):
    client_one = get_http_client()
    client_two = get_http_client()
    self.assertIs(client_one, client_two)
    self.assertFalse(client_one.is_closed)

    await close_http_client()
    self.assertTrue(client_one.is_closed)

    client_three = get_http_client()
    self.assertIsNot(client_three, client_one)

  async def test_client_error_mapping(self):
    async def run_with_response(response: httpx.Response):
      async def handler(_request: httpx.Request) -> httpx.Response:
        return response

      async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        api = LedgerAPIClient("http://mock-api/", "tok", http_client=client)
        return await api.get("/test", TypeAdapter(dict))

    with self.assertRaises(ModelRetry) as cm_422:
      await run_with_response(
        httpx.Response(422, json={"detail": [{"msg": "invalid month"}]})
      )
    self.assertIn("invalid month", str(cm_422.exception))

    with self.assertRaises(ToolFailed) as cm_401:
      await run_with_response(httpx.Response(401, json={"detail": "Expired"}))
    self.assertIn("unauthorized or has expired", str(cm_401.exception))

    with self.assertRaises(ToolFailed) as cm_500:
      await run_with_response(httpx.Response(500, json={"detail": "Database down"}))
    self.assertIn("Database down", str(cm_500.exception))

  async def test_client_timeout_and_connect_error_map_to_tool_failed(self):
    def timeout_handler(request: httpx.Request) -> httpx.Response:
      raise httpx.ReadTimeout("timed out", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(timeout_handler)) as client:
      api = LedgerAPIClient("http://mock-api", "tok", http_client=client)
      with self.assertRaises(ToolFailed) as cm:
        await api.get("/test", TypeAdapter(dict))
      self.assertIn("timed out", str(cm.exception))

    def connect_handler(request: httpx.Request) -> httpx.Response:
      raise httpx.ConnectError("connection refused", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(connect_handler)) as client:
      api = LedgerAPIClient("http://mock-api", "tok", http_client=client)
      with self.assertRaises(ToolFailed) as cm:
        await api.get("/test", TypeAdapter(dict))
      self.assertIn("Unable to reach", str(cm.exception))

  async def test_fetch_categories_falls_back_on_404(self):
    seen_paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
      seen_paths.append(request.url.path)
      self.assertEqual(request.headers.get("authorization"), "Bearer tok")
      if request.url.path == "/categories":
        return httpx.Response(404, json={"detail": "Not found"})
      return httpx.Response(
        200,
        json=[{"categoryid": 1, "parent_categoryid": None, "name": "Groceries"}],
      )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
      api = LedgerAPIClient("http://mock-api/", "tok", http_client=client)
      cats = await api.fetch_categories()

    self.assertEqual(seen_paths, ["/categories", "/expenses/categories"])
    self.assertEqual(len(cats), 1)
    self.assertEqual(cats[0].name, "Groceries")

  async def test_lookup_accounts_and_net_worth(self):
    def handler(request: httpx.Request) -> httpx.Response:
      self.assertEqual(request.headers.get("authorization"), "Bearer secret-jwt")
      if request.url.path == "/plaid/accounts":
        return httpx.Response(
          200,
          json=[
            {
              "account_id": "acc_1",
              "name": "Everyday Checking",
              "type": "depository",
              "subtype": "checking",
              "current_balance": 1250.5,
              "is_active": True,
            }
          ],
        )
      if request.url.path == "/plaid/accounts/net-worth":
        return httpx.Response(
          200,
          json={
            "net_worth": 5000.0,
            "total_assets": 6200.0,
            "total_liabilities": 1200.0,
            "depository_total": 6000.0,
            "credit_total": 1200.0,
            "manual_cash": 200.0,
            "currency": "USD",
            "account_count": 2,
          },
        )
      raise AssertionError(f"Unexpected path {request.url.path}")

    ctx = _make_ctx(handler)
    try:
      accounts = await lookup_accounts(ctx)
      self.assertEqual(len(accounts), 1)
      self.assertIsInstance(accounts[0], AccountRecord)
      self.assertEqual(accounts[0].current_balance, 1250.5)

      nw = await lookup_net_worth(ctx)
      self.assertIsInstance(nw, NetWorthRecord)
      self.assertEqual(nw.net_worth, 5000.0)
    finally:
      await ctx.deps.api._http_client.aclose()

  async def test_lookup_budgets_returns_typed_summary(self):
    seen_params: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
      seen_params.update(dict(request.url.params))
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
          "uncategorized_spent": 12.5,
          "days_remaining": 2,
          "groups": [
            {
              "id": 1,
              "budgetid": None,
              "name": "Food & Dining",
              "icon": "restaurant",
              "spent": 180.0,
              "limit": 500.0,
              "children": [
                {
                  "id": 2,
                  "budgetid": 9,
                  "name": "Groceries",
                  "icon": "cart",
                  "spent": 180.0,
                  "limit": 500.0,
                }
              ],
            }
          ],
        },
      )

    ctx = _make_ctx(handler)
    try:
      summary = await lookup_budgets(ctx, month=date(2026, 11, 15))
      self.assertIsInstance(summary, BudgetSummaryRecord)
      self.assertEqual(seen_params, {"month": "2026-11-15"})
      self.assertEqual(summary.groups[0].children[0].budgetid, 9)
      self.assertEqual(summary.total_remaining, 320.0)
    finally:
      await ctx.deps.api._http_client.aclose()

  async def test_lookup_spending_pagination_lookahead_and_validation(self):
    captured_params: list[dict[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
      captured_params.append(dict(request.url.params))
      rows = [
        {
          "source": "manual",
          "id": idx,
          "amount": 5.0,
          "spent_on": "2026-11-10",
          "merchant": "Blue Bottle",
          "description": "Coffee",
          "categoryid": 2,
        }
        for idx in range(1, 42)
      ]
      return httpx.Response(200, json=rows)

    ctx = _make_ctx(handler)
    try:
      with self.assertRaises(ModelRetry):
        await lookup_spending(
          ctx,
          start_date=date(2026, 11, 20),
          end_date=date(2026, 11, 10),
        )
      self.assertEqual(captured_params, [])

      res = await lookup_spending(
        ctx,
        start_date=date(2026, 11, 1),
        end_date=date(2026, 11, 29),
        categoryid=2,
        merchant="   ",
      )
      self.assertIsInstance(res, SpendingLookupResult)
      self.assertEqual(res.count, 40)
      self.assertEqual(res.limit, 40)
      self.assertTrue(res.truncated)
      self.assertEqual(len(res.expenses), 40)
      self.assertEqual(
        captured_params[0],
        {
          "start_date": "2026-11-01",
          "end_date": "2026-11-29",
          "categoryid": "2",
          "limit": "41",
        },
      )
    finally:
      await ctx.deps.api._http_client.aclose()

  async def test_realtime_session_includes_full_rules_and_single_financial_context(self):
    deps = AgentDeps(
      api_base_url="http://mock-api",
      access_token="secret-jwt",
      categories=[CategoryRecord(categoryid=2, parent_categoryid=None, name="Groceries")],
    )
    fake_model = _FakeRealtimeModel()

    async with advisor_agent._resolve_realtime_session(
      fake_model,
      deps=deps,
      instructions=REALTIME_VOICE_INSTRUCTIONS,
    ) as resolved:
      instructions = resolved.instructions or ""
      tool_names = {t.name for t in resolved.model_request_parameters.function_tools}

    self.assertEqual(
      tool_names,
      {
        "lookup_spending",
        "lookup_accounts",
        "lookup_net_worth",
        "lookup_budgets",
        "create_budget",
      },
    )
    self.assertIn("BUDGET RULES:", instructions)
    self.assertIn("lookup_net_worth", instructions)
    self.assertIn("live spoken voice session", instructions)
    self.assertEqual(instructions.count("Available categories:"), 1)

  async def test_advisor_agent_run_executes_tool_with_instructions(self):
    called_paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
      called_paths.append(request.url.path)
      return httpx.Response(
        200,
        json={
          "net_worth": 4200.0,
          "total_assets": 4500.0,
          "total_liabilities": 300.0,
          "depository_total": 4500.0,
          "credit_total": 300.0,
          "manual_cash": 0.0,
          "currency": "USD",
          "account_count": 2,
        },
      )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
      deps = AgentDeps(
        api_base_url="http://mock-api",
        access_token="secret-jwt",
        categories=[CategoryRecord(categoryid=2, parent_categoryid=None, name="Groceries")],
        http_client=client,
      )
      with advisor_agent.override(model=TestModel(call_tools=["lookup_net_worth"])):
        result = await advisor_agent.run("What is my net worth?", deps=deps)

    self.assertEqual(called_paths, ["/plaid/accounts/net-worth"])
    self.assertIn("lookup_net_worth", str(result.output))

  def test_server_lifespan_closes_http_client(self):
    pooled = get_http_client()
    self.assertFalse(pooled.is_closed)
    with TestClient(app) as client:
      resp = client.get("/health")
      self.assertEqual(resp.status_code, 200)
    self.assertTrue(pooled.is_closed)


if __name__ == "__main__":
  unittest.main()
