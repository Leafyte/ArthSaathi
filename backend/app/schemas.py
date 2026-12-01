from typing import Annotated, Literal
from pydantic import BaseModel, Field

MAX_PAISE = 2_000_000_000  # Rs 2 crore, fits in a 32-bit integer column
Id = Annotated[str, Field(min_length=1, max_length=64)]
Timestamp = Annotated[str, Field(min_length=1, max_length=40)]


class OtpRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=15)


class OtpRequestResponse(BaseModel):
    sent: bool = True
    expires_in: int
    delivery: Literal["demo", "sms"]
    # Only populated when OTP_DELIVERY=demo (no SMS gateway configured).
    demo_otp: str | None = None


class AuthVerifyRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=15)
    otp: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")
    name: str | None = Field(default=None, max_length=120)


class AuthVerifyResponse(BaseModel):
    user_id: str
    phone: str
    access_token: str
    token_type: str = "bearer"
    expires_in: int = 0


class ProfileSchema(BaseModel):
    id: str
    phone: str
    name: str
    occupation: str
    payout_frequency: str
    language: Literal["en", "kn"]
    emergency_goal_paise: int
    lookahead_days: int


class ProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    occupation: str | None = Field(default=None, max_length=40)
    payout_frequency: Literal["daily", "weekly", "biweekly", "monthly"] | None = None
    language: Literal["en", "kn"] | None = None
    emergency_goal_paise: int | None = Field(default=None, ge=0, le=MAX_PAISE)
    lookahead_days: int | None = Field(default=None, ge=1, le=60)


class SyncTransactionItem(BaseModel):
    id: Id
    type: Literal["income", "expense"]
    amount_paise: int = Field(..., ge=0, le=MAX_PAISE)
    category: str = Field(..., min_length=1, max_length=40)
    payment_mode: Literal["cash", "upi"]
    note: str | None = Field(default=None, max_length=1000)
    source: Literal["manual", "voice", "sms"] = "manual"
    occurred_at: Timestamp
    updated_at: Timestamp
    deleted_at: Timestamp | None = None


class SyncBillItem(BaseModel):
    id: Id
    title: str = Field(..., min_length=1, max_length=120)
    amount_paise: int = Field(..., ge=0, le=MAX_PAISE)
    due_date: str = Field(..., min_length=8, max_length=16)
    recurrence: Literal["none", "weekly", "monthly"] = "monthly"
    reserved_paise: int = Field(default=0, ge=0, le=MAX_PAISE)
    status: Literal["unpaid", "paid"] = "unpaid"
    updated_at: Timestamp
    deleted_at: Timestamp | None = None


class SyncWalletPayload(BaseModel):
    cash_paise: int = Field(..., ge=-MAX_PAISE, le=MAX_PAISE)
    digital_paise: int = Field(..., ge=-MAX_PAISE, le=MAX_PAISE)
    updated_at: Timestamp


class SyncPushRequest(BaseModel):
    idempotency_key: str | None = Field(default=None, max_length=64)
    transactions: list[SyncTransactionItem] = Field(default_factory=list, max_length=5000)
    bills: list[SyncBillItem] = Field(default_factory=list, max_length=500)
    wallets: SyncWalletPayload | None = None


class SyncPushResponse(BaseModel):
    accepted_transaction_ids: list[str]
    accepted_bill_ids: list[str]
    server_time: str


class SyncPullResponse(BaseModel):
    transactions: list[SyncTransactionItem]
    bills: list[SyncBillItem]
    wallets: SyncWalletPayload | None
    server_time: str


class VoiceTextRequest(BaseModel):
    transcript: str = Field(..., min_length=1, max_length=500)


class VoiceParseResponse(BaseModel):
    transcript: str
    type: Literal["income", "expense"]
    amount_paise: int | None
    category: str
    payment_mode: Literal["cash", "upi"]
    confidence: float = Field(..., ge=0.0, le=1.0)


class DailyForecastPointSchema(BaseModel):
    date_iso: str
    day_of_week: int
    min_paise: int
    expected_paise: int
    max_paise: int


class ForecastResponse(BaseModel):
    status: Literal["ok", "insufficient_data"]
    days_of_data: int
    total_min_paise: int
    total_expected_paise: int
    total_max_paise: int
    confidence: Literal["low", "medium", "high"]
    source: Literal["on_device_dow", "backend_ml"]
    daily: list[DailyForecastPointSchema]
