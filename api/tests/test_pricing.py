"""The Python price rules, the C# service that has the same ones, and the way between them."""

from __future__ import annotations

import json
import os
import random
import threading
import time
from collections import Counter
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

from sushifinder.config import REPO_DIR
from sushifinder.ontology import Ontology
from sushifinder.real.models import MenuSummary, PlaceCard, PlaceLine
from sushifinder.real.order import ALSO, MOST_CUTS, MOST_PIECES, Quote, quotes_for
from sushifinder.real.pricing import PricingService
from sushifinder.real.store import RealData
from sushifinder.real.where import NEARBY
from sushifinder.store import open_store

#: The C# tests read the same file.
CASES = json.loads((REPO_DIR / "data" / "pricing-cases.json").read_text(encoding="utf-8"))["cases"]
DAY = "2026-12-20"


def card(id: str, miles: float | None = None) -> PlaceCard:
    return PlaceCard(
        id=id,
        name=id,
        lat=38.9,
        lng=-77.0,
        state="DC",
        county_name="",
        level="sushi",
        status="open",
        evidence=[],
        source_count=1,
        last_checked=DAY,
        distance_mi=miles,
        menu=MenuSummary(status="read"),
    )


def line(place: str, **given) -> PlaceLine:
    return PlaceLine(
        place=place, name="", menu_text="", url="", read_on=DAY, first_seen=DAY, **given
    )


def as_sent(quote: Quote) -> dict:
    """A quote the way the service writes it."""
    return {
        "restaurant": quote.place.id,
        "items": [
            {
                "cut": item.cut,
                "pieces": item.pieces,
                "state": item.state,
                "line": item.line.id if item.line else None,
                "orders": item.orders,
                "cost": item.cost,
            }
            for item in quote.items
        ],
        "total": quote.total,
        "complete": quote.complete,
    }


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
def test_python_prices_the_shared_cases(case: dict) -> None:
    quotes = quotes_for(
        {item["cut"]: item["pieces"] for item in case["plate"]},
        {r["id"]: card(r["id"], r.get("miles")) for r in case["restaurants"]},
        {r["id"]: [line(r["id"], **row) for row in r["lines"]] for r in case["restaurants"]},
        {},
    )
    assert [as_sent(quote) for quote in quotes] == case["quotes"]


# The way there and back, against a stand-in.


@contextmanager
def stand_in(answer: Callable[[dict], bytes], status: int = 200) -> Iterator[str]:
    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            body = answer(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            self.send_response(status)
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args) -> None:
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()


def ask(url: str) -> list[Quote] | None:
    lines = {"aki": [line("aki", id="a1", cut="salmon", style="nigiri", price=4.1, pieces=1)]}
    return PricingService(url, timeout=0.3).quotes({"salmon": 2}, {"aki": card("aki")}, lines, {})


def priced(line: str = "a1") -> bytes:
    item = {"cut": "salmon", "pieces": 2, "state": "priced", "line": line, "orders": 2, "cost": 8.2}
    quote = {"restaurant": "aki", "items": [item], "total": 8.2, "complete": True}
    return json.dumps({"quotes": [quote]}).encode()


def test_the_service_gets_the_menu_and_its_answer_is_used() -> None:
    asked = []
    with stand_in(lambda body: asked.append(body) or priced()) as url:
        [quote] = ask(url) or []
    menu_line = {"id": "a1", "cut": "salmon", "style": "nigiri", "price": 4.1, "pieces": 1}
    assert asked == [
        {
            "plate": [{"cut": "salmon", "pieces": 2}],
            "restaurants": [{"id": "aki", "miles": None, "lines": [menu_line]}],
        }
    ]
    assert (quote.place.name, quote.total, quote.complete) == ("aki", 8.2, True)
    assert quote.items[0].line and quote.items[0].line.read_on == DAY


@pytest.mark.parametrize(
    ("answer", "status"),
    [
        (lambda _: time.sleep(0.6) or priced(), 200),
        (lambda _: priced(), 500),
        (lambda _: b"<html>", 200),
        (lambda _: b'{"quotes": [{}]}', 200),
        (lambda _: priced(line="never-sent"), 200),
    ],
    ids=["slow", "error", "not json", "incomplete", "unknown line"],
)
def test_no_answer_from_a_service_in_trouble(answer, status: int) -> None:
    with stand_in(answer, status) as url:
        assert ask(url) is None


def test_python_answers_when_the_service_is_down(client) -> None:
    services = client.app.state.services
    params = {"want": "salmon:4,uni:2"}
    without = client.get("/api/places/order", params=params).json()
    assert without["quotes"]
    services.pricing = PricingService("http://127.0.0.1:9")
    assert client.get("/api/places/order", params=params).json() == without


# The real service on every real menu.


def plates(cuts: list[str]) -> list[dict[str, int]]:
    """Every fish alone in several amounts, then mixed plates that are the same on every run."""
    alone = [{cut: pieces} for cut in cuts for pieces in (*range(1, 13), MOST_PIECES)]
    pick = random.Random(20261225)
    mixed = [
        {cut: pick.randint(1, 12) for cut in pick.sample(cuts, pick.randint(2, MOST_CUTS))}
        for _ in range(300)
    ]
    return alone + mixed


@pytest.mark.pricing
def test_both_agree_on_every_real_menu(ontology: Ontology, tmp_path: Path) -> None:
    url = os.environ.get("TEST_PRICING_URL")
    if not url:
        pytest.skip("TEST_PRICING_URL is not set")
    service = PricingService(url, timeout=10)
    with open_store(str(tmp_path / "real.db")) as store:
        store.migrate()
        data = RealData(store)
        data.load(REPO_DIR / "data" / "real")
        everywhere = {c.id: c for c in data.cards()}
        near_dc = {c.id: c for c in data.cards(center=(38.9072, -77.0369), miles=NEARBY)}
        all_lines, packages = data.lines(), data.packages()

    seen: Counter[str] = Counter()
    restaurants: set[str] = set()
    with_total: set[str] = set()
    differ = []
    asked = plates(sorted(ontology.by_id))
    for want in asked:
        cuts = {c for cut in want for c in (cut, *ALSO.get(cut, ()))}
        for cards in (everywhere, near_dc):
            lines = {
                place: fit
                for place, rows in all_lines.items()
                if place in cards and (fit := [row for row in rows if row.cut in cuts])
            }
            ours = quotes_for(want, cards, lines, packages)
            theirs = service.quotes(want, cards, lines, packages)
            assert theirs is not None, "the service did not answer"
            if theirs != ours:
                differ.append(want)
            seen["quotes"] += len(ours)
            seen.update(item.state for quote in ours for item in quote.items)
            restaurants.update(quote.place.id for quote in ours)
            with_total.update(quote.place.id for quote in ours if quote.total is not None)
    print(
        f"\n{len(asked)} plates, everywhere and near D.C.: {len(restaurants)} restaurants, "
        f"{len(with_total)} with a total, {dict(seen)}, {len(differ)} answers differ"
    )
    assert differ == []
    assert all(seen[state] for state in ("priced", "no-count", "no-price", "missing"))
