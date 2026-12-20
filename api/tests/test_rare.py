from __future__ import annotations

import logging

import pytest
from conftest import DATA, finish
from fastapi.testclient import TestClient

from sushifinder.store import Store

ME = {"X-Visitor": "visitor-aaaaaaaaaaaa"}
SOMEONE_ELSE = {"X-Visitor": "visitor-bbbbbbbbbbbb"}


def places(client: TestClient, cut: str, headers: dict | None = None) -> list[dict]:
    cuts = {c["cut"]: c["places"] for c in client.get("/api/rare", headers=headers or {}).json()}
    assert set(cuts) == {"hokkaido-uni", "kinmedai", "nodoguro", "a5-wagyu"}
    return cuts[cut]


def test_shows_where_it_is_and_where_it_was(client: TestClient) -> None:
    found = places(client, "nodoguro")
    summary = [(p["restaurant"]["id"], p["onMenu"], p["lastSeen"], p["perPiece"]) for p in found]
    assert summary == [
        ("f", True, "2026-12-16", 14),
        ("l", True, "2026-10-21", 11),
        ("j", False, "2026-11-05", 13),
    ]
    gone = found[2]
    assert gone["lastChecked"] == "2026-12-17"
    assert [c["onMenu"] for c in gone["checks"]] == [True, True, False, False, False]
    assert gone["menuText"] == "Nodoguro  13"


def test_the_latest_check_is_the_menu_line(client: TestClient) -> None:
    items = {i["id"]: i for i in client.get("/api/catalog").json()["items"]}
    [counter, *_] = [p for p in places(client, "kinmedai") if p["restaurant"]["id"] == "a"]
    line = items["a-kinmedai-nigiri"]
    assert counter["menuText"] == line["menuText"]
    assert counter["lastSeen"] == line["lastVerified"]
    assert counter["perPiece"] == line["price"] / line["pieces"]


def test_a_delivery_is_a_sighting_until_it_is_taken_off(client: TestClient) -> None:
    before = places(client, "nodoguro")
    while client.post("/api/demo/drops").json()["added"]:
        pass
    after = places(client, "nodoguro")
    assert {p["restaurant"]["id"] for p in after} - {p["restaurant"]["id"] for p in before} == {"b"}
    [new] = [p for p in after if p["restaurant"]["id"] == "b"]
    assert new["onMenu"] is True and len(new["checks"]) == 1
    client.delete("/api/demo/drops")
    assert places(client, "nodoguro") == before


def test_an_imported_menu_is_only_a_sighting_for_its_owner(client: TestClient) -> None:
    text = {"text": "My place\nNIGIRI (2 pc)\nKinmedai  19.00"}
    started = client.post("/api/imports/text", json=text, headers=ME).json()
    finish(client, started["jobId"])
    draft = client.get(f"/api/imports/{started['id']}", headers=ME).json()["draft"]
    [line] = draft["items"]
    fields = ("name", "cut", "style", "price", "pieces", "preparation", "ingredients", "seasonal")
    client.post(
        f"/api/imports/{started['id']}/save",
        json={
            "name": "My place",
            "distanceMi": 1,
            "items": [{"draftId": line["id"]} | {f: line[f] for f in fields}],
        },
        headers=ME,
    )
    assert "My place" in [p["restaurant"]["name"] for p in places(client, "kinmedai", ME)]
    assert "My place" not in [p["restaurant"]["name"] for p in places(client, "kinmedai")]
    assert "My place" not in [
        p["restaurant"]["name"] for p in places(client, "kinmedai", SOMEONE_ELSE)
    ]
    client.delete(f"/api/imports/{started['id']}", headers=ME)
    assert "My place" not in [p["restaurant"]["name"] for p in places(client, "kinmedai", ME)]


def test_warns_when_the_samples_have_changed(
    store: Store, caplog: pytest.LogCaptureFixture
) -> None:
    store.seed(DATA)
    assert not caplog.records
    store.set_meta("seeded", "an older version")
    with caplog.at_level(logging.WARNING):
        assert store.seed(DATA) is False
    assert "delete the database" in caplog.text
