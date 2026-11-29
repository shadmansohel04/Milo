"""Centralized HTTP client, error mapping, and category cache for LedgerAI backend calls."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import logging
import time
from typing import Any, TypeVar

import httpx
from pydantic import TypeAdapter, ValidationError
from pydantic_ai import ModelRetry, ToolFailed

from conversational_agent.models import CategoryRecord

logger = logging.getLogger("conversational_agent.client")

T = TypeVar("T")

_raw_AsyncClient = httpx.AsyncClient
_shared_http_client: httpx.AsyncClient | None = None

DEFAULT_TIMEOUT = httpx.Timeout(10.0, connect=5.0)
CATEGORY_CACHE_TTL_SECONDS = 300  # 5-minute in-memory cache
_category_cache: dict[str, tuple[float, list[CategoryRecord]]] = {}
_CATEGORY_LIST_ADAPTER = TypeAdapter(list[CategoryRecord])

__all__ = [
  "CATEGORY_CACHE_TTL_SECONDS",
  "LedgerAPIClient",
  "_category_cache",
  "close_http_client",
  "get_cached_categories",
  "get_http_client",
  "upsert_cached_category",
]


def get_http_client() -> httpx.AsyncClient:
  """Return a persistent pooled httpx.AsyncClient for backend API requests."""
  global _shared_http_client
  if _shared_http_client is None or _shared_http_client.is_closed:
    _shared_http_client = _raw_AsyncClient(timeout=DEFAULT_TIMEOUT)
  return _shared_http_client


async def close_http_client() -> None:
  """Close the shared httpx.AsyncClient if open."""
  global _shared_http_client
  if _shared_http_client is not None and not _shared_http_client.is_closed:
    await _shared_http_client.aclose()
    _shared_http_client = None


@asynccontextmanager
async def resolve_http_client(
  explicit_client: httpx.AsyncClient | None = None,
) -> AsyncIterator[httpx.AsyncClient]:
  """Yield an injected, mocked, or shared pooled httpx.AsyncClient."""
  if explicit_client is not None:
    yield explicit_client
    return

  if httpx.AsyncClient is not _raw_AsyncClient:
    candidate = httpx.AsyncClient(timeout=DEFAULT_TIMEOUT)
    if hasattr(candidate, "__aenter__"):
      async with candidate as active_client:
        yield active_client
    else:
      yield candidate
  else:
    yield get_http_client()


def _extract_error_detail(response: httpx.Response) -> str:
  """Extract a readable error message from a FastAPI error response."""
  try:
    payload = response.json()
  except Exception:
    text = response.text.strip()
    return text or f"HTTP {response.status_code}"

  if isinstance(payload, dict) and "detail" in payload:
    detail = payload["detail"]
    if isinstance(detail, list):
      messages = [
        item.get("msg", str(item)) if isinstance(item, dict) else str(item)
        for item in detail
      ]
      return "; ".join(messages) or f"HTTP {response.status_code}"
    return str(detail)

  return str(payload)


class LedgerAPIClient:
  """Typed HTTP client for calling LedgerAI backend-api endpoints from agent tools."""

  def __init__(
    self,
    base_url: str,
    access_token: str,
    http_client: httpx.AsyncClient | None = None,
  ) -> None:
    self.base_url = base_url.rstrip("/")
    self.access_token = access_token
    self._http_client = http_client

  @property
  def _headers(self) -> dict[str, str]:
    return {"Authorization": f"Bearer {self.access_token}"}

  async def _send(
    self,
    method: str,
    path: str,
    *,
    params: dict[str, Any] | None = None,
    json: Any = None,
  ) -> Any:
    url = f"{self.base_url}{path}"
    try:
      async with resolve_http_client(self._http_client) as client:
        if method == "GET":
          response = await client.get(url, headers=self._headers, params=params)
        elif method == "POST":
          response = await client.post(url, headers=self._headers, params=params, json=json)
        elif method == "PUT":
          response = await client.put(url, headers=self._headers, json=json)
        elif method == "PATCH":
          response = await client.patch(url, headers=self._headers, json=json)
        elif method == "DELETE":
          response = await client.delete(url, headers=self._headers)
        else:
          response = await client.request(
            method, url, headers=self._headers, params=params, json=json
          )
    except httpx.TimeoutException as exc:
      logger.warning("Backend API timeout calling %s %s: %s", method, path, exc)
      raise ToolFailed(
        "The LedgerAI backend service timed out. Please try again in a moment."
      ) from exc
    except httpx.RequestError as exc:
      logger.warning("Backend API connection error calling %s %s: %s", method, path, exc)
      raise ToolFailed(
        "Unable to reach the LedgerAI backend service right now."
      ) from exc

    if response.status_code in (401, 403):
      raise ToolFailed(
        "Your LedgerAI session is unauthorized or has expired. Please sign in again."
      )

    if 400 <= response.status_code < 500:
      detail = _extract_error_detail(response)
      raise ModelRetry(f"Backend rejected the request ({response.status_code}): {detail}")

    if response.is_error:
      detail = _extract_error_detail(response)
      logger.error("Backend API 5xx on %s %s (%d): %s", method, path, response.status_code, detail)
      raise ToolFailed(
        f"LedgerAI backend returned an error ({response.status_code}): {detail}"
      )

    try:
      return response.json()
    except ValueError as exc:
      logger.error("Invalid JSON from %s %s: %s", method, path, exc)
      raise ToolFailed("LedgerAI backend returned an unexpected non-JSON response.") from exc

  async def _request_validated(
    self,
    method: str,
    path: str,
    adapter: TypeAdapter[T],
    *,
    params: dict[str, Any] | None = None,
    json: Any = None,
  ) -> T:
    """Execute an HTTP request and validate the JSON response against adapter."""
    data = await self._send(method, path, params=params, json=json)
    try:
      return adapter.validate_python(data)
    except ValidationError as exc:
      logger.error("Response validation failed for %s %s: %s", method, path, exc)
      raise ToolFailed("LedgerAI backend returned data in an unexpected format.") from exc

  async def get(
    self,
    path: str,
    adapter: TypeAdapter[T],
    *,
    params: dict[str, Any] | None = None,
  ) -> T:
    """Execute a GET request and validate the JSON response against adapter."""
    return await self._request_validated("GET", path, adapter, params=params)

  async def post(
    self,
    path: str,
    adapter: TypeAdapter[T],
    *,
    params: dict[str, Any] | None = None,
    json: Any = None,
  ) -> T:
    """Execute a POST request and validate the JSON response against adapter."""
    return await self._request_validated("POST", path, adapter, params=params, json=json)

  async def put(
    self,
    path: str,
    adapter: TypeAdapter[T],
    *,
    json: Any = None,
  ) -> T:
    """Execute a PUT request and validate the JSON response against adapter."""
    return await self._request_validated("PUT", path, adapter, json=json)

  async def patch(
    self,
    path: str,
    adapter: TypeAdapter[T],
    *,
    json: Any = None,
  ) -> T:
    """Execute a PATCH request and validate the JSON response against adapter."""
    return await self._request_validated("PATCH", path, adapter, json=json)

  async def delete(
    self,
    path: str,
    adapter: TypeAdapter[T],
  ) -> T:
    """Execute a DELETE request and validate the JSON response against adapter."""
    return await self._request_validated("DELETE", path, adapter)

  async def fetch_categories(self) -> list[CategoryRecord]:
    """Fetch user categories from /categories with 404 fallback to /expenses/categories."""
    async with resolve_http_client(self._http_client) as client:
      response = await client.get(f"{self.base_url}/categories", headers=self._headers)
      if response.status_code == 404:
        response = await client.get(
          f"{self.base_url}/expenses/categories", headers=self._headers
        )
      response.raise_for_status()
      return _CATEGORY_LIST_ADAPTER.validate_python(response.json())


def _evict_expired_categories(now: float) -> None:
  if len(_category_cache) > 200:
    expired = [
      k for k, (cached_at, _) in _category_cache.items()
      if now - cached_at >= CATEGORY_CACHE_TTL_SECONDS
    ]
    for key in expired:
      _category_cache.pop(key, None)


def upsert_cached_category(access_token: str, category: CategoryRecord) -> None:
  """Insert a newly created category into the user's non-expired cache entry."""
  cached = _category_cache.get(access_token)
  if not cached:
    return
  cached_at, categories = cached
  if time.time() - cached_at >= CATEGORY_CACHE_TTL_SECONDS:
    _category_cache.pop(access_token, None)
    return
  if category.categoryid not in {cat.categoryid for cat in categories}:
    _category_cache[access_token] = (cached_at, [*categories, category])


async def get_cached_categories(
  api_base_url: str,
  access_token: str,
  http_client: httpx.AsyncClient | None = None,
) -> tuple[list[CategoryRecord], float, bool]:
  """Return (categories, elapsed_ms, is_cache_hit) with a 5-minute per-token TTL cache."""
  now = time.time()
  cached = _category_cache.get(access_token)
  if cached:
    cached_time, cached_list = cached
    if now - cached_time < CATEGORY_CACHE_TTL_SECONDS:
      return list(cached_list), 0.0, True

  _evict_expired_categories(now)

  cat_start = time.perf_counter()
  categories: list[CategoryRecord] = []
  client = LedgerAPIClient(
    base_url=api_base_url,
    access_token=access_token,
    http_client=http_client,
  )
  try:
    categories = await client.fetch_categories()
    _category_cache[access_token] = (now, categories)
  except Exception as exc:
    logger.warning("Could not fetch categories: %s", exc)

  fetch_ms = (time.perf_counter() - cat_start) * 1000
  return list(categories), fetch_ms, False
