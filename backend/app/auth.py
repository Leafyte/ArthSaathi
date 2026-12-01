import base64
import hashlib
import hmac
import json
import secrets
import time
import uuid
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from app.config import settings
from app.database import get_db
from app.models import User

bearer_scheme = HTTPBearer(auto_error=False)

_JWT_HEADER = {"alg": "HS256", "typ": "JWT"}
_ISSUER = "arthsaathi-api"


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def _sign(signing_input: bytes) -> str:
    return _b64url_encode(hmac.new(settings.jwt_secret.encode(), signing_input, hashlib.sha256).digest())


def create_access_token(user_id: str, phone: str, ttl_seconds: int | None = None) -> str:
    now = int(time.time())
    header = _b64url_encode(json.dumps(_JWT_HEADER, separators=(",", ":")).encode())
    payload = _b64url_encode(
        json.dumps(
            {
                "sub": user_id,
                "phone": phone,
                "iss": _ISSUER,
                "iat": now,
                "exp": now + (ttl_seconds or settings.jwt_ttl_seconds),
                "jti": uuid.uuid4().hex,
            },
            separators=(",", ":"),
        ).encode()
    )
    return f"{header}.{payload}.{_sign(f'{header}.{payload}'.encode())}"


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def decode_access_token(token: str) -> dict:
    parts = token.split(".")
    if len(parts) != 3 or len(token) > 4096:
        raise _unauthorized("Invalid token format")
    header_b64, payload_b64, sig = parts
    if not hmac.compare_digest(sig, _sign(f"{header_b64}.{payload_b64}".encode())):
        raise _unauthorized("Invalid token signature")
    try:
        header = json.loads(_b64url_decode(header_b64))
        data = json.loads(_b64url_decode(payload_b64))
    except (ValueError, UnicodeDecodeError):
        raise _unauthorized("Invalid token") from None
    # Pin algorithm: never trust "alg" from the token (prevents alg=none / confusion attacks).
    if header.get("alg") != "HS256" or not isinstance(data, dict):
        raise _unauthorized("Invalid token")
    if data.get("iss") not in (None, _ISSUER):
        raise _unauthorized("Invalid token issuer")
    if not isinstance(data.get("exp"), int) or data["exp"] < int(time.time()):
        raise _unauthorized("Token expired")
    if not isinstance(data.get("sub"), str):
        raise _unauthorized("Invalid token subject")
    return data


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials:
        raise _unauthorized("Missing authorization token")
    payload = decode_access_token(credentials.credentials)
    user = db.get(User, payload["sub"])
    if not user:
        raise _unauthorized("User not found")
    return user


def create_admin_token(username: str, ttl_seconds: int | None = None) -> str:
    now = int(time.time())
    header = _b64url_encode(json.dumps(_JWT_HEADER, separators=(",", ":")).encode())
    payload = _b64url_encode(
        json.dumps(
            {
                "sub": f"admin:{username}",
                "role": "admin",
                "username": username,
                "iss": _ISSUER,
                "iat": now,
                "exp": now + (ttl_seconds or settings.admin_jwt_ttl_seconds),
                "jti": uuid.uuid4().hex,
            },
            separators=(",", ":"),
        ).encode()
    )
    return f"{header}.{payload}.{_sign(f'{header}.{payload}'.encode())}"


def require_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict:
    if not credentials:
        raise _unauthorized("Missing authorization token")
    payload = decode_access_token(credentials.credentials)
    if payload.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )
    return payload


# ---------------------------------------------------------------------------
# OTP helpers
# ---------------------------------------------------------------------------


def generate_otp() -> str:
    """Cryptographically secure 6-digit OTP."""
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_otp(phone: str, code: str) -> str:
    """Keyed hash so a database leak does not reveal active OTPs."""
    return hmac.new(settings.jwt_secret.encode(), f"otp:{phone}:{code}".encode(), hashlib.sha256).hexdigest()


def normalize_phone(raw: str) -> str | None:
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    if len(digits) != 10 or digits[0] not in "6789":
        return None
    return digits
