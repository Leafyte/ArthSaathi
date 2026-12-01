from abc import ABC, abstractmethod
import base64
import logging
import re
import httpx
from app.config import settings

log = logging.getLogger("arthsaathi.asr")

FALLBACK_FLASH_MODELS = [
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
]


def is_vertex_express_key(api_key: str) -> bool:
    """Vertex AI Express Mode API keys use the 'AQ.' prefix and aiplatform.googleapis.com."""
    return api_key.startswith("AQ.")


def gemini_generate_url(model: str, api_key: str) -> str:
    if is_vertex_express_key(api_key):
        return f"https://aiplatform.googleapis.com/v1/publishers/google/models/{model}:generateContent"
    return f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


class ASRProvider(ABC):
    @abstractmethod
    async def transcribe(self, audio_bytes: bytes, language: str = "kn") -> str:
        raise NotImplementedError


class MockASRProvider(ASRProvider):
    async def transcribe(self, audio_bytes: bytes, language: str = "kn") -> str:
        # Allow UTF-8 text payload in tests/mocks for deterministic verification
        try:
            decoded = audio_bytes.decode("utf-8").strip()
            if decoded and len(decoded) < 200 and decoded.isprintable():
                return decoded
        except UnicodeDecodeError:
            pass
        if language == "kn":
            return "Petrol ge nooru ippathu rupayi kharchu aayitu"
        return "Swiggy payout 950 bandide"


class BhashiniASRProvider(ASRProvider):
    """Bhashini ULCA ASR pipeline adapter (requires BHASHINI_API_KEY)."""

    async def transcribe(self, audio_bytes: bytes, language: str = "kn") -> str:
        if not settings.bhashini_api_key:
            return await MockASRProvider().transcribe(audio_bytes, language)
        b64 = base64.b64encode(audio_bytes).decode("ascii")
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://dhruva-api.bhashini.gov.in/services/inference/pipeline",
                headers={"Authorization": settings.bhashini_api_key},
                json={
                    "pipelineTasks": [
                        {
                            "taskType": "asr",
                            "config": {"language": {"sourceLanguage": language}},
                        }
                    ],
                    "inputData": {"audio": [{"audioContent": b64}]},
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return data["pipelineResponse"][0]["output"][0]["source"]


class SarvamASRProvider(ASRProvider):
    """Sarvam AI Saarika ASR adapter (requires SARVAM_API_KEY)."""

    async def transcribe(self, audio_bytes: bytes, language: str = "kn") -> str:
        if not settings.sarvam_api_key:
            return await MockASRProvider().transcribe(audio_bytes, language)
        lang_code = "kn-IN" if language == "kn" else "en-IN"
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://api.sarvam.ai/speech-to-text",
                headers={"api-subscription-key": settings.sarvam_api_key},
                data={"language_code": lang_code, "model": "saarika:v2"},
                files={"file": ("audio.m4a", audio_bytes, "audio/m4a")},
            )
            resp.raise_for_status()
            return resp.json().get("transcript", "")


class ASRError(Exception):
    def __init__(self, status_code: int, message: str) -> None:
        self.status_code = status_code
        self.message = message
        super().__init__(f"HTTP {status_code}: {message}")


class GeminiASRProvider(ASRProvider):
    """Speech-to-text using Gemini multimodal audio understanding (supports AI Studio & Vertex Express keys)."""

    def __init__(self, mime_type: str = "audio/mp4") -> None:
        self.mime_type = mime_type

    async def _discover_flash_models(self) -> list[str]:
        api_key = settings.clean_gemini_api_key
        if is_vertex_express_key(api_key):
            return list(FALLBACK_FLASH_MODELS)
        url = "https://generativelanguage.googleapis.com/v1beta/models"
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(url, headers={"x-goog-api-key": api_key})
            if resp.status_code >= 400:
                return list(FALLBACK_FLASH_MODELS)
            models = resp.json().get("models", [])
        candidates = [
            m.get("name", "").removeprefix("models/")
            for m in models
            if "generateContent" in m.get("supportedGenerationMethods", [])
            and "flash" in m.get("name", "").lower()
            and "tts" not in m.get("name", "").lower()
            and "image" not in m.get("name", "").lower()
            and "live" not in m.get("name", "").lower()
        ]

        def _score(name: str) -> tuple:
            nums = tuple(int(x) for x in re.findall(r"\d+", name))
            return (
                nums,
                "preview" not in name and "exp" not in name,
                "lite" not in name,
                name,
            )

        candidates.sort(key=_score, reverse=True)
        return candidates or list(FALLBACK_FLASH_MODELS)

    async def _call_gemini(self, model: str, payload: dict) -> dict:
        api_key = settings.clean_gemini_api_key
        url = gemini_generate_url(model, api_key)
        req_payload = dict(payload)
        used_thinking = "gemini-3" in model
        if used_thinking:
            gen_cfg = dict(req_payload.get("generationConfig", {}))
            gen_cfg["thinkingConfig"] = {"thinkingLevel": "low"}
            req_payload["generationConfig"] = gen_cfg
        async with httpx.AsyncClient(timeout=20.0) as client:
            for attempt in range(2):
                try:
                    resp = await client.post(
                        url, json=req_payload, headers={"x-goog-api-key": api_key}
                    )
                except httpx.TimeoutException:
                    log.warning("Gemini ASR %s timed out", model)
                    raise ASRError(504, f"{model} timed out") from None
                if resp.status_code < 400:
                    return resp.json()
                err_msg = ""
                try:
                    err_msg = str(resp.json().get("error", {}).get("message", ""))[:180]
                except Exception:
                    err_msg = resp.text[:180]
                if attempt == 0 and used_thinking and resp.status_code == 400 and "thinking" in err_msg.lower():
                    req_payload = dict(payload)
                    continue
                log.warning("Gemini ASR %s returned %s: %s", model, resp.status_code, err_msg)
                raise ASRError(resp.status_code, err_msg or "Gemini request failed")
        raise ASRError(500, "Gemini request failed")

    async def transcribe(self, audio_bytes: bytes, language: str = "kn") -> str:
        if not settings.clean_gemini_api_key:
            return await MockASRProvider().transcribe(audio_bytes, language)
        lang_hint = (
            "Kannada, Kanglish (Kannada written in Latin script) or English"
            if language == "kn"
            else "English or Kanglish"
        )
        prompt = (
            f"Transcribe this short voice note spoken in {lang_hint}. "
            "Write Kannada words in Latin script (Kanglish) and numbers as digits when spoken as numbers. "
            "Return ONLY the transcript text, nothing else. If there is no speech, return an empty string."
        )
        payload = {
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {"text": prompt},
                        {
                            "inlineData": {
                                "mimeType": self.mime_type,
                                "data": base64.b64encode(audio_bytes).decode("ascii"),
                            }
                        },
                    ],
                }
            ],
            "generationConfig": {"temperature": 0.0},
        }
        try:
            data = await self._call_gemini(settings.gemini_model, payload)
        except ASRError as exc:
            if exc.status_code not in (404, 429, 500, 503, 504):
                raise
            best_exc = exc
            tried = 0
            for alt in await self._discover_flash_models():
                if alt == settings.gemini_model:
                    continue
                tried += 1
                try:
                    data = await self._call_gemini(alt, payload)
                    break
                except ASRError as alt_exc:
                    if alt_exc.status_code != 404 or best_exc.status_code == 404:
                        best_exc = alt_exc
                    if alt_exc.status_code not in (404, 429, 500, 503, 504) or tried >= 4:
                        raise best_exc from None
            else:
                raise best_exc
        parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        return "".join(p.get("text", "") for p in parts).strip()


def get_asr_provider(mime_type: str | None = None) -> ASRProvider:
    if settings.use_mocks or settings.asr_provider == "mock":
        return MockASRProvider()
    if settings.asr_provider == "gemini":
        return GeminiASRProvider(mime_type or "audio/mp4")
    if settings.asr_provider == "sarvam":
        return SarvamASRProvider()
    if settings.asr_provider == "bhashini":
        return BhashiniASRProvider()
    return MockASRProvider()
