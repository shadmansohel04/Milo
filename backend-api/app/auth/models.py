from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, DateTime, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

class User(Base):
	__tablename__ = "users"

	userid: Mapped[int] = mapped_column(BigInteger, primary_key=True)
	username: Mapped[str] = mapped_column(String(255), nullable=False)
	# Store emails lowercased (normalized in schemas) so uniqueness is effectively case-insensitive.
	email: Mapped[str] = mapped_column(String(320), nullable=False, unique=True)
	password_hash: Mapped[str] = mapped_column(Text, nullable=False)
	monthly_budget: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
	created_at: Mapped[datetime] = mapped_column(
			DateTime(timezone=True), nullable=False, server_default=func.now()
	)
	updated_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True),
		nullable=False,
		server_default=func.now(),
		onupdate=func.now(),
	)