"""Async task orchestration helpers for concurrent voice pipelines."""

import asyncio
from collections.abc import Coroutine
from typing import Any


async def cancel_and_drain(tasks: list[asyncio.Task[Any]]) -> None:
  """Cancel any unfinished tasks and await all of them cleanly."""
  for task in tasks:
    if not task.done():
      task.cancel()
  await asyncio.gather(*tasks, return_exceptions=True)


async def run_until_first_completed(*coros: Coroutine[Any, Any, Any]) -> None:
  """Run coroutines concurrently until any one exits, then cancel and drain the rest."""
  tasks = [asyncio.create_task(coro) for coro in coros]
  try:
    _, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    await cancel_and_drain(list(pending))
  except asyncio.CancelledError:
    pass
  finally:
    await cancel_and_drain(tasks)
