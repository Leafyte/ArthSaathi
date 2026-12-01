from abc import ABC, abstractmethod
import json
import re
import httpx
from pydantic import BaseModel, Field, ValidationError
from app.config import settings
from app.schemas import VoiceParseResponse
from app.services.asr import FALLBACK_FLASH_MODELS, gemini_generate_url


class ExtractedEntity(BaseModel):
    type: str = Field(pattern="^(income|expense)$")
    amount_rupees: float | None = Field(default=None, ge=0)
    category: str
    payment_mode: str = Field(default="cash", pattern="^(cash|upi)$")
    confidence: float = Field(default=0.85, ge=0.0, le=1.0)


GEMINI_SYSTEM_PROMPT = """You are a financial transaction parser for Karnataka gig workers speaking Kannada, Kanglish, or English.
Return ONLY a single raw JSON object with NO markdown fences, NO backticks, and NO explanation.
Schema:
{"type": "income"|"expense", "amount_rupees": number|null, "category": "delivery_payout"|"daily_earning"|"tips"|"other_income"|"fuel"|"food"|"stock"|"rent"|"emi"|"utilities"|"medical"|"maintenance"|"family"|"other_expense", "payment_mode": "cash"|"upi", "confidence": 0.0-1.0}
Examples:
- "Petrol ge nooru ippathu rupayi kharchu aayitu" -> {"type":"expense","amount_rupees":120,"category":"fuel","payment_mode":"cash","confidence":0.95}
- "Swiggy payout 950 bandide" -> {"type":"income","amount_rupees":950,"category":"delivery_payout","payment_mode":"upi","confidence":0.96}
- "Nanna ivattina earning 850 rupees" -> {"type":"income","amount_rupees":850,"category":"daily_earning","payment_mode":"cash","confidence":0.92}
- "Evening earnings 650 cash" -> {"type":"income","amount_rupees":650,"category":"daily_earning","payment_mode":"cash","confidence":0.95}
"""


def strip_markdown_fences(raw: str) -> str:
    cleaned = raw.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


UNITS = {
    "ondu": 1, "eradu": 2, "mooru": 3, "nalku": 4, "aidu": 5, "aaru": 6, "elu": 7, "entu": 8, "ombattu": 9,
    "hattu": 10, "ippathu": 20, "muvvathu": 30, "nalvathu": 40, "aivathu": 50,
    "arvathu": 60, "eppathu": 70, "embathu": 80, "tombathu": 90,
}
MULTIPLIERS = {"nooru": 100, "noora": 100, "saavira": 1000, "hundred": 100, "thousand": 1000}


def _extract_amount(transcript: str) -> float | None:
    m = re.search(r"(\d[\d,]*(?:\.\d{1,2})?)", transcript)
    if m:
        return float(m.group(1).replace(",", ""))
    tokens = re.findall(r"[a-z]+", transcript.lower())
    total, current, found = 0, 0, False
    for tok in tokens:
        if tok in UNITS:
            current += UNITS[tok]
            found = True
        elif tok in MULTIPLIERS:
            mult = MULTIPLIERS[tok]
            if mult == 1000:
                total += (current or 1) * 1000
                current = 0
            else:
                current = (current or 1) * 100
            found = True
    val = total + current
    return float(val) if found and val > 0 else None


class IntentExtractor(ABC):
    @abstractmethod
    async def extract(self, transcript: str) -> VoiceParseResponse:
        raise NotImplementedError


class MockIntentExtractor(IntentExtractor):
    async def extract(self, transcript: str) -> VoiceParseResponse:
        lower = transcript.lower()
        amount_rs = _extract_amount(transcript)
        amount_paise = int(round(amount_rs * 100)) if amount_rs is not None else None

        is_income = any(k in lower for k in ["payout", "earning", "bandide", "income", "received", "sampadane"])
        tx_type = "income" if is_income else "expense"

        if tx_type == "income":
            category = "delivery_payout" if any(k in lower for k in ["swiggy", "zomato", "uber", "payout"]) else "daily_earning"
        elif any(k in lower for k in ["petrol", "diesel", "fuel"]):
            category = "fuel"
        elif any(k in lower for k in ["food", "oota", "tiffin", "tea", "chai"]):
            category = "food"
        elif any(k in lower for k in ["stock", "hoovu", "flower"]):
            category = "stock"
        elif "rent" in lower or "badige" in lower:
            category = "rent"
        elif "emi" in lower:
            category = "emi"
        else:
            category = "other_expense"

        if "cash" in lower or "nagadu" in lower:
            payment_mode = "cash"
        elif any(k in lower for k in ["upi", "gpay", "phonepe", "paytm", "swiggy", "zomato", "payout"]):
            payment_mode = "upi"
        else:
            payment_mode = "cash"

        confidence = 0.92 if amount_paise is not None else 0.35
        return VoiceParseResponse(
            transcript=transcript,
            type=tx_type,  # type: ignore[arg-type]
            amount_paise=amount_paise,
            category=category,
            payment_mode=payment_mode,  # type: ignore[arg-type]
            confidence=confidence,
        )


class GeminiFlashIntentExtractor(IntentExtractor):
    async def extract(self, transcript: str) -> VoiceParseResponse:
        api_key = settings.clean_gemini_api_key
        if not api_key:
            return await MockIntentExtractor().extract(transcript)
        models_to_try = [settings.gemini_model] + [
            m for m in FALLBACK_FLASH_MODELS if m != settings.gemini_model
        ]
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                raw_text: str | None = None
                for model in models_to_try[:3]:
                    url = gemini_generate_url(model, api_key)
                    gen_cfg: dict = {"temperature": 0.0, "responseMimeType": "application/json"}
                    if "gemini-3" in model:
                        gen_cfg["thinkingConfig"] = {"thinkingLevel": "low"}
                    payload = {
                        "contents": [
                            {
                                "role": "user",
                                "parts": [{"text": f"{GEMINI_SYSTEM_PROMPT}\nTranscript: {transcript[:500]}"}],
                            }
                        ],
                        "generationConfig": gen_cfg,
                    }
                    resp = await client.post(url, json=payload, headers={"x-goog-api-key": api_key})
                    if resp.status_code in (404, 429, 503):
                        continue
                    resp.raise_for_status()
                    raw_text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                    break
                if not raw_text:
                    return await MockIntentExtractor().extract(transcript)
            parsed_json = json.loads(strip_markdown_fences(raw_text))
            entity = ExtractedEntity.model_validate(parsed_json)
            return VoiceParseResponse(
                transcript=transcript,
                type=entity.type,  # type: ignore[arg-type]
                amount_paise=int(round(entity.amount_rupees * 100)) if entity.amount_rupees is not None else None,
                category=entity.category,
                payment_mode=entity.payment_mode,  # type: ignore[arg-type]
                confidence=entity.confidence,
            )
        except (httpx.HTTPError, KeyError, json.JSONDecodeError, ValidationError):
            return await MockIntentExtractor().extract(transcript)


def get_intent_extractor() -> IntentExtractor:
    if settings.use_mocks or not settings.clean_gemini_api_key:
        return MockIntentExtractor()
    return GeminiFlashIntentExtractor()
