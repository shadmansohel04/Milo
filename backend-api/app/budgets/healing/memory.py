"""Implicit preference learning log and distilled memory builder."""

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.budgets.models import ReallocationFeedback, UserPreferenceMemory
from app.category.models import Category


@dataclass(frozen=True)
class PreferenceContext:
	category_weights: dict[int, float] = field(default_factory=dict)
	donor_avoid_ids: set[int] = field(default_factory=set)
	donor_prefer_ids: set[int] = field(default_factory=set)
	recently_penalized_ids: set[int] = field(default_factory=set)
	preference_summary: str = ""
	recent_notes: list[str] = field(default_factory=list)


_EVENT_WEIGHT_DELTAS: dict[str, tuple[float, float]] = {
	# (rejected_donor_delta, preferred_donor_delta)
	"approved_as_is": (0.0, 0.20),
	"approved_custom_split": (-0.35, 0.35),
	"dismissed": (-0.30, 0.0),
	"reverted_manual": (-0.40, 0.0),
	"reverted_auto_heal": (-0.60, 0.0),
	"rule_changed": (-1.00, 0.50),
	"chat_preference": (-0.80, 0.60),
}


async def record_feedback_event(
	db: AsyncSession,
	user_id: int,
	*,
	event_type: str,
	proposal_id: int | None = None,
	target_categoryid: int | None = None,
	target_category_userid: int | None = None,
	rejected_donor_categoryid: int | None = None,
	rejected_donor_category_userid: int | None = None,
	preferred_donor_categoryid: int | None = None,
	preferred_donor_category_userid: int | None = None,
	amount: Decimal | None = None,
	natural_language_note: str | None = None,
	signal_payload: dict[str, Any] | None = None,
	rebuild_memory: bool = True,
) -> None:
	"""Persist a passive or explicit user preference signal and update preference memory."""
	if not isinstance(db, AsyncSession):
		return

	row = ReallocationFeedback(
		userid=user_id,
		proposal_id=proposal_id,
		event_type=event_type,
		target_categoryid=target_categoryid,
		target_category_userid=target_category_userid,
		rejected_donor_categoryid=rejected_donor_categoryid,
		rejected_donor_category_userid=rejected_donor_category_userid,
		preferred_donor_categoryid=preferred_donor_categoryid,
		preferred_donor_category_userid=preferred_donor_category_userid,
		amount=amount,
		natural_language_note=natural_language_note,
		signal_payload=signal_payload or {},
	)
	db.add(row)
	await db.flush()
	if rebuild_memory:
		await rebuild_user_preference_memory(db, user_id)


async def rebuild_user_preference_memory(
	db: AsyncSession, user_id: int
) -> UserPreferenceMemory | None:
	"""Aggregate recent feedback events into compact preference weights & summary text."""
	if not isinstance(db, AsyncSession):
		return None

	events = list(
		(
			await db.scalars(
				select(ReallocationFeedback)
				.where(ReallocationFeedback.userid == user_id)
				.order_by(ReallocationFeedback.created_at.desc(), ReallocationFeedback.id.desc())
				.limit(50)
			)
		).all()
	)
	categories = {
		int(c.categoryid): c.name
		for c in (
			await db.scalars(
				select(Category).where(Category.userid.in_((0, user_id)))
			)
		).all()
	}

	weights: dict[int, float] = {}
	notes: list[str] = []
	# Process oldest -> newest so newer signals carry full effect with simple decay.
	for idx, ev in enumerate(reversed(events)):
		rej_delta, pref_delta = _EVENT_WEIGHT_DELTAS.get(ev.event_type, (0.0, 0.0))
		if ev.rejected_donor_categoryid is not None and rej_delta != 0.0:
			cid = int(ev.rejected_donor_categoryid)
			weights[cid] = round(max(-1.0, min(1.0, weights.get(cid, 0.0) + rej_delta)), 3)
		if ev.preferred_donor_categoryid is not None and pref_delta != 0.0:
			cid = int(ev.preferred_donor_categoryid)
			weights[cid] = round(max(-1.0, min(1.0, weights.get(cid, 0.0) + pref_delta)), 3)
		if ev.natural_language_note and ev.natural_language_note.strip():
			notes.append(ev.natural_language_note.strip())

	avoid_ids = sorted(cid for cid, w in weights.items() if w <= -0.35)
	prefer_ids = sorted(cid for cid, w in weights.items() if w >= 0.30)

	summary_parts: list[str] = []
	if prefer_ids:
		prefer_names = ", ".join(categories.get(cid, f"Category {cid}") for cid in prefer_ids[:4])
		summary_parts.append(f"User prefers pulling surplus from: {prefer_names}.")
	if avoid_ids:
		avoid_names = ", ".join(categories.get(cid, f"Category {cid}") for cid in avoid_ids[:4])
		summary_parts.append(f"User avoids pulling from: {avoid_names}.")
	if notes:
		latest_notes = "; ".join(dict.fromkeys(reversed(notes[-3:])))
		summary_parts.append(f"Recent feedback notes: {latest_notes}.")
	summary = " ".join(summary_parts)

	weights_json = {str(k): v for k, v in weights.items()}
	stmt = pg_insert(UserPreferenceMemory).values(
		userid=user_id,
		category_weights=weights_json,
		donor_avoid_ids=avoid_ids,
		donor_prefer_ids=prefer_ids,
		preference_summary=summary,
		feedback_count=len(events),
	)
	stmt = stmt.on_conflict_do_update(
		index_elements=[UserPreferenceMemory.userid],
		set_={
			"category_weights": stmt.excluded.category_weights,
			"donor_avoid_ids": stmt.excluded.donor_avoid_ids,
			"donor_prefer_ids": stmt.excluded.donor_prefer_ids,
			"preference_summary": stmt.excluded.preference_summary,
			"feedback_count": stmt.excluded.feedback_count,
			"updated_at": func.now(),
		},
	)
	await db.execute(stmt)
	await db.flush()
	return await db.get(UserPreferenceMemory, user_id)


async def get_user_preference_context(
	db: AsyncSession, user_id: int
) -> PreferenceContext:
	"""Load distilled preference memory + 30-day penalized donor IDs."""
	if not isinstance(db, AsyncSession):
		return PreferenceContext()

	mem = await db.get(UserPreferenceMemory, user_id)
	cutoff = datetime.now(timezone.utc) - timedelta(days=30)
	recent_rows = list(
		(
			await db.scalars(
				select(ReallocationFeedback)
				.where(
					ReallocationFeedback.userid == user_id,
					ReallocationFeedback.created_at >= cutoff,
				)
				.order_by(ReallocationFeedback.created_at.desc())
				.limit(20)
			)
		).all()
	)

	recently_penalized: set[int] = set()
	recent_notes: list[str] = []
	for row in recent_rows:
		if row.event_type in {"dismissed", "reverted_auto_heal", "reverted_manual"}:
			if row.rejected_donor_categoryid is not None:
				recently_penalized.add(int(row.rejected_donor_categoryid))
		if row.natural_language_note and row.natural_language_note.strip():
			recent_notes.append(row.natural_language_note.strip())

	if mem is None:
		return PreferenceContext(
			recently_penalized_ids=recently_penalized,
			recent_notes=recent_notes[:5],
		)

	return PreferenceContext(
		category_weights={int(k): float(v) for k, v in (mem.category_weights or {}).items()},
		donor_avoid_ids={int(x) for x in (mem.donor_avoid_ids or [])},
		donor_prefer_ids={int(x) for x in (mem.donor_prefer_ids or [])},
		recently_penalized_ids=recently_penalized,
		preference_summary=str(mem.preference_summary or ""),
		recent_notes=recent_notes[:5],
	)
