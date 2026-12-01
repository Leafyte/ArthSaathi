from pydantic_settings import BaseSettings, SettingsConfigDict

INSECURE_DEFAULT_SECRET = "dev-insecure-secret-change-in-production"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # development | production
    app_env: str = "development"
    database_url: str = "sqlite:///./arthsaathi.db"
    jwt_secret: str = INSECURE_DEFAULT_SECRET
    jwt_ttl_seconds: int = 86400 * 7
    use_mocks: bool = True

    # Comma-separated list of allowed browser origins (same-origin web build needs none).
    cors_origins: str = ""

    # OTP delivery: "demo" shows the random one-time code on screen (no SMS gateway),
    # "twilio" sends a real SMS via Twilio Programmable Messaging.
    otp_delivery: str = "demo"
    otp_ttl_seconds: int = 300
    otp_max_attempts: int = 5
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_from_number: str = ""

    # Requests per minute per client IP on /auth/* endpoints, and on everything else.
    auth_rate_limit_per_min: int = 30
    api_rate_limit_per_min: int = 300
    max_request_bytes: int = 8 * 1024 * 1024

    asr_provider: str = "mock"  # mock | gemini | bhashini | sarvam
    bhashini_api_key: str = ""
    sarvam_api_key: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.8-flash"

    # Folder containing the exported Expo web build (served at "/").
    web_dist_dir: str = ""
    enable_docs: bool = True

    # Admin Panel credentials (set ADMIN_PASSWORD in Render env vars for production).
    admin_username: str = "admin"
    admin_password: str = ""
    admin_jwt_ttl_seconds: int = 86400

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def effective_admin_password(self) -> str:
        if self.admin_password.strip():
            return self.admin_password.strip()
        # Local development convenience default; production requires explicit ADMIN_PASSWORD.
        return "" if self.is_production else "arthsaathi-admin"

    @property
    def clean_gemini_api_key(self) -> str:
        return self.gemini_api_key.strip()

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def sqlalchemy_url(self) -> str:
        # Render/Heroku style URLs use postgres:// which SQLAlchemy 2 no longer accepts.
        url = self.database_url
        if url.startswith("postgres://"):
            url = "postgresql+psycopg2://" + url[len("postgres://"):]
        elif url.startswith("postgresql://"):
            url = "postgresql+psycopg2://" + url[len("postgresql://"):]
        return url

    def validate_for_production(self) -> None:
        if not self.is_production:
            return
        problems = []
        if self.jwt_secret == INSECURE_DEFAULT_SECRET or len(self.jwt_secret) < 32:
            problems.append("JWT_SECRET must be set to a random value of at least 32 characters")
        if self.use_mocks:
            problems.append("USE_MOCKS must be false in production")
        if self.otp_delivery == "twilio" and not (
            self.twilio_account_sid and self.twilio_auth_token and self.twilio_from_number
        ):
            problems.append("OTP_DELIVERY=twilio requires TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER")
        if problems:
            raise RuntimeError("Insecure production configuration: " + "; ".join(problems))


settings = Settings()
