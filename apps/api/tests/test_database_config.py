import pytest

from app.db import build_engine_options


def test_turso_engine_uses_libsql_dialect_and_auth_token():
    engine_url, connect_args = build_engine_options(
        "libsql://gym-example.turso.io",
        "secret-token",
    )

    assert engine_url == "sqlite+libsql://gym-example.turso.io?secure=true"
    assert connect_args == {"auth_token": "secret-token"}


def test_turso_engine_requires_an_auth_token():
    with pytest.raises(RuntimeError, match="TURSO_AUTH_TOKEN"):
        build_engine_options("libsql://gym-example.turso.io")


def test_local_sqlite_keeps_thread_compatibility_option():
    engine_url, connect_args = build_engine_options("sqlite:///./athleteos.db")

    assert engine_url == "sqlite:///./athleteos.db"
    assert connect_args == {"check_same_thread": False}


@pytest.mark.parametrize(
    "database_url",
    [
        "postgres://user:password@db.example.com/athleteos",
        "postgresql://user:password@db.example.com/athleteos",
    ],
)
def test_postgres_urls_use_installed_psycopg_driver(database_url: str):
    engine_url, connect_args = build_engine_options(database_url)

    assert engine_url == "postgresql+psycopg://user:password@db.example.com/athleteos"
    assert connect_args == {}


def test_vercel_postgres_environment_alias_is_supported(monkeypatch: pytest.MonkeyPatch):
    from app.config import Settings

    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("POSTGRES_URL", "postgres://user:password@db.example.com/athleteos")

    settings = Settings(_env_file=None)

    assert settings.database_url == "postgres://user:password@db.example.com/athleteos"
