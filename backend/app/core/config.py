"""Typed application settings loaded from environment variables (pydantic-settings)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/.env, resolved from this file so scripts work from any working directory
BACKEND_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BACKEND_DIR / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # App
    app_name: str = "zoroMv"
    app_env: Literal["development", "staging", "production"] = "development"
    debug: bool = False
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    api_v1_prefix: str = "/api/v1"
    cors_origins: list[str] = ["http://localhost:5173"]

    # Render sets RENDER=true on everything it runs.
    render: bool = False
    # Header holding the visitor's address, set by a proxy that overwrites what visitors send.
    # Only needed behind a proxy other than Render's.
    client_ip_header: str | None = None

    # MongoDB
    mongodb_uri: SecretStr
    mongodb_db_name: str = Field(default="zoromv", min_length=1)

    # Auth
    # Service account key from the Firebase console (Project settings > Service accounts).
    # A relative path starts at backend/. On Render: a Secret File under /etc/secrets/.
    firebase_credentials_file: Path = Path("secrets/zoromv-firebase.json")

    # TMDB
    tmdb_api_key: SecretStr
    tmdb_base_url: str = "https://api.tmdb.org/3"
    tmdb_image_base_url: str = "https://image.tmdb.org/t/p"
    tmdb_timeout_seconds: float = 10
    catalog_cache_ttl_seconds: int = 3600

    @property
    def is_production(self) -> bool:
        # A forgotten APP_ENV must not publish the docs or debug output of the live site.
        return self.app_env == "production" or self.render

    @property
    def trusted_ip_header(self) -> str | None:
        # Render is behind Cloudflare, which always sets this one itself.
        return self.client_ip_header or ("cf-connecting-ip" if self.render else None)

    @field_validator("firebase_credentials_file")
    @classmethod
    def _from_backend_dir(cls, path: Path) -> Path:
        return BACKEND_DIR / path  # an absolute path stays as it is


@lru_cache
def get_settings() -> Settings:
    """Settings are read once and reused; call get_settings.cache_clear() in tests."""
    return Settings()
