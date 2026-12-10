from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from dotenv import load_dotenv

_BACKEND_ENV = Path(__file__).resolve().parents[1] / ".env"
load_dotenv(dotenv_path=_BACKEND_ENV)
load_dotenv()


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_anon_key: str
    supabase_service_role_key: str
    supabase_jwt_secret: str
    supabase_storage_bucket: str
    gemini_api_key: str
    gemini_vision_model: str
    gemini_text_model: str
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_password: str
    smtp_from: str
    n8n_webhook_url: str
    clue_encryption_key: str
    recovery_hash_secret: str
    app_env: str
    cors_origins: tuple[str, ...]
    log_level: str

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)

    @property
    def is_gemini_configured(self) -> bool:
        return bool(self.gemini_api_key)

    @property
    def is_smtp_configured(self) -> bool:
        return bool(self.smtp_host)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    origins = tuple(o.strip() for o in raw_origins.split(",") if o.strip())
    return Settings(
        supabase_url=os.getenv("SUPABASE_URL", "").strip(),
        supabase_anon_key=os.getenv("SUPABASE_ANON_KEY", "").strip(),
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        supabase_jwt_secret=os.getenv("SUPABASE_JWT_SECRET", "").strip(),
        supabase_storage_bucket=os.getenv("SUPABASE_STORAGE_BUCKET", "item-images").strip(),
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        gemini_vision_model=os.getenv("GEMINI_VISION_MODEL", "gemini-2.5-flash").strip(),
        gemini_text_model=os.getenv("GEMINI_TEXT_MODEL", "gemini-2.5-flash").strip(),
        smtp_host=os.getenv("SMTP_HOST", "").strip(),
        smtp_port=int(os.getenv("SMTP_PORT", "587")),
        smtp_user=os.getenv("SMTP_USER", "").strip(),
        smtp_password=os.getenv("SMTP_PASSWORD", "").strip(),
        smtp_from=os.getenv("SMTP_FROM", "noreply@findora.local").strip(),
        n8n_webhook_url=os.getenv("N8N_WEBHOOK_URL", "").strip(),
        clue_encryption_key=os.getenv("CLUE_ENCRYPTION_KEY", "").strip(),
        recovery_hash_secret=os.getenv(
            "RECOVERY_HASH_SECRET", "findora-dev-recovery-secret-change-in-prod"
        ).strip(),
        app_env=os.getenv("APP_ENV", "development").strip(),
        cors_origins=origins,
        log_level=os.getenv("LOG_LEVEL", "INFO").strip().upper(),
    )
