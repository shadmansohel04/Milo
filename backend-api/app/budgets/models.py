from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
	BigInteger,
	Boolean,
	Date,
	DateTime,
	ForeignKey,
	Integer,
	JSON,
	Numeric,
	SmallInteger,
	String,
	Text,
	func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Budget(Base):
	__tablename__ = "budgets"

	budgetid: Mapped[int] = mapped_column(BigInteger, primary_key=True)
	userid: Mapped[int] = mapped_column(BigInteger)
	categoryid: Mapped[int] = mapped_column(BigInteger)
	category_userid: Mapped[int] = mapped_column(BigInteger)
	amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
	flexibility: Mapped[str] = mapped_column(
		String(20), default="elastic", server_default="elastic"
	)
	flexibility_source: Mapped[str] = mapped_column(
		String(20), default="default", server_default="default"
	)
	min_floor: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
	created_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True), server_default=func.now()
	)
	updated_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
	)


class HealingProposal(Base):
	__tablename__ = "healing_proposals"

	id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
	userid: Mapped[int] = mapped_column(BigInteger)
	month: Mapped[date] = mapped_column(Date)
	target_categoryid: Mapped[int] = mapped_column(BigInteger)
	target_category_userid: Mapped[int] = mapped_column(BigInteger)
	status: Mapped[str] = mapped_column(
		String(20), default="proposed", server_default="proposed"
	)
	deficit_snapshot: Mapped[Decimal] = mapped_column(Numeric(12, 2))
	covered_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
	shortfall_amount: Mapped[Decimal] = mapped_column(
		Numeric(12, 2), default=Decimal("0"), server_default="0"
	)
	shock_type: Mapped[str] = mapped_column(
		String(20), default="gradual_creep", server_default="gradual_creep"
	)
	trigger_kind: Mapped[str] = mapped_column(
		String(25), default="actual_overage", server_default="actual_overage"
	)
	execution_mode: Mapped[str] = mapped_column(
		String(25), default="propose_trade_off", server_default="propose_trade_off"
	)
	decision_source: Mapped[str] = mapped_column(
		String(25),
		default="deterministic_fallback",
		server_default="deterministic_fallback",
	)
	llm_confidence: Mapped[Decimal | None] = mapped_column(Numeric(4, 3), nullable=True)
	trigger_event_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
	coaching_text: Mapped[str] = mapped_column(Text)
	# Column is named 'metadata' in Postgres; 'details' avoids clashing with Base.metadata.
	details: Mapped[dict[str, Any]] = mapped_column(
		"metadata",
		JSON().with_variant(JSONB, "postgresql"),
		default=dict,
		server_default="{}",
	)
	created_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True), server_default=func.now()
	)
	updated_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
	)
	applied_at: Mapped[datetime | None] = mapped_column(
		DateTime(timezone=True), nullable=True
	)
	reverted_at: Mapped[datetime | None] = mapped_column(
		DateTime(timezone=True), nullable=True
	)

	transfers: Mapped[list["BudgetTransfer"]] = relationship(
		"BudgetTransfer",
		back_populates="proposal",
		cascade="all, delete-orphan",
	)


class BudgetTransfer(Base):
	__tablename__ = "budget_transfers"

	id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
	proposal_id: Mapped[int] = mapped_column(
		BigInteger, ForeignKey("healing_proposals.id", ondelete="CASCADE")
	)
	userid: Mapped[int] = mapped_column(BigInteger)
	month: Mapped[date] = mapped_column(Date)
	from_categoryid: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
	from_category_userid: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
	to_categoryid: Mapped[int] = mapped_column(BigInteger)
	to_category_userid: Mapped[int] = mapped_column(BigInteger)
	amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
	strategy: Mapped[str] = mapped_column(String(30))
	created_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True), server_default=func.now()
	)

	proposal: Mapped["HealingProposal"] = relationship(
		"HealingProposal", back_populates="transfers"
	)


class RecurringCommitment(Base):
	__tablename__ = "recurring_commitments"

	id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
	userid: Mapped[int] = mapped_column(BigInteger)
	categoryid: Mapped[int] = mapped_column(BigInteger)
	category_userid: Mapped[int] = mapped_column(BigInteger)
	merchant_key: Mapped[str] = mapped_column(String(255))
	display_name: Mapped[str] = mapped_column(String(255))
	expected_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
	cadence: Mapped[str] = mapped_column(String(20))
	expected_day_of_month: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
	last_charged_on: Mapped[date] = mapped_column(Date)
	next_expected_on: Mapped[date] = mapped_column(Date)
	confidence: Mapped[Decimal] = mapped_column(Numeric(4, 3))
	is_active: Mapped[bool] = mapped_column(
		Boolean, default=True, server_default="true"
	)
	user_locked: Mapped[bool] = mapped_column(
		Boolean, default=False, server_default="false"
	)
	updated_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
	)


class CategoryBehavioralProfile(Base):
	__tablename__ = "category_behavioral_profiles"

	id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
	userid: Mapped[int] = mapped_column(BigInteger)
	categoryid: Mapped[int] = mapped_column(BigInteger)
	category_userid: Mapped[int] = mapped_column(BigInteger)
	as_of_month: Mapped[date] = mapped_column(Date)
	completed_months: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
	median_spend: Mapped[Decimal] = mapped_column(
		Numeric(12, 2), default=Decimal("0"), server_default="0"
	)
	p75_spend: Mapped[Decimal] = mapped_column(
		Numeric(12, 2), default=Decimal("0"), server_default="0"
	)
	avg_eom_surplus: Mapped[Decimal] = mapped_column(
		Numeric(12, 2), default=Decimal("0"), server_default="0"
	)
	surplus_frequency: Mapped[Decimal] = mapped_column(
		Numeric(4, 3), default=Decimal("0"), server_default="0"
	)
	elasticity_score: Mapped[Decimal] = mapped_column(
		Numeric(4, 3), default=Decimal("0.500"), server_default="0.500"
	)
	tight_month_cut_tendency: Mapped[Decimal] = mapped_column(
		Numeric(4, 3), default=Decimal("0"), server_default="0"
	)
	recommended_flexibility: Mapped[str | None] = mapped_column(String(20), nullable=True)
	updated_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
	)


class ReallocationFeedback(Base):
	__tablename__ = "reallocation_feedback"

	id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
	userid: Mapped[int] = mapped_column(BigInteger)
	proposal_id: Mapped[int | None] = mapped_column(
		BigInteger, ForeignKey("healing_proposals.id", ondelete="SET NULL"), nullable=True
	)
	event_type: Mapped[str] = mapped_column(String(30))
	target_categoryid: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
	target_category_userid: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
	rejected_donor_categoryid: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
	rejected_donor_category_userid: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
	preferred_donor_categoryid: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
	preferred_donor_category_userid: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
	amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
	natural_language_note: Mapped[str | None] = mapped_column(Text, nullable=True)
	signal_payload: Mapped[dict[str, Any]] = mapped_column(
		JSON().with_variant(JSONB, "postgresql"),
		default=dict,
		server_default="{}",
	)
	created_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True), server_default=func.now()
	)


class UserPreferenceMemory(Base):
	__tablename__ = "user_preference_memory"

	userid: Mapped[int] = mapped_column(BigInteger, primary_key=True)
	category_weights: Mapped[dict[str, Any]] = mapped_column(
		JSON().with_variant(JSONB, "postgresql"),
		default=dict,
		server_default="{}",
	)
	donor_avoid_ids: Mapped[list[int]] = mapped_column(
		JSON().with_variant(JSONB, "postgresql"),
		default=list,
		server_default="[]",
	)
	donor_prefer_ids: Mapped[list[int]] = mapped_column(
		JSON().with_variant(JSONB, "postgresql"),
		default=list,
		server_default="[]",
	)
	preference_summary: Mapped[str] = mapped_column(Text, default="", server_default="")
	feedback_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
	updated_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
	)


class HealingSyncEvent(Base):
	__tablename__ = "healing_sync_events"

	id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
	userid: Mapped[int] = mapped_column(BigInteger)
	trigger_source: Mapped[str] = mapped_column(String(30))
	idempotency_key: Mapped[str] = mapped_column(String(128))
	trigger_transaction_ids: Mapped[list[str]] = mapped_column(
		JSON().with_variant(JSONB, "postgresql"),
		default=list,
		server_default="[]",
	)
	status: Mapped[str] = mapped_column(String(20), default="queued", server_default="queued")
	created_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True), server_default=func.now()
	)
	completed_at: Mapped[datetime | None] = mapped_column(
		DateTime(timezone=True), nullable=True
	)
