from datetime import date, timedelta
import uuid
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.database import Base, get_db
from app.main import app
from app.security import limiter
from app.config import settings
from app.services.intent import strip_markdown_fences

TEST_DB_URL = "sqlite:///./test_arthsaathi.db"
engine = create_engine(TEST_DB_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def reset_db(monkeypatch):
    monkeypatch.setattr(settings, "use_mocks", True)
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    limiter._hits.clear()
    yield
    Base.metadata.drop_all(bind=engine)


client = TestClient(app)


def _auth_headers(phone: str = "9845012345") -> dict[str, str]:
    resp = client.post("/auth/verify", json={"phone": phone, "otp": "123456"})
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_auth_and_profile():
    bad = client.post("/auth/verify", json={"phone": "9845012345", "otp": "000000"})
    assert bad.status_code == 401

    headers = _auth_headers()
    prof = client.get("/profile", headers=headers)
    assert prof.status_code == 200
    assert prof.json()["phone"] == "9845012345"

    updated = client.put(
        "/profile",
        headers=headers,
        json={"name": "Ramesh", "language": "kn", "emergency_goal_paise": 250000},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Ramesh"
    assert updated.json()["language"] == "kn"


def test_sync_push_pull_idempotent_and_lww():
    headers = _auth_headers()
    tx_id = str(uuid.uuid4())
    bill_id = str(uuid.uuid4())

    payload = {
        "idempotency_key": "push-1",
        "transactions": [
            {
                "id": tx_id,
                "type": "expense",
                "amount_paise": 12000,
                "category": "fuel",
                "payment_mode": "cash",
                "note": "Petrol",
                "source": "voice",
                "occurred_at": "2026-12-01T10:00:00Z",
                "updated_at": "2026-12-01T10:00:00Z",
                "deleted_at": None,
            }
        ],
        "bills": [
            {
                "id": bill_id,
                "title": "Room Rent",
                "amount_paise": 550000,
                "due_date": "2026-12-10",
                "recurrence": "monthly",
                "reserved_paise": 200000,
                "status": "unpaid",
                "updated_at": "2026-12-01T10:00:00Z",
                "deleted_at": None,
            }
        ],
        "wallets": {"cash_paise": 350000, "digital_paise": 800000, "updated_at": "2026-12-01T10:00:00Z"},
    }

    r1 = client.post("/sync/push", headers=headers, json=payload)
    assert r1.status_code == 200
    assert tx_id in r1.json()["accepted_transaction_ids"]

    # Idempotent replay
    r2 = client.post("/sync/push", headers=headers, json=payload)
    assert r2.status_code == 200

    pulled = client.get("/sync/pull", headers=headers)
    assert pulled.status_code == 200
    data = pulled.json()
    assert len(data["transactions"]) == 1
    assert len(data["bills"]) == 1
    assert data["wallets"]["cash_paise"] == 350000


def test_voice_parse_fixtures_and_fence_stripping():
    assert strip_markdown_fences('```json\n{"a":1}\n```') == '{"a":1}'

    headers = _auth_headers()
    r = client.post(
        "/voice/parse",
        headers=headers,
        data={"language": "kn"},
        files={"audio": ("clip.m4a", b"Petrol ge nooru ippathu rupayi kharchu aayitu", "audio/m4a")},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["type"] == "expense"
    assert body["amount_paise"] == 12000
    assert body["category"] == "fuel"
    assert body["payment_mode"] == "cash"


def test_forecast_insufficient_and_ml_21_days():
    headers = _auth_headers()
    empty_f = client.get("/forecast?days=7", headers=headers)
    assert empty_f.status_code == 200
    assert empty_f.json()["status"] == "insufficient_data"

    # Push 22 days of income transactions -> activates backend_ml (GBDT)
    today = date.today()
    txs = []
    for i in range(1, 23):
        d = (today - timedelta(days=i)).isoformat()
        txs.append(
            {
                "id": str(uuid.uuid4()),
                "type": "income",
                "amount_paise": 95000 if i % 2 == 0 else 85000,
                "category": "delivery_payout",
                "payment_mode": "upi",
                "note": "Swiggy",
                "source": "manual",
                "occurred_at": f"{d}T18:00:00Z",
                "updated_at": f"{d}T18:00:00Z",
                "deleted_at": None,
            }
        )

    push_r = client.post("/sync/push", headers=headers, json={"transactions": txs})
    assert push_r.status_code == 200

    ml_f = client.get("/forecast?days=7", headers=headers)
    assert ml_f.status_code == 200
    body = ml_f.json()
    assert body["status"] == "ok"
    assert body["source"] == "backend_ml"
    assert body["confidence"] == "high"
    assert len(body["daily"]) == 7
    assert body["total_min_paise"] <= body["total_expected_paise"] <= body["total_max_paise"]


def test_delete_me_dpdp_erasure():
    headers = _auth_headers()
    del_r = client.delete("/me", headers=headers)
    assert del_r.status_code == 204
    prof_after = client.get("/profile", headers=headers)
    assert prof_after.status_code == 401


# ---------------------------------------------------------------------------
# Security tests (production-style OTP flow, JWT tampering, headers, limits)
# ---------------------------------------------------------------------------


@pytest.fixture
def real_otp_mode(monkeypatch):
    monkeypatch.setattr(settings, "use_mocks", False)
    monkeypatch.setattr(settings, "otp_delivery", "demo")
    yield


def test_real_otp_flow_single_use_and_mock_code_rejected(real_otp_mode):
    phone = "9876543210"
    # Static mock code must NOT work outside mock mode.
    r = client.post("/api/auth/verify", json={"phone": phone, "otp": "123456"})
    assert r.status_code == 401

    req = client.post("/api/auth/request-otp", json={"phone": phone})
    assert req.status_code == 200
    code = req.json()["demo_otp"]
    assert code and len(code) == 6

    wrong = "000000" if code != "000000" else "111111"
    assert client.post("/api/auth/verify", json={"phone": phone, "otp": wrong}).status_code == 401

    ok = client.post("/api/auth/verify", json={"phone": phone, "otp": code, "name": "Lakshmi"})
    assert ok.status_code == 200
    token = ok.json()["access_token"]
    prof = client.get("/api/profile", headers={"Authorization": f"Bearer {token}"})
    assert prof.json()["name"] == "Lakshmi"

    # Single use: replay fails.
    assert client.post("/api/auth/verify", json={"phone": phone, "otp": code}).status_code == 401


def test_otp_brute_force_lockout(real_otp_mode):
    phone = "9876500000"
    code = client.post("/api/auth/request-otp", json={"phone": phone}).json()["demo_otp"]
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(settings.otp_max_attempts):
        client.post("/api/auth/verify", json={"phone": phone, "otp": wrong})
        limiter._hits.clear()
    # Even the right code is rejected once locked out.
    r = client.post("/api/auth/verify", json={"phone": phone, "otp": code})
    assert r.status_code == 429


def test_otp_request_throttled_per_phone(real_otp_mode, monkeypatch):
    monkeypatch.setattr(settings, "otp_delivery", "twilio")
    monkeypatch.setattr(settings, "twilio_account_sid", "ACtest")
    monkeypatch.setattr(settings, "twilio_auth_token", "tok")
    monkeypatch.setattr(settings, "twilio_from_number", "+1000")

    async def _noop_sms(_phone: str, _code: str) -> None:
        return None

    monkeypatch.setattr("app.main.send_otp_sms", _noop_sms)
    for _ in range(3):
        assert client.post("/api/auth/request-otp", json={"phone": "9000000001"}).status_code == 200
    assert client.post("/api/auth/request-otp", json={"phone": "9000000001"}).status_code == 429


def test_invalid_phone_rejected():
    assert client.post("/api/auth/request-otp", json={"phone": "1234567890"}).status_code == 400


def test_tampered_and_alg_none_tokens_rejected():
    import base64
    import json as _json

    headers = _auth_headers()
    token = headers["Authorization"].split()[1]
    h, p, s = token.split(".")
    payload = _json.loads(base64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))
    payload["sub"] = "someone-else"
    forged_p = base64.urlsafe_b64encode(_json.dumps(payload).encode()).rstrip(b"=").decode()
    assert client.get("/api/profile", headers={"Authorization": f"Bearer {h}.{forged_p}.{s}"}).status_code == 401

    none_h = base64.urlsafe_b64encode(b'{"alg":"none","typ":"JWT"}').rstrip(b"=").decode()
    assert client.get("/api/profile", headers={"Authorization": f"Bearer {none_h}.{p}."}).status_code == 401
    assert client.get("/api/profile").status_code == 401


def test_cross_user_records_cannot_be_overwritten():
    a = _auth_headers("9845000001")
    b = _auth_headers("9845000002")
    tx = {
        "id": str(uuid.uuid4()), "type": "income", "amount_paise": 100, "category": "tips",
        "payment_mode": "cash", "occurred_at": "2026-12-01T10:00:00Z", "updated_at": "2026-12-01T10:00:00Z",
    }
    client.post("/api/sync/push", headers=a, json={"transactions": [tx]})
    hijack = {**tx, "amount_paise": 999999, "updated_at": "2027-01-01T00:00:00Z"}
    r = client.post("/api/sync/push", headers=b, json={"transactions": [hijack]})
    assert tx["id"] not in r.json()["accepted_transaction_ids"]
    pulled = client.get("/api/sync/pull", headers=a).json()
    assert pulled["transactions"][0]["amount_paise"] == 100
    assert client.get("/api/sync/pull", headers=b).json()["transactions"] == []


def test_security_headers_and_validation():
    r = client.get("/api/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "frame-ancestors 'none'" in r.headers["content-security-policy"]
    assert r.headers["cache-control"] == "no-store"

    headers = _auth_headers()
    bad = {
        "transactions": [{
            "id": "x", "type": "income", "amount_paise": -5, "category": "tips",
            "payment_mode": "cash", "occurred_at": "t", "updated_at": "t",
        }]
    }
    assert client.post("/api/sync/push", headers=headers, json=bad).status_code == 422


def test_auth_rate_limit():
    codes = [client.post("/api/auth/verify", json={"phone": "9845012345", "otp": "000000"}).status_code
             for _ in range(settings.auth_rate_limit_per_min + 2)]
    assert 429 in codes


def test_production_config_validation():
    from app.config import Settings

    with pytest.raises(RuntimeError):
        Settings(_env_file=None, app_env="production", use_mocks=False).validate_for_production()
    with pytest.raises(RuntimeError):
        Settings(_env_file=None, app_env="production", use_mocks=True, jwt_secret="x" * 40).validate_for_production()
    Settings(_env_file=None, app_env="production", use_mocks=False, jwt_secret="x" * 40).validate_for_production()


def test_voice_parse_text_endpoint():
    headers = _auth_headers()
    r = client.post("/api/voice/parse-text", headers=headers, json={"transcript": "Swiggy payout 950 bandide"})
    assert r.status_code == 200
    body = r.json()
    assert body["type"] == "income"
    assert body["amount_paise"] == 95000


# ---------------------------------------------------------------------------
# Admin panel auth & aggregate analytics tests
# ---------------------------------------------------------------------------


def test_admin_html_page_served():
    r = client.get("/admin")
    assert r.status_code == 200
    assert "ArthSaathi Admin" in r.text


def test_admin_auth_rejects_wrong_password_and_regular_users(monkeypatch):
    monkeypatch.setattr(settings, "admin_username", "admin")
    monkeypatch.setattr(settings, "admin_password", "super-secret-admin")

    bad = client.post("/api/admin/login", json={"username": "admin", "password": "wrong"})
    assert bad.status_code == 401

    # Regular worker JWT must be rejected with 403 on admin endpoints
    worker_headers = _auth_headers("9845099999")
    denied = client.get("/api/admin/overview", headers=worker_headers)
    assert denied.status_code == 403

    # Missing token returns 401
    assert client.get("/api/admin/overview").status_code == 401


def test_admin_overview_aggregates_kpis_and_charts(monkeypatch):
    monkeypatch.setattr(settings, "admin_username", "admin")
    monkeypatch.setattr(settings, "admin_password", "super-secret-admin")

    # Seed two workers with transactions, wallets, and a bill
    w1 = _auth_headers("9845111111")
    client.put("/api/profile", headers=w1, json={"name": "Ramesh", "occupation": "delivery_rider", "language": "en"})
    today_iso = date.today().isoformat()
    client.post(
        "/api/sync/push",
        headers=w1,
        json={
            "transactions": [
                {
                    "id": str(uuid.uuid4()),
                    "type": "income",
                    "amount_paise": 95000,
                    "category": "delivery_payout",
                    "payment_mode": "upi",
                    "note": "Swiggy",
                    "source": "voice",
                    "occurred_at": f"{today_iso}T10:00:00Z",
                    "updated_at": f"{today_iso}T10:00:00Z",
                },
                {
                    "id": str(uuid.uuid4()),
                    "type": "expense",
                    "amount_paise": 15000,
                    "category": "fuel",
                    "payment_mode": "cash",
                    "note": "Petrol",
                    "source": "manual",
                    "occurred_at": f"{today_iso}T12:00:00Z",
                    "updated_at": f"{today_iso}T12:00:00Z",
                },
            ],
            "bills": [
                {
                    "id": str(uuid.uuid4()),
                    "title": "Rent",
                    "amount_paise": 500000,
                    "due_date": (date.today() + timedelta(days=5)).isoformat(),
                    "recurrence": "monthly",
                    "reserved_paise": 250000,
                    "status": "unpaid",
                    "updated_at": f"{today_iso}T12:00:00Z",
                }
            ],
            "wallets": {"cash_paise": 100000, "digital_paise": 400000, "updated_at": f"{today_iso}T12:00:00Z"},
        },
    )

    w2 = _auth_headers("9845222222")
    client.put("/api/profile", headers=w2, json={"name": "Lakshmi", "occupation": "street_vendor", "language": "kn"})

    login = client.post("/api/admin/login", json={"username": "admin", "password": "super-secret-admin"})
    assert login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    ov = client.get("/api/admin/overview?days=7", headers=admin_headers)
    assert ov.status_code == 200
    body = ov.json()
    assert body["total_users"] == 2
    assert body["kannada_users"] == 1
    assert body["kannada_pct"] == 50.0
    assert body["total_income_paise"] == 95000
    assert body["total_expense_paise"] == 15000
    assert body["total_liquid_paise"] == 500000
    assert body["voice_tx_count"] == 1
    assert body["manual_tx_count"] == 1
    assert body["voice_adoption_pct"] == 50.0
    assert body["bills_unpaid_paise"] == 500000
    assert body["bills_reserved_paise"] == 250000
    assert body["bills_coverage_pct"] == 50.0
    assert len(body["daily_cashflow"]) == 7
    assert body["daily_cashflow"][-1]["income_paise"] == 95000
    assert body["top_expense_categories"][0]["category"] == "fuel"
