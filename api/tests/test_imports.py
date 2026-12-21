from __future__ import annotations

import io
import struct
from zlib import compress, crc32

import pytest
from conftest import finish
from fastapi.testclient import TestClient
from PIL import Image

from sushifinder.config import REPO_DIR
from sushifinder.limits import TOO_LARGE
from sushifinder.reader.photo import TOO_MANY_PIXELS
from sushifinder.routes.imports import MAX_IMPORTS, MAX_UPLOAD

ME = {"X-Visitor": "visitor-aaaaaaaaaaaa"}
SOMEONE_ELSE = {"X-Visitor": "visitor-bbbbbbbbbbbb"}
BY_HAND = {"name": "Uni", "cut": "uni", "style": "nigiri", "price": 9, "pieces": 2}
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


PACKAGES = """NIGIRI
Salmon 2 pc 7
Otoro 1 pc 13
CLASSIC AYCE 38 pp, 90 min. Salmon, yellowtail, eel. No toro.
PREMIUM AYCE 65 pp. Everything in Classic plus otoro (2 pc). Leftover pieces 1.50 each."""


def confirmed(tier: dict) -> dict:
    fields = ("name", "price", "minutes", "includes", "excludes")
    return {"draftId": tier["id"]} | {f: tier[f] for f in fields}


def test_packages_on_a_menu_you_bring(client: TestClient) -> None:
    found = read(client, "text", json={"text": PACKAGES})
    classic, premium = found["draft"]["tiers"]
    place = {"name": "My AYCE", "distanceMi": 1, "items": reviewed(found["draft"])}
    save = f"/api/imports/{found['id']}/save"
    tiers = [confirmed(classic), confirmed(premium) | {"price": 60, "menuText": "made up"}]
    saved = client.post(save, json=place | {"tiers": tiers}, headers=ME).json()
    assert (saved["lines"], saved["packages"]) == (2, 2)

    def mine(headers: dict) -> dict[str, dict]:
        catalog = client.get("/api/catalog", headers=headers).json()["ayceTiers"]
        return {t["name"]: t for t in catalog if t["restaurantId"] == saved["restaurant"]["id"]}

    assert mine(SOMEONE_ELSE) == mine({}) == {}
    tier = mine(ME)["Premium AYCE"]
    assert (tier["price"], tier["timeLimitMinutes"]) == (60, None)
    assert tier["menuText"].startswith("PREMIUM AYCE 65 pp")
    assert tier["rules"]["leftoverFee"] == 1.5
    assert {"cut": "otoro", "limit": 2} in tier["includes"]

    def search(headers: dict) -> list[str]:
        params = {"q": "otoro", "mode": "ayce", "mi": "any"}
        results = client.get("/api/search", params=params, headers=headers).json()["results"]
        return [r["tier"]["name"] for r in results if r["restaurant"]["name"] == "My AYCE"]

    assert (search(ME), search(SOMEONE_ELSE)) == (["Premium AYCE"], [])

    # Saving again replaces the packages, and a menu can also be nothing but a package.
    again = place | {"items": [], "tiers": [confirmed(premium) | {"price": 70}]}
    assert client.post(save, json=again, headers=ME).json()["packages"] == 1
    assert [(n, t["price"]) for n, t in mine(ME).items()] == [("Premium AYCE", 70)]
    listed = client.get("/api/imports", headers=ME).json()[0]
    assert (listed["lines"], listed["packages"]) == (0, 1)
    assert client.delete(f"/api/imports/{found['id']}", headers=ME).status_code == 204
    assert mine(ME) == {}


def test_a_package_has_to_come_from_the_menu(client: TestClient) -> None:
    found = read(client, "text", json={"text": PACKAGES})
    tier = confirmed(found["draft"]["tiers"][0])

    def status(**change: object) -> int:
        body = {"name": "X", "distanceMi": 1, "items": [], "tiers": [tier | change]}
        return client.post(f"/api/imports/{found['id']}/save", json=body, headers=ME).status_code

    assert status() == 200
    assert status(draftId="p9") == 422
    assert status(includes=[{"cut": "pizza"}]) == 422
    assert status(includes=[]) == 422
    assert status(price=0) == 422
    assert status(excludes=["pizza"]) == 422


def test_a_sideways_photo_is_shown_upright(client: TestClient) -> None:
    board, sideways = Image.open(PHOTO), io.BytesIO()
    board.rotate(90, expand=True).save(sideways, "JPEG")
    found = read(client, "photo", files={"file": ("b.jpg", sideways.getvalue(), "image/jpeg")})
    assert len(reviewed(found["draft"])) == 10
    shown = client.get(f"/api/imports/{found['id']}/image", headers=ME)
    assert shown.headers["cache-control"] == "private, no-store"
    width, height = Image.open(io.BytesIO(shown.content)).size
    assert width / height == pytest.approx(board.width / board.height, abs=0.01)


def test_photo_to_search_result(client: TestClient) -> None:
    with PHOTO.open("rb") as file:
        found = read(client, "photo", files={"file": ("../board <1>.jpg", file, "image/jpeg")})
    assert found["label"] == "board 1.jpg"
    rows = reviewed(found["draft"])
    assert len(rows) == 10
    rows[1]["price"] = 7
    rows[1]["menuText"] = "made up by the browser"
    saved = client.post(
        f"/api/imports/{found['id']}/save",
        json={"name": "Corner board", "distanceMi": 3.4, "items": rows},
        headers=ME,
    ).json()
    assert saved["lines"] == 10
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
    assert len(client.get("/api/catalog", headers=ME).json()["items"]) == 91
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


def test_a_failed_read_leaves_nothing_behind(client: TestClient) -> None:
    """Otherwise it would count against the limit with no way to remove it."""
    for _ in range(MAX_IMPORTS + 1):
        started = client.post("/api/imports/text", json={"text": "Hello"}, headers=ME)
        assert started.status_code == 202
        assert finish(client, started.json()["jobId"])["status"] == "failed"
    assert client.get(f"/api/imports/{started.json()['id']}", headers=ME).status_code == 404


def test_an_import_the_service_never_finished(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = client.app.state.services.store
    visitor = ME["X-Visitor"]
    fresh = store.add_import(visitor, "text", "Pasted text", None, b"Uni 9")
    body = {"name": "X", "distanceMi": 1, "items": [BY_HAND]}
    assert client.post(f"/api/imports/{fresh}/save", json=body, headers=ME).status_code == 409
    with monkeypatch.context() as patch:
        patch.setattr("sushifinder.store.base.now_iso", lambda: "2026-01-01T00:00:00.000+00:00")
        old = store.add_import(visitor, "text", "Pasted text", None, b"Uni 9")
    read(client, "text", json={"text": "Uni 2 pc 9"})
    left = {i.id for i in store.imports(visitor)}
    assert fresh in left and old not in left


def test_pictures_and_bodies_that_are_too_large(client: TestClient) -> None:
    def upload(data: bytes) -> tuple[int, str]:
        answer = client.post("/api/imports/photo", files={"file": ("x.png", data)}, headers=ME)
        return answer.status_code, answer.json()["detail"]

    assert upload(png_header(20_000)) == (422, TOO_MANY_PIXELS)
    assert upload(png_header(9_000)) == (422, TOO_MANY_PIXELS)
    assert upload(b"0" * (MAX_UPLOAD + 1)) == (413, "This photo is larger than 10 MB.")
    assert upload(b"0" * (MAX_UPLOAD * 2)) == (413, TOO_LARGE)


def png_header(side: int) -> bytes:
    """A tiny file that claims to be a huge picture."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", crc32(kind + data))

    size = struct.pack(">IIBBBBB", side, side, 8, 2, 0, 0, 0)
    pixels = chunk(b"IDAT", compress(bytes(100)))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", size) + pixels + chunk(b"IEND", b"")
