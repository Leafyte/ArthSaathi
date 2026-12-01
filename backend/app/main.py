from datetime import datetime, timezone
import logging
from pathlib import Path
import time
import uuid
from fastapi import APIRouter, Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
import hmac
import httpx
from app.admin import admin_router
from app.auth import (
    create_access_token,
    generate_otp,
    get_current_user,
    hash_otp,
    normalize_phone,
)
from app.config import settings
from app.database import Base, engine, get_db
from app.models import Bill, OtpCode, Transaction, User, Wallet
from app.schemas import (
    AuthVerifyRequest,
    AuthVerifyResponse,
    ForecastResponse,
    OtpRequest,
    OtpRequestResponse,
    ProfileSchema,
    ProfileUpdateRequest,
    SyncBillItem,
    SyncPullResponse,
    SyncPushRequest,
    SyncPushResponse,
    SyncTransactionItem,
    SyncWalletPayload,
    VoiceParseResponse,
    VoiceTextRequest,
)
from app.security import (
    BodySizeLimitMiddleware,
    RateLimitMiddleware,
    SecurityHeadersMiddleware,
    client_ip,
    limiter,
)
from app.services.asr import ASRError, get_asr_provider
from app.services.forecaster import compute_income_forecast
from app.services.intent import get_intent_extractor
from app.services.sms import OtpDeliveryError, send_otp_sms

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("arthsaathi")

settings.validate_for_production()
Base.metadata.create_all(bind=engine)

MOCK_OTP = "123456"
EPOCH_ISO = "1970-01-01T00:00:00+00:00"
MAX_AUDIO_BYTES = 5 * 1024 * 1024
ALLOWED_AUDIO_TYPES = {
    "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/mp3",
    "audio/wav", "audio/x-wav", "audio/webm", "audio/ogg", "audio/flac",
}

app = FastAPI(
    title="ArthSaathi API",
    version="1.1.0",
    docs_url="/docs" if settings.enable_docs else None,
    redoc_url=None,
    openapi_url="/openapi.json" if settings.enable_docs else None,
)

# Middleware order: the last added runs first.
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(BodySizeLimitMiddleware)
if settings.cors_origin_list:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,  # bearer tokens, no cookies
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
        max_age=600,
    )
elif not settings.is_production:
    # Local development: allow Expo dev server / emulator / local LAN origins.
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$",
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception):
    # Never leak stack traces or internals to clients.
    log.exception("Unhandled error: %s", type(exc).__name__)
    return JSONResponse({"detail": "Internal server error"}, status_code=500)


router = APIRouter()


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@router.get("/health")
def health():
    return {
        "status": "ok",
        "service": "arthsaathi-api",
        "mocks": settings.use_mocks,
        "otp_delivery": "mock" if settings.use_mocks else settings.otp_delivery,
        "asr": "mock" if settings.use_mocks else settings.asr_provider,
        "ai_intent": bool(settings.clean_gemini_api_key) and not settings.use_mocks,
    }


@router.post("/auth/request-otp", response_model=OtpRequestResponse)
async def auth_request_otp(body: OtpRequest, request: Request, db: Session = Depends(get_db)):
    phone = normalize_phone(body.phone)
    if not phone:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid phone number")

    # Per-phone throttle to stop SMS pumping; in demo mode scope by IP with a higher cap
    # so multiple judges/testers using the shared demo phone don't lock each other out.
    if settings.otp_delivery == "demo":
        ok, retry = limiter.allow(f"otp-demo:{client_ip(request)}:{phone}", 20, window=600)
    else:
        ok, retry = limiter.allow(f"otp-phone:{phone}", 3, window=600)
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many OTP requests for this number. Try again later.",
            headers={"Retry-After": str(retry)},
        )

    if settings.use_mocks:
        return OtpRequestResponse(expires_in=settings.otp_ttl_seconds, delivery="demo", demo_otp=MOCK_OTP)

    code = generate_otp()
    now = int(time.time())
    existing = db.get(OtpCode, phone)
    if existing:
        db.delete(existing)
        db.flush()
    db.add(
        OtpCode(
            phone=phone,
            code_hash=hash_otp(phone, code),
            expires_at=now + settings.otp_ttl_seconds,
            attempts=0,
            created_at=now,
        )
    )
    db.commit()

    if settings.otp_delivery == "twilio":
        try:
            await send_otp_sms(phone, code)
        except OtpDeliveryError:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not send SMS") from None
        return OtpRequestResponse(expires_in=settings.otp_ttl_seconds, delivery="sms")

    log.info("Demo OTP issued for ***%s from %s", phone[-4:], client_ip(request))
    return OtpRequestResponse(expires_in=settings.otp_ttl_seconds, delivery="demo", demo_otp=code)


def _check_otp(db: Session, phone: str, otp: str) -> None:
    if settings.use_mocks:
        if not hmac.compare_digest(otp, MOCK_OTP):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid OTP")
        return

    record = db.get(OtpCode, phone)
    if record is None or record.expires_at < int(time.time()):
        if record is not None:
            db.delete(record)
            db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="OTP expired. Request a new one.")
    if record.attempts >= settings.otp_max_attempts:
        db.delete(record)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many attempts. Request a new OTP.",
        )
    if not hmac.compare_digest(record.code_hash, hash_otp(phone, otp)):
        record.attempts += 1
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid OTP")
    # Single use.
    db.delete(record)
    db.commit()


@router.post("/auth/verify", response_model=AuthVerifyResponse)
def auth_verify(body: AuthVerifyRequest, db: Session = Depends(get_db)):
    phone = normalize_phone(body.phone)
    if not phone:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid phone number")
    _check_otp(db, phone, body.otp)

    user = db.execute(select(User).where(User.phone == phone)).scalar_one_or_none()
    now = _now_iso()
    if not user:
        user = User(
            id=str(uuid.uuid4()),
            phone=phone,
            name=(body.name or "").strip()[:120],
            occupation="delivery_rider",
            payout_frequency="weekly",
            language="en",
            emergency_goal_paise=200000,
            lookahead_days=14,
            created_at=now,
            updated_at=now,
        )
        db.add(user)
        # Epoch timestamp so the first client wallet sync always wins last-write-wins.
        db.add(Wallet(id=f"{user.id}:cash", user_id=user.id, kind="cash", balance_paise=0, updated_at=EPOCH_ISO))
        db.add(Wallet(id=f"{user.id}:digital", user_id=user.id, kind="digital", balance_paise=0, updated_at=EPOCH_ISO))
        db.commit()
    elif body.name and not user.name:
        user.name = body.name.strip()[:120]
        user.updated_at = now
        db.commit()

    token = create_access_token(user.id, user.phone)
    return AuthVerifyResponse(
        user_id=user.id, phone=user.phone, access_token=token, expires_in=settings.jwt_ttl_seconds
    )


@router.get("/profile", response_model=ProfileSchema)
def get_profile(user: User = Depends(get_current_user)):
    return ProfileSchema(
        id=user.id,
        phone=user.phone,
        name=user.name,
        occupation=user.occupation,
        payout_frequency=user.payout_frequency,
        language="kn" if user.language == "kn" else "en",
        emergency_goal_paise=user.emergency_goal_paise,
        lookahead_days=user.lookahead_days,
    )


@router.put("/profile", response_model=ProfileSchema)
def update_profile(
    body: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    for field, value in body.model_dump(exclude_none=True).items():
        setattr(user, field, value)
    user.updated_at = _now_iso()
    db.add(user)
    db.commit()
    db.refresh(user)
    return get_profile(user)


@router.post("/sync/push", response_model=SyncPushResponse)
def sync_push(
    body: SyncPushRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    accepted_tx: list[str] = []
    accepted_bills: list[str] = []

    # Last-write-wins by updated_at timestamp + idempotent upsert by UUID.
    # Records owned by another user are silently skipped (no cross-tenant writes).
    for item in body.transactions:
        existing = db.get(Transaction, item.id)
        if existing and existing.user_id != user.id:
            continue
        if existing is None:
            db.add(Transaction(user_id=user.id, **item.model_dump()))
        elif item.updated_at >= existing.updated_at:
            for k, v in item.model_dump().items():
                setattr(existing, k, v)
        accepted_tx.append(item.id)

    for b in body.bills:
        existing_b = db.get(Bill, b.id)
        if existing_b and existing_b.user_id != user.id:
            continue
        if existing_b is None:
            db.add(Bill(user_id=user.id, **b.model_dump()))
        elif b.updated_at >= existing_b.updated_at:
            for k, v in b.model_dump().items():
                setattr(existing_b, k, v)
        accepted_bills.append(b.id)

    if body.wallets is not None:
        for kind, bal in [("cash", body.wallets.cash_paise), ("digital", body.wallets.digital_paise)]:
            w_id = f"{user.id}:{kind}"
            w = db.get(Wallet, w_id)
            if w is None:
                db.add(Wallet(id=w_id, user_id=user.id, kind=kind, balance_paise=bal, updated_at=body.wallets.updated_at))
            elif body.wallets.updated_at >= w.updated_at:
                w.balance_paise = bal
                w.updated_at = body.wallets.updated_at

    db.commit()
    return SyncPushResponse(
        accepted_transaction_ids=accepted_tx,
        accepted_bill_ids=accepted_bills,
        server_time=_now_iso(),
    )


@router.get("/sync/pull", response_model=SyncPullResponse)
def sync_pull(
    since: str | None = Query(default=None, max_length=40),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tx_stmt = select(Transaction).where(Transaction.user_id == user.id)
    bill_stmt = select(Bill).where(Bill.user_id == user.id)
    if since:
        tx_stmt = tx_stmt.where(Transaction.updated_at > since)
        bill_stmt = bill_stmt.where(Bill.updated_at > since)

    tx_rows = db.execute(tx_stmt).scalars().all()
    bill_rows = db.execute(bill_stmt).scalars().all()
    wallet_rows = db.execute(select(Wallet).where(Wallet.user_id == user.id)).scalars().all()

    wallets_payload = None
    if wallet_rows:
        cash = next((w.balance_paise for w in wallet_rows if w.kind == "cash"), 0)
        digital = next((w.balance_paise for w in wallet_rows if w.kind == "digital"), 0)
        latest = max(w.updated_at for w in wallet_rows)
        wallets_payload = SyncWalletPayload(cash_paise=cash, digital_paise=digital, updated_at=latest)

    return SyncPullResponse(
        transactions=[
            SyncTransactionItem(
                id=t.id,
                type=t.type,  # type: ignore[arg-type]
                amount_paise=t.amount_paise,
                category=t.category,
                payment_mode=t.payment_mode,  # type: ignore[arg-type]
                note=t.note,
                source=t.source,  # type: ignore[arg-type]
                occurred_at=t.occurred_at,
                updated_at=t.updated_at,
                deleted_at=t.deleted_at,
            )
            for t in tx_rows
        ],
        bills=[
            SyncBillItem(
                id=b.id,
                title=b.title,
                amount_paise=b.amount_paise,
                due_date=b.due_date,
                recurrence=b.recurrence,  # type: ignore[arg-type]
                reserved_paise=b.reserved_paise,
                status=b.status,  # type: ignore[arg-type]
                updated_at=b.updated_at,
                deleted_at=b.deleted_at,
            )
            for b in bill_rows
        ],
        wallets=wallets_payload,
        server_time=_now_iso(),
    )


@router.post("/voice/parse", response_model=VoiceParseResponse)
async def voice_parse(
    audio: UploadFile = File(...),
    language: str = Form(default="kn", max_length=5),
    _user: User = Depends(get_current_user),
):
    audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1)
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Audio too large (max 5 MB)")
    if not audio_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty audio")
    mime = (audio.content_type or "audio/mp4").split(";")[0].strip().lower()
    if mime not in ALLOWED_AUDIO_TYPES:
        mime = "audio/mp4"
    if mime in {"audio/m4a", "audio/x-m4a"}:
        mime = "audio/mp4"
    lang = "kn" if language == "kn" else "en"

    try:
        transcript = await get_asr_provider(mime).transcribe(audio_bytes, language=lang)
    except ASRError as exc:
        log.warning("ASR provider error: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Speech service unavailable ({exc})",
        ) from None
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
        log.warning("ASR failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Speech service unavailable ({type(exc).__name__})",
        ) from None
    if not transcript.strip():
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="No speech detected")
    return await get_intent_extractor().extract(transcript.strip()[:500])


@router.post("/voice/parse-text", response_model=VoiceParseResponse)
async def voice_parse_text(
    body: VoiceTextRequest,
    _user: User = Depends(get_current_user),
):
    return await get_intent_extractor().extract(body.transcript.strip()[:500])


@router.get("/forecast", response_model=ForecastResponse)
def get_forecast(
    days: int = Query(default=7, ge=1, le=14),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tx_rows = db.execute(select(Transaction).where(Transaction.user_id == user.id)).scalars().all()
    return compute_income_forecast(list(tx_rows), days=days)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_me(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """DPDP Act 2023 Right to Erasure: permanently deletes all user records."""
    db.execute(delete(Transaction).where(Transaction.user_id == user.id))
    db.execute(delete(Bill).where(Bill.user_id == user.id))
    db.execute(delete(Wallet).where(Wallet.user_id == user.id))
    db.execute(delete(OtpCode).where(OtpCode.phone == user.phone))
    db.execute(delete(User).where(User.id == user.id))
    db.commit()
    return None


# The web app calls the API under /api; root paths are kept for native app / backwards compatibility.
app.include_router(admin_router, prefix="/api")
app.include_router(admin_router, include_in_schema=False)
app.include_router(router, prefix="/api")
app.include_router(router, include_in_schema=False)

# Standalone Admin Panel web dashboard (served at /admin)
ADMIN_HTML = Path(__file__).resolve().parent / "static" / "admin.html"


@app.get("/admin", include_in_schema=False)
@app.get("/admin/", include_in_schema=False)
async def serve_admin_dashboard():
    if not ADMIN_HTML.is_file():
        raise HTTPException(status_code=404, detail="Admin dashboard not found")
    return FileResponse(ADMIN_HTML, headers={"Cache-Control": "no-cache"})


# ---------------------------------------------------------------------------
# Serve the exported Expo web app (single deployable unit, same-origin => no CORS)
# ---------------------------------------------------------------------------

WEB_DIST = Path(settings.web_dist_dir).resolve() if settings.web_dist_dir else None

if WEB_DIST and WEB_DIST.is_dir():
    log.info("Serving web app from %s", WEB_DIST)

    def _resolve_static(path: str) -> Path | None:
        candidates = [path, f"{path}.html", f"{path}/index.html"] if path else ["index.html"]
        for rel in candidates:
            target = (WEB_DIST / rel).resolve()
            # Path traversal guard.
            if target.is_relative_to(WEB_DIST) and target.is_file():
                return target
        return None

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_web(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        target = _resolve_static(full_path.strip("/"))
        if target is None:
            target = WEB_DIST / "index.html"
        headers = {}
        if "/_expo/static/" in target.as_posix() or target.parent.name == "assets":
            headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif target.suffix == ".html":
            headers["Cache-Control"] = "no-cache"
        return FileResponse(target, headers=headers)
