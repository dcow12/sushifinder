from __future__ import annotations

import pytest
from conftest import finish
from fastapi.testclient import TestClient

from sushifinder.config import REPO_DIR

ME = {"X-Visitor": "visitor-aaaaaaaaaaaa"}
SOMEONE_ELSE = {"X-Visitor": "visitor-bbbbbbbbbbbb"}
PHOTO = REPO_DIR / "data" / "sample-sources" / "menu-board.jpg"


def read(client: TestClient, path: str, **kwargs: object) -> dict:
    started = client.post(f"/api/imports/{path}", headers=ME, **kwargs)
    assert started.status_code == 202, started.text
    job = finish(client, started.json()["jobId"])
    assert job["status"] == "done", job
    return client.get(f"/api/imports/{started.json()['id']}", headers=ME).json()


def reviewed(draft: dict) -> list[dict]:
    fields = ("name", "cut", "style", "price", "pieces", "preparation", "ingredients", "seasonal")
    return [{"draftId": i["id"]} | {f: i[f] for f in fields} for i in draft["items"] if i["keep"]]


def test_photo_to_search_result(client: TestClient) -> None:
    with PHOTO.open("rb") as file:
        found = read(client, "photo", files={"file": ("../board <1>.jpg", file, "image/jpeg")})
    assert found["label"] == "board 1.jpg"
    rows = reviewed(found["draft"])
    assert len(rows) == 9
    rows[1]["price"] = 7
    rows[1]["menuText"] = "made up by the browser"
    saved = client.post(
        f"/api/imports/{found['id']}/save",
        json={"name": "Corner board", "distanceMi": 3.4, "items": rows},
        headers=ME,
    ).json()
    assert saved["lines"] == 9
    assert saved["restaurant"]["distanceMi"] == 3.4

    def board(headers: dict) -> list[dict]:
        results = client.get("/api/search", params={"q": "chutoro"}, headers=headers).json()
        return [r for r in results["results"] if r["restaurant"]["name"] == "Corner board"]

    (mine,) = [r for r in board(ME) if r["match"] == "direct"]
    assert mine["perPiece"] == 7
    assert "7.50" in mine["menuText"]
    assert mine["restaurant"]["source"] == {"kind": "photo", "label": "board 1.jpg", "url": None}
    assert board(SOMEONE_ELSE) == board({}) == []
    near = client.get("/api/search", params={"q": "chutoro", "mi": "3"}, headers=ME).json()
    assert "Corner board" not in {r["restaurant"]["name"] for r in near["results"]}
    assert len(client.get("/api/catalog", headers=ME).json()["items"]) == 90
    assert len(client.get("/api/catalog").json()["items"]) == 81

    again = client.post(
        f"/api/imports/{found['id']}/save",
        json={"name": "Corner board", "distanceMi": 1, "items": rows[:2]},
        headers=ME,
    )
    assert again.json()["lines"] == 2
    assert len(client.get("/api/catalog", headers=ME).json()["items"]) == 83
    (listed,) = client.get("/api/imports", headers=ME).json()
    assert (listed["restaurant"]["name"], listed["lines"]) == ("Corner board", 2)

    image = client.get(f"/api/imports/{found['id']}/image", headers=ME)
    assert image.headers["content-type"] == "image/jpeg"
    url = f"/api/imports/{found['id']}"
    for method, path in (("GET", url), ("GET", f"{url}/image"), ("DELETE", url)):
        assert client.request(method, path, headers=SOMEONE_ELSE).status_code == 404
    assert client.delete(url, headers=ME).status_code == 204
    assert len(client.get("/api/catalog", headers=ME).json()["items"]) == 81


def test_an_imported_menu_sets_off_only_my_alerts(client: TestClient) -> None:
    for headers in (ME, SOMEONE_ELSE):
        client.post("/api/alerts", json={"query": "nodoguro"}, headers=headers)
    found = read(client, "text", json={"text": "Nodoguro nigiri, 1 pc  $13"})
    body = {"name": "Pasted", "distanceMi": 2, "items": reviewed(found["draft"])}
    saved = client.post(f"/api/imports/{found['id']}/save", json=body, headers=ME).json()
    assert finish(client, saved["jobId"])["result"] == {"notified": 1}
    assert client.get("/api/inbox", headers=ME).json()["unread"] == 1
    assert client.get("/api/inbox", headers=SOMEONE_ELSE).json()["unread"] == 0


@pytest.mark.parametrize("sample", ["photo", "page"])
def test_samples(client: TestClient, sample: str) -> None:
    assert read(client, "sample", json={"sample": sample})["draft"]["items"]


def test_refusals(client: TestClient) -> None:
    def fails(path: str, **kwargs: object) -> str:
        started = client.post(f"/api/imports/{path}", headers=ME, **kwargs).json()
        job = finish(client, started["jobId"])
        assert job["status"] == "failed"
        return job["error"]

    internal = fails("page", json={"url": "127.0.0.1/admin"})
    assert internal == "This address is not on the public internet."
    assert "nothing that reads like a dish" in fails("text", json={"text": "Hello there"})
    bad = client.post("/api/imports/photo", files={"file": ("x.jpg", b"nope")}, headers=ME)
    assert (bad.status_code, "not a JPEG" in bad.json()["detail"]) == (422, True)
    found = read(client, "text", json={"text": "Uni 2 pc 9"})
    row = reviewed(found["draft"])[0] | {"cut": "dragon"}
    body = {"name": "X", "distanceMi": 1, "items": [row]}
    url = f"/api/imports/{found['id']}/save"
    assert client.post(url, json=body, headers=ME).status_code == 422
    assert client.post(url, json=body | {"items": []}, headers=ME).status_code == 422
