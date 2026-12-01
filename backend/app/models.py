from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    phone: Mapped[str] = mapped_column(String(20), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    occupation: Mapped[str] = mapped_column(String(40), default="delivery_rider", nullable=False)
    payout_frequency: Mapped[str] = mapped_column(String(20), default="weekly", nullable=False)
    language: Mapped[str] = mapped_column(String(8), default="en", nullable=False)
    emergency_goal_paise: Mapped[int] = mapped_column(Integer, default=200000, nullable=False)
    lookahead_days: Mapped[int] = mapped_column(Integer, default=14, nullable=False)
    created_at: Mapped[str] = mapped_column(String(40), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(40), nullable=False)


class Wallet(Base):
    __tablename__ = "wallets"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)  # "{user_id}:cash" | "{user_id}:digital"
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # cash | digital
    balance_paise: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[str] = mapped_column(String(40), nullable=False)


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    type: Mapped[str] = mapped_column(String(16), nullable=False)  # income | expense
    amount_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    payment_mode: Mapped[str] = mapped_column(String(16), nullable=False)  # cash | upi
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(String(16), default="manual", nullable=False)
    occurred_at: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    updated_at: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    deleted_at: Mapped[str | None] = mapped_column(String(40), nullable=True)


class OtpCode(Base):
    """One active OTP challenge per phone. Only a salted HMAC of the code is stored."""

    __tablename__ = "otp_codes"

    phone: Mapped[str] = mapped_column(String(20), primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    expires_at: Mapped[int] = mapped_column(Integer, nullable=False)  # unix seconds
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)


class Bill(Base):
    __tablename__ = "bills"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    amount_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    due_date: Mapped[str] = mapped_column(String(16), nullable=False)
    recurrence: Mapped[str] = mapped_column(String(16), default="monthly", nullable=False)
    reserved_paise: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="unpaid", nullable=False)
    updated_at: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    deleted_at: Mapped[str | None] = mapped_column(String(40), nullable=True)
