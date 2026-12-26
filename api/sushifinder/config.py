"""Settings, read from the environment or api/.env."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

API_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = API_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SUSHI_", env_file=API_DIR / ".env", extra="ignore"
    )

    #: A file path for SQLite, or a postgresql:// address.
    database_url: str = str(API_DIR / ".data" / "sushifinder.db")
    #: Set to use Celery for background jobs. Without it they run in this process.
    redis_url: str | None = None
    #: An Anthropic API key. Set it to have Claude read menu photos instead of the local reader.
    vision_key: SecretStr | None = None
    #: Address of the C# service in pricing/, such as http://127.0.0.1:5080. It then adds up
    #: orders. Without it, or while it does not answer, Python does the same.
    pricing_url: str | None = None
    #: Opens the admin page. Without it the page and its routes stay closed.
    admin_secret: SecretStr | None = None
    data_dir: Path = REPO_DIR / "data"
    model_dir: Path = API_DIR / ".models" / "gte-small"


@lru_cache
def get_settings() -> Settings:
    return Settings()
