from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
	BigInteger,
	Date,
	DateTime,
	ForeignKey,
	JSON,
	Numeric,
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
