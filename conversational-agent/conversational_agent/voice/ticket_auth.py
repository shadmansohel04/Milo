"""Single-use JWT ticket verification and replay protection for voice WebSockets."""

import heapq
import os
import time
from typing import Any

import jwt

# Nonce cache to prevent ticket replay attacks (jti -> expiry_timestamp)
_used_tickets: dict[str, float] = {}
_ticket_expiries: list[tuple[float, str]] = []


def _evict_expired_tickets(now: float) -> None:
  """Evict expired ticket nonces in amortized O(log N) time."""
  if not _used_tickets:
    _ticket_expiries.clear()
    return

  while _ticket_expiries and _ticket_expiries[0][0] < now:
    exp, ticket_id = heapq.heappop(_ticket_expiries)
    if _used_tickets.get(ticket_id) == exp:
      _used_tickets.pop(ticket_id, None)


def _decode_voice_ticket(ticket: str) -> dict[str, Any]:
  """Verify JWT signature/claims and validate voice_session purpose."""
  secret_key = os.getenv("JWT_SECRET_KEY")
  if not secret_key:
    raise ValueError("JWT_SECRET_KEY is not configured in conversational-agent environment.")

  algorithm = os.getenv("JWT_ALGORITHM", "HS256")
  try:
    payload = jwt.decode(ticket, secret_key, algorithms=[algorithm])
  except jwt.PyJWTError as err:
    raise ValueError(f"Invalid ticket: {err}") from err

  if payload.get("purpose") != "voice_session":
    raise ValueError("Invalid ticket purpose")

  return payload


def verify_and_consume_ticket(ticket: str) -> dict[str, Any]:
  """Verify the voice ticket cryptographically and mark it as consumed."""
  now = time.time()
  _evict_expired_tickets(now)

  payload = _decode_voice_ticket(ticket)
  ticket_id = payload.get("jti")
  if not ticket_id:
    raise ValueError("Missing ticket nonce (jti)")

  if ticket_id in _used_tickets:
    raise ValueError("Ticket has already been redeemed")

  exp = float(payload.get("exp", now + 60))
  _used_tickets[ticket_id] = exp
  heapq.heappush(_ticket_expiries, (exp, ticket_id))
  return payload
