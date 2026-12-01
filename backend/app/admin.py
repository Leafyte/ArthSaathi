"""Admin Panel authentication and privacy-safe aggregate analytics API."""

from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
import hmac
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.auth import create_admin_token, require_admin
from app.config import settings
from app.database import get_db
from app.models import Bill, Transaction, User, Wallet

admin_router = APIRouter(prefix="/admin", tags=["admin"])


class AdminLoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=1, max_length=128)


class AdminLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    expires_in: int


class DailyCashflowPoint(BaseModel):
    date_iso: str
    income_paise: int
    expense_paise: int
    tx_count: int


class LabelCountItem(BaseModel):
    label: str
    count: int


class CategoryExpenseItem(BaseModel):
    category: str
    total_paise: int
    count: int


class AdminSystemStatus(BaseModel):
    env: str
    db_type: str
    mocks: bool
    asr_provider: str
    ai_intent: bool
    otp_delivery: str
    server_time: str


class AdminOverviewResponse(BaseModel):
    days: int
    total_users: int
    active_users_7d: int
    kannada_users: int
    english_users: int
    kannada_pct: float
    total_transactions: int
    total_income_paise: int
    total_expense_paise: int
    net_cashflow_paise: int
    total_cash_paise: int
    total_digital_paise: int
    total_liquid_paise: int
    bills_unpaid_count: int
    bills_paid_count: int
    bills_unpaid_paise: int
    bills_reserved_paise: int
    bills_coverage_pct: float
    voice_tx_count: int
    manual_tx_count: int
    sms_tx_count: int
    voice_adoption_pct: float
    cash_tx_count: int
    upi_tx_count: int
    cash_volume_paise: int
    upi_volume_paise: int
    daily_cashflow: list[DailyCashflowPoint]
    occupations: list[LabelCountItem]
    payout_frequencies: list[LabelCountItem]
    top_expense_categories: list[CategoryExpenseItem]
    system: AdminSystemStatus


@admin_router.post("/login", response_model=AdminLoginResponse)
def admin_login(body: AdminLoginRequest):
    expected_pw = settings.effective_admin_password
    if not expected_pw:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin login is not configured. Set ADMIN_PASSWORD in your environment variables.",
        )

    user_ok = hmac.compare_digest(body.username.strip(), settings.admin_username.strip())
    pass_ok = hmac.compare_digest(body.password, expected_pw)
    if not (user_ok and pass_ok):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin username or password",
        )

    token = create_admin_token(settings.admin_username.strip())
    return AdminLoginResponse(
        access_token=token,
        username=settings.admin_username.strip(),
        expires_in=settings.admin_jwt_ttl_seconds,
    )


@admin_router.get("/overview", response_model=AdminOverviewResponse)
def admin_overview(
    days: int = Query(default=14, ge=1, le=90),
    _admin: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    users = db.execute(select(User)).scalars().all()
    wallets = db.execute(select(Wallet)).scalars().all()
    txs = db.execute(select(Transaction).where(Transaction.deleted_at.is_(None))).scalars().all()
    bills = db.execute(select(Bill).where(Bill.deleted_at.is_(None))).scalars().all()

    total_users = len(users)
    kn_users = sum(1 for u in users if u.language == "kn")
    en_users = total_users - kn_users
    kn_pct = round((kn_users / total_users) * 100, 1) if total_users else 0.0

    # Wallets
    total_cash = sum(w.balance_paise for w in wallets if w.kind == "cash")
    total_digital = sum(w.balance_paise for w in wallets if w.kind == "digital")

    # Date window setup
    today = date.today()
    start_day = today - timedelta(days=days - 1)
    seven_days_ago_iso = (today - timedelta(days=6)).isoformat()

    daily_map: dict[str, dict[str, int]] = {}
    for i in range(days):
        d_iso = (start_day + timedelta(days=i)).isoformat()
        daily_map[d_iso] = {"income_paise": 0, "expense_paise": 0, "tx_count": 0}

    total_income = 0
    total_expense = 0
    voice_count = 0
    manual_count = 0
    sms_count = 0
    cash_tx_count = 0
    upi_tx_count = 0
    cash_vol = 0
    upi_vol = 0
    active_user_ids_7d: set[str] = set()
    expense_by_cat_paise: defaultdict[str, int] = defaultdict(int)
    expense_by_cat_count: Counter[str] = Counter()

    for t in txs:
        d_iso = (t.occurred_at or "")[:10]
        if d_iso >= seven_days_ago_iso:
            active_user_ids_7d.add(t.user_id)

        if t.type == "income":
            total_income += t.amount_paise
        else:
            total_expense += t.amount_paise
            expense_by_cat_paise[t.category] += t.amount_paise
            expense_by_cat_count[t.category] += 1

        if t.source == "voice":
            voice_count += 1
        elif t.source == "sms":
            sms_count += 1
        else:
            manual_count += 1

        if t.payment_mode == "cash":
            cash_tx_count += 1
            cash_vol += t.amount_paise
        else:
            upi_tx_count += 1
            upi_vol += t.amount_paise

        if d_iso in daily_map:
            if t.type == "income":
                daily_map[d_iso]["income_paise"] += t.amount_paise
            else:
                daily_map[d_iso]["expense_paise"] += t.amount_paise
            daily_map[d_iso]["tx_count"] += 1

    total_tx = len(txs)
    voice_pct = round((voice_count / total_tx) * 100, 1) if total_tx else 0.0

    # Bills summary
    unpaid_bills = [b for b in bills if b.status != "paid"]
    paid_bills = [b for b in bills if b.status == "paid"]
    unpaid_paise = sum(b.amount_paise for b in unpaid_bills)
    reserved_paise = sum(min(b.reserved_paise, b.amount_paise) for b in unpaid_bills)
    bills_cov_pct = round((reserved_paise / unpaid_paise) * 100, 1) if unpaid_paise else 100.0

    # User breakdowns
    occ_counter = Counter((u.occupation or "other").strip() or "other" for u in users)
    payout_counter = Counter((u.payout_frequency or "weekly").strip() or "weekly" for u in users)

    occupations = [
        LabelCountItem(label=k, count=v)
        for k, v in occ_counter.most_common(10)
    ]
    payout_frequencies = [
        LabelCountItem(label=k, count=v)
        for k, v in payout_counter.most_common()
    ]
    top_expenses = [
        CategoryExpenseItem(
            category=cat,
            total_paise=amt,
            count=expense_by_cat_count[cat],
        )
        for cat, amt in sorted(expense_by_cat_paise.items(), key=lambda kv: kv[1], reverse=True)[:8]
    ]

    daily_cashflow = [
        DailyCashflowPoint(
            date_iso=d_iso,
            income_paise=vals["income_paise"],
            expense_paise=vals["expense_paise"],
            tx_count=vals["tx_count"],
        )
        for d_iso, vals in daily_map.items()
    ]

    db_type = "sqlite" if settings.sqlalchemy_url.startswith("sqlite") else "postgresql"

    return AdminOverviewResponse(
        days=days,
        total_users=total_users,
        active_users_7d=len(active_user_ids_7d),
        kannada_users=kn_users,
        english_users=en_users,
        kannada_pct=kn_pct,
        total_transactions=total_tx,
        total_income_paise=total_income,
        total_expense_paise=total_expense,
        net_cashflow_paise=total_income - total_expense,
        total_cash_paise=total_cash,
        total_digital_paise=total_digital,
        total_liquid_paise=total_cash + total_digital,
        bills_unpaid_count=len(unpaid_bills),
        bills_paid_count=len(paid_bills),
        bills_unpaid_paise=unpaid_paise,
        bills_reserved_paise=reserved_paise,
        bills_coverage_pct=bills_cov_pct,
        voice_tx_count=voice_count,
        manual_tx_count=manual_count,
        sms_tx_count=sms_count,
        voice_adoption_pct=voice_pct,
        cash_tx_count=cash_tx_count,
        upi_tx_count=upi_tx_count,
        cash_volume_paise=cash_vol,
        upi_volume_paise=upi_vol,
        daily_cashflow=daily_cashflow,
        occupations=occupations,
        payout_frequencies=payout_frequencies,
        top_expense_categories=top_expenses,
        system=AdminSystemStatus(
            env=settings.app_env,
            db_type=db_type,
            mocks=settings.use_mocks,
            asr_provider="mock" if settings.use_mocks else settings.asr_provider,
            ai_intent=bool(settings.clean_gemini_api_key) and not settings.use_mocks,
            otp_delivery="mock" if settings.use_mocks else settings.otp_delivery,
            server_time=datetime.now(timezone.utc).isoformat(),
        ),
    )
