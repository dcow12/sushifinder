from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from sushifinder.config import API_DIR, Settings
from sushifinder.embeddings import OnnxEmbedder
from sushifinder.main import create_app

ME = {"X-Visitor": "visitor-aaaaaaaaaaaa"}
SOMEONE_ELSE = {"X-Visitor": "visitor-bbbbbbbbbbbb"}


def save(client: TestClient, query: str, headers: dict = ME, **body: object) -> dict:
    response = client.post("/api/alerts", json={"query": query, **body}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def deliver(client: TestClient, timeout: float = 10) -> dict:
    """Add the next sample delivery and wait for its alert check."""
    drop = client.post("/api/demo/drops").json()
    deadline = time.monotonic() + timeout
    while drop["jobId"] and time.monotonic() < deadline:
        job = client.get(f"/api/jobs/{drop['jobId']}").json()
        if job["status"] in ("done", "failed"):
            assert job["status"] == "done", job
            return drop | {"notified": job["result"]["notified"]}
        time.sleep(0.05)
    assert not drop["jobId"], "the alert check did not finish"
    return drop


def inbox(client: TestClient, headers: dict = ME) -> dict:
    return client.get("/api/inbox", headers=headers).json()


def test_a_new_line_reaches_only_the_alerts_it_answers(client: TestClient) -> None:
    save(client, "nodoguro")
    save(client, "uni")
    save(client, "nodoguro", SOMEONE_ELSE, params={"pc": "10"})
    assert inbox(client) == {"unread": 0, "entries": []}

    drop = deliver(client)
    assert (drop["added"], drop["notified"]) == ("Nodoguro Nigiri", 1)

    found = inbox(client)
    assert found["unread"] == 1
    entry = found["entries"][0]
    assert entry["alerts"] == ["nodoguro"]
    assert entry["result"]["menuText"].startswith("This week only")
    assert entry["result"]["restaurant"]["name"] == "Sushi Restaurant B"
    assert inbox(client, SOMEONE_ELSE)["entries"] == []


def test_alerts_by_meaning_distance_and_season(client: TestClient) -> None:
    save(client, "torched crispy skin fish", params={"mi": "5"})
    save(client, "fatty tuna", seasonalOnly=True)
    deliver(client)  # Nodoguro at B, 4.1 mi: torched, close enough.
    deliver(client)  # Kinmedai at G, 9.9 mi: too far.
    deliver(client)  # Otoro at E: not marked as seasonal.
    assert [e["result"]["id"] for e in inbox(client)["entries"]] == ["b-nodoguro-nigiri"]


def test_reading_and_repeats(client: TestClient) -> None:
    save(client, "rare fish")
    save(client, "nodoguro")
    deliver(client)
    deliver(client)
    entries = inbox(client)["entries"]
    assert [len(e["alerts"]) for e in entries] == [1, 2]
    first = client.post("/api/inbox/read", json={"ids": [entries[0]["id"]]}, headers=ME).json()
    assert first["unread"] == 1
    assert client.post("/api/inbox/read", json={}, headers=SOMEONE_ELSE).json()["unread"] == 0
    assert inbox(client)["unread"] == 1
    assert client.post("/api/inbox/read", json={}, headers=ME).json()["unread"] == 0


def test_deliveries_run_out_and_can_be_taken_back(client: TestClient) -> None:
    drops = [deliver(client) for _ in range(7)]
    assert [d["remaining"] for d in drops] == [5, 4, 3, 2, 1, 0, 0]
    assert drops[-1]["added"] is None
    assert client.delete("/api/demo/drops").status_code == 204
    assert len(client.get("/api/catalog").json()["items"]) == 81


def test_limits(client: TestClient) -> None:
    alert = save(client, "uni")
    assert alert["matchingNow"] == 4
    again = client.post("/api/alerts", json={"query": "Uni"}, headers=ME)
    assert (again.status_code, again.json()["detail"]) == (409, "You already have this alert.")
    assert client.post("/api/alerts", json={"query": "  "}, headers=ME).status_code == 422
    assert (
        client.post("/api/alerts", json={"query": "pepperoni pizza"}, headers=ME).status_code == 422
    )
    package = client.post("/api/alerts", json={"query": "unlimited bluefin"}, headers=ME)
    assert package.json()["detail"] == "Alerts watch single dishes, not AYCE packages."
    assert client.get("/api/alerts").status_code == 422
    assert client.get("/api/alerts", headers={"X-Visitor": "short"}).status_code == 400
    stranger = client.delete(f"/api/alerts/{alert['id']}", headers=SOMEONE_ELSE)
    assert stranger.status_code == 404
    assert client.delete(f"/api/alerts/{alert['id']}", headers=ME).status_code == 204
    assert client.get("/api/alerts", headers=ME).json() == []


@pytest.mark.redis
@pytest.mark.parametrize(
    "query", ["california roll", "omakase", "vegan", "こんにちは", "pepperoni pizza"]
)
def test_alerts_that_could_never_match_are_refused(client: TestClient, query: str) -> None:
    assert client.get("/api/search", params={"q": query}).json()["answerable"] is False
    response = client.post("/api/alerts", json={"query": query}, headers=ME)
    assert response.status_code == 422
    assert "never match" in response.json()["detail"]


@pytest.mark.parametrize(
    "query", ["otoro under $1", "mackerel, not cured", "no shellfish", "crab", "omakase or uni"]
)
def test_alerts_that_wait_for_something_are_kept(client: TestClient, query: str) -> None:
    save(client, query)


def test_the_same_flow_through_celery_and_redis(tmp_path: Path, embedder: OnnxEmbedder) -> None:
    redis_url = os.environ.get("TEST_REDIS_URL")
    if not redis_url:
        pytest.skip("TEST_REDIS_URL is not set")
    settings = Settings(database_url=str(tmp_path / "celery.db"), redis_url=redis_url)
    environment = {
        **os.environ,
        "SUSHI_DATABASE_URL": settings.database_url,
        "SUSHI_REDIS_URL": redis_url,
    }
    with TestClient(create_app(settings, embedder)) as client:
        assert client.get("/api/health").json()["jobs"] == "celery"
        command = ["celery", "-A", "sushifinder.worker", "worker", "--pool=solo", "-l", "warning"]
        worker = subprocess.Popen([sys.executable, "-m", *command], cwd=API_DIR, env=environment)
        try:
            save(client, "nodoguro")
            assert deliver(client, timeout=40)["notified"] == 1
            assert inbox(client)["unread"] == 1
        finally:
            worker.terminate()
            worker.wait(15)


@pytest.mark.redis
def test_a_removed_alert_comes_back_with_what_it_found(client: TestClient) -> None:
    alert = save(client, "otoro")
    while not inbox(client)["entries"]:
        assert deliver(client)["jobId"], "no delivery had otoro"
    before = inbox(client)
    url = f"/api/alerts/{alert['id']}"
    assert client.delete(url, headers=ME).status_code == 204
    assert client.get("/api/alerts", headers=ME).json() == []
    assert inbox(client)["entries"] == []
    assert client.delete(url, headers=ME).status_code == 404
    assert client.post(f"{url}/restore", headers=SOMEONE_ELSE).status_code == 404
    back = client.post(f"{url}/restore", headers=ME)
    assert back.status_code == 200
    assert (back.json()["id"], back.json()["createdAt"]) == (alert["id"], alert["createdAt"])
    assert inbox(client) == before
    assert client.post(f"{url}/restore", headers=ME).status_code == 404


def test_a_database_from_before_undo_gets_the_new_column(tmp_path: Path) -> None:
    import sqlite3

    from sushifinder.store.sqlite import SqliteStore

    path = tmp_path / "old.db"
    with sqlite3.connect(path) as old:
        old.execute(
            "CREATE TABLE alerts (id TEXT PRIMARY KEY, visitor TEXT, query TEXT, params TEXT,"
            " seasonal_only INTEGER, created_at TEXT)"
        )
        old.execute("INSERT INTO alerts VALUES ('a', 'v', 'uni', '{}', 0, '2026-01-01')")
    store = SqliteStore(path)
    store.migrate()
    store.migrate()
    assert [a.query for a in store.alerts("v")] == ["uni"]
    assert store.delete_alert("v", "a") and store.alerts("v") == []
    assert store.restore_alert("v", "a") and len(store.alerts("v")) == 1
