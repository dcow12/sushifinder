"""Contributions wait for a person, and the admin routes stay shut without a secret."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from sushifinder.config import Settings
from sushifinder.main import create_app
from sushifinder.real import desk as desk_module
from sushifinder.real.desk import Desk
from sushifinder.store import Store

ME = {"X-Visitor": "visitor-aaaaaaaaaaaa"}
OTHER = {"X-Visitor": "visitor-bbbbbbbbbbbb"}
KEY = {"X-Admin-Secret": "a long local secret"}


def open_app(database_url: str, secret: str | None) -> TestClient:
    settings = Settings(
        _env_file=None, database_url=database_url, admin_secret=secret, model_dir=Path("missing")
    )
    return TestClient(create_app(settings))


@pytest.fixture
def client(database_url: str) -> Iterator[TestClient]:
    with open_app(database_url, KEY["X-Admin-Secret"]) as client:
        yield client


@pytest.fixture
def place(client: TestClient) -> str:
    return client.get("/api/places/search").json()["results"][0]["place"]["id"]


ADMIN = [
    ("GET", "/api/admin/dashboard"),
    ("GET", "/api/admin/queue?kind=duplicate"),
    ("POST", "/api/admin/queue/x"),
    ("GET", "/api/admin/submissions"),
    ("POST", "/api/admin/submissions/x"),
]


@pytest.mark.parametrize("secret", [None, ""])
def test_admin_does_not_exist_without_a_secret(tmp_path: Path, secret: str | None) -> None:
    with open_app(str(tmp_path / "a.db"), secret) as client:
        for method, url in ADMIN:
            for headers in ({}, {"X-Admin-Secret": ""}, KEY):
                body = {"decision": "approved"} if method == "POST" else None
                assert client.request(method, url, json=body, headers=headers).status_code == 404


def test_admin_needs_the_right_secret(client: TestClient) -> None:
    for method, url in ADMIN:
        body = {"decision": "approved"} if method == "POST" else None
        for headers in ({}, {"X-Admin-Secret": "wrong"}, {"X-Admin-Secret": "caf\u00e9".encode()}):
            assert client.request(method, url, json=body, headers=headers).status_code == 401
    assert client.get("/api/admin/dashboard", headers=KEY).status_code == 200


def test_a_submission_is_hidden_until_approved(client: TestClient, place: str) -> None:
    sent = client.post(
        "/api/contributions",
        json={"kind": "price", "place": place, "details": {"item": "Otoro", "price": "9.50"}},
        headers=ME,
    )
    assert sent.status_code == 201, sent.text
    page = f"/api/places/{place}"
    assert client.get(page).json()["reports"] == []

    [waiting] = client.get("/api/admin/submissions", headers=KEY).json()
    assert waiting["details"] == {"item": "Otoro", "price": "9.50"}
    assert "visitor" not in waiting
    url = f"/api/admin/submissions/{waiting['id']}"
    assert client.post(url, json={"decision": "approved"}, headers=KEY).status_code == 204
    [report] = client.get(page).json()["reports"]
    assert (report["kind"], report["details"]["item"]) == ("price", "Otoro")
    assert set(report) == {"kind", "details", "sentOn"}

    # Reviewed things cannot be taken back by the sender, but a person can change their mind.
    gone = client.delete(f"/api/contributions/{waiting['id']}", headers=ME)
    assert gone.status_code == 404
    client.post(url, json={"decision": "pending"}, headers=KEY)
    assert client.get(page).json()["reports"] == []


def test_only_the_sender_can_take_it_back(client: TestClient, place: str) -> None:
    body = {"kind": "closed", "place": place}
    sent = client.post("/api/contributions", json=body, headers=ME).json()["id"]
    assert client.delete(f"/api/contributions/{sent}", headers=OTHER).status_code == 404
    assert client.delete(f"/api/contributions/{sent}", headers=ME).status_code == 204
    assert client.get("/api/admin/submissions", headers=KEY).json() == []


@pytest.mark.parametrize(
    "body",
    [
        {"kind": "price", "details": {"item": "Uni", "price": "9"}},
        {"kind": "price", "place": "PLACE", "details": {"item": "Uni"}},
        {"kind": "price", "place": "PLACE", "details": {"item": "Uni", "price": "cheap"}},
        {"kind": "outdated", "place": "PLACE", "details": {"email": "a@example.com"}},
        {"kind": "missing", "details": {"name": "Sushi Place"}},
        {"kind": "outdated", "place": "PLACE", "details": {"note": "x" * 301}},
        {"kind": "praise", "place": "PLACE"},
    ],
)
def test_turns_down_what_it_cannot_use(client: TestClient, place: str, body: dict) -> None:
    if body.get("place"):
        body = body | {"place": place}
    assert client.post("/api/contributions", json=body, headers=ME).status_code == 422


def test_unknown_places_and_floods(
    client: TestClient, place: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    unknown = {"kind": "closed", "place": "no-such-place"}
    assert client.post("/api/contributions", json=unknown, headers=ME).status_code == 404
    monkeypatch.setattr(desk_module, "MOST_A_DAY", 2)
    body = {"kind": "outdated", "place": place}
    codes = [client.post("/api/contributions", json=body, headers=ME).status_code for _ in "123"]
    assert codes == [201, 201, 429]
    monkeypatch.setattr(desk_module, "MOST_WAITING", 2)
    assert client.post("/api/contributions", json=body, headers=OTHER).status_code == 429


def test_decisions_outlive_the_queue_and_can_be_undone(store: Store, tmp_path: Path) -> None:
    doubt = {"place": "p", "text": "Tuna 9", "why": "No cut", "url": "https://a.example"}
    pair = {"id": "d1", "kind": "duplicate", "reason": "Same spot", "names": ["A", "B"]}
    pair |= {"places": ["a", "b"], "records": []}
    (tmp_path / "menu-review.json").write_text(json.dumps([doubt, doubt]))
    (tmp_path / "review.json").write_text(json.dumps([pair]))
    desk = Desk(store, tmp_path)
    first = desk.queue()[0]
    assert (first.id, first.kind, first.title) == ("d1", "duplicate", "A / B")
    assert len(desk.queue()) == 2
    desk.settle("d1", "approved")
    assert Desk(store, tmp_path).queue()[0].decision == "approved"
    desk.settle("d1", None)
    assert desk.queue()[0].decision is None


def test_usage_adds_up(store: Store, tmp_path: Path) -> None:
    desk = Desk(store, tmp_path)
    for failed, cost in ((False, 0.02), (True, 0.01), (False, 0)):
        desk.count_call("Claude", failed=failed, cost_usd=cost)
    [usage] = desk.usage()
    assert (usage.calls, usage.failed, usage.cost_usd) == (3, 1, 0.03)


def test_the_dashboard_counts_what_is_there(client: TestClient) -> None:
    board = client.get("/api/admin/dashboard", headers=KEY).json()
    assert board["places"] == sum(board["menus"].values())
    assert 0 < board["priced"] <= board["items"]
    assert sum(board["ages"].values()) == board["menus"]["read"]
    assert board["waiting"]["duplicates"] > 0
    assert {"street", "phone", "website", "hours"} >= set(board["missing"])
    assert {f["status"] for f in board["failures"]} <= {"unreachable", "gone", "scripts"}
