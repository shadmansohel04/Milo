import os
import time
from typing import Any

import jwt

# Nonce cache to prevent ticket replay attacks (jti -> expiry_timestamp)
_used_tickets: dict[str, float] = {}


def verify_and_consume_ticket(ticket: str) -> dict[str, Any]:
  """Verify the voice ticket cryptographically and mark it as consumed."""
  now = time.time()

  # Evict expired tickets from in-memory cache
  expired = [k for k, exp in _used_tickets.items() if exp < now]
  for k in expired:
    _used_tickets.pop(k, None)

  secret_key = os.getenv("JWT_SECRET_KEY")
  if not secret_key:
    raise ValueError("JWT_SECRET_KEY is not configured in conversational-agent environment.")

  algorithm = os.getenv("JWT_ALGORITHM", "HS256")
  try:
    payload = jwt.decode(ticket, secret_key, algorithms=[algorithm])
  except jwt.PyJWTError as e:
    raise ValueError(f"Invalid ticket: {e}") from e

  if payload.get("purpose") != "voice_session":
    raise ValueError("Invalid ticket purpose")

  ticket_id = payload.get("jti")
  if not ticket_id:
    raise ValueError("Missing ticket nonce (jti)")

  if ticket_id in _used_tickets:
    raise ValueError("Ticket has already been redeemed")

  # Store expiration to prevent reuse until it naturally expires
  exp = payload.get("exp", now + 60)
  _used_tickets[ticket_id] = float(exp)

  return payload
