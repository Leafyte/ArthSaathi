import logging
import httpx
from app.config import settings

log = logging.getLogger("arthsaathi.sms")


class OtpDeliveryError(Exception):
    pass


async def send_otp_sms(phone10: str, code: str) -> None:
    """Deliver an OTP by SMS. Only used when OTP_DELIVERY=twilio."""
    if settings.otp_delivery != "twilio":
        return
    url = f"https://api.twilio.com/2010-04-01/Accounts/{settings.twilio_account_sid}/Messages.json"
    body = f"{code} is your ArthSaathi login code. It expires in {settings.otp_ttl_seconds // 60} minutes. Do not share it."
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                auth=(settings.twilio_account_sid, settings.twilio_auth_token),
                data={"To": f"+91{phone10}", "From": settings.twilio_from_number, "Body": body},
            )
            resp.raise_for_status()
    except httpx.HTTPError as exc:
        log.warning("Twilio SMS delivery failed: %s", type(exc).__name__)
        raise OtpDeliveryError("SMS delivery failed") from exc
