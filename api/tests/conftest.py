"""Every storage test runs on SQLite, and on PostgreSQL when TEST_POSTGRES_URL is set."""

from __future__ import annotations

import os
import time
from collections.abc import Iterator
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import pytest
from fastapi.testclient import TestClient

from sushifinder.config import REPO_DIR, Settings
from sushifinder.embeddings import OnnxEmbedder
from sushifinder.main import create_app
from sushifinder.ontology import Ontology
from sushifinder.store import Store, open_store

DATA = REPO_DIR / "data"
MODEL = Settings().model_dir
POSTGRES = os.environ.get("TEST_POSTGRES_URL")


def _own_postgres(url: str) -> str:
    """Give each parallel test worker a database of its own."""
    import psycopg

    worker = os.environ.get("PYTEST_XDIST_WORKER")
    if not worker:
        return url
    name = f"{psycopg.conninfo.conninfo_to_dict(url)['dbname']}_{worker}"
    with psycopg.connect(url, autocommit=True) as db:
        if not db.execute("SELECT 1 FROM pg_database WHERE datname = %s", [name]).fetchone():
            db.execute(f'CREATE DATABASE "{name}"')
    parts = urlsplit(url)
    return urlunsplit(parts._replace(path=f"/{name}"))


def _empty_postgres(url: str) -> None:
    import psycopg

    with psycopg.connect(url, autocommit=True) as db:
        tables = db.execute(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
            "AND tablename <> 'spatial_ref_sys'"
        ).fetchall()
        for (table,) in tables:
            db.execute(f'DROP TABLE "{table}" CASCADE')


@pytest.fixture(params=["sqlite", pytest.param("postgres", marks=pytest.mark.postgres)])
def database_url(request: pytest.FixtureRequest, tmp_path: Path) -> str:
    if request.param == "sqlite":
        return str(tmp_path / "test.db")
    if not POSTGRES:
        pytest.skip("TEST_POSTGRES_URL is not set")
    url = _own_postgres(POSTGRES)
    _empty_postgres(url)
    return url


@pytest.fixture
def store(database_url: str) -> Iterator[Store]:
    with open_store(database_url) as store:
        store.migrate()
        store.seed(DATA)
        yield store


@pytest.fixture(scope="session")
def ontology() -> Ontology:
    return Ontology.load(DATA)


@pytest.fixture(scope="session")
def embedder() -> OnnxEmbedder:
    if not (MODEL / "model.onnx").is_file():
        if os.environ.get("CI"):
            pytest.fail("The embedding model is missing. Run python -m sushifinder.fetch_model")
        pytest.skip("The embedding model has not been downloaded")
    return OnnxEmbedder(MODEL, name="gte-small")


def finish(client: TestClient, job_id: str, timeout: float = 20) -> dict:
    """Wait for a background job and return how it ended."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["status"] in ("done", "failed"):
            return job
        time.sleep(0.05)
    raise AssertionError("the job did not finish")


@pytest.fixture
def client(database_url: str, embedder: OnnxEmbedder) -> Iterator[TestClient]:
    with TestClient(create_app(Settings(database_url=database_url), embedder)) as client:
        yield client
