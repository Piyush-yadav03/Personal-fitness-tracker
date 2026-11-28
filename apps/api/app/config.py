import os
from functools import lru_cache

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def _default_database_url() -> str:
    if os.environ.get("VERCEL") == "1":
        # Vercel's writable filesystem is ephemeral; production should set a durable DB URL.
        return "sqlite:////tmp/athleteos.db"
    return "sqlite:///./athleteos.db"


class Settings(BaseSettings):
    app_env: str = Field(
        default_factory=lambda: "production" if os.environ.get("VERCEL") == "1" else "development"
    )
    app_name: str = "AthleteOS API"
    api_prefix: str = "/api/v1"
    web_origin: str = "http://localhost:3000"
    database_url: str = Field(
        default_factory=_default_database_url,
        validation_alias=AliasChoices(
            "DATABASE_URL",
            "POSTGRES_URL",
            "POSTGRES_PRISMA_URL",
            "POSTGRES_URL_NON_POOLING",
            "NEON_DATABASE_URL",
        ),
    )
    turso_database_url: str | None = None
    turso_auth_token: str | None = None
    redis_url: str = "redis://localhost:6379/0"
    session_secret: str = "local-development-secret-change-before-deploy"
    session_cookie_secure: bool = Field(default_factory=lambda: os.environ.get("VERCEL") == "1")
    session_ttl_hours: int = 168
    auto_create_db: bool = True

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
