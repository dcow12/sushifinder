"""How restaurants sell sushi: all you can eat, by the piece, or not known."""

from __future__ import annotations

import json
from datetime import date

import pytest
from test_places import DC, OFFER, ids, line, menu, place
from test_real_audit import files  # noqa: F401

from sushifinder.config import REPO_DIR
from sushifinder.discovery.build import researched
from sushifinder.ontology import Ontology
from sushifinder.real.audit import audit
from sushifinder.real.formats import read_formats
from sushifinder.real.models import FormatClaim, Formats, PlaceMenu, PricePoint, SiteFix
from sushifinder.real.search import Asked, PlaceSearchService
from sushifinder.real.store import RealData
from sushifinder.real.where import Places
from sushifinder.search import SearchService
from sushifinder.store import Store

DAY = "2026-12-20"


def claim(state: str = "yes", **given) -> FormatClaim:
    return FormatClaim(
        state=state, quote="All you can eat", url="https://a.example/", checked=DAY, **given
    )


def formats(place: str, **given) -> Formats:
    return Formats(place=place, checked=DAY, **given)


def moved(url: str | None, was: str) -> SiteFix:
    return SiteFix(url=url, was=was, reason="Another restaurant's", checked=DAY)


@pytest.fixture
def real(store: Store) -> RealData:
    data = RealData(store)
    data.replace(
        [
            place("split", DC, "11001"),
            place("feast", DC, "11001"),
            place("piece", DC, "11001"),
            place("paused", DC, "11001", kind="All you can eat"),
            place("named", DC, "11001", kind="All you can eat"),
            place("gama", DC, "11001"),
            place("mystery", DC, "11001"),
        ],
        [
            menu("split", line("split", "salmon", 5, 2)),
            menu("feast", line("feast", "salmon", None)),
            menu("piece", line("piece", "salmon", 4, 1)),
            menu("paused", line("paused", "salmon", 6, 2)),
            menu("gama", line("gama", "salmon", None), packages=[OFFER]),
            menu("mystery", line("mystery", "salmon", 20)),
        ],
        formats=[
            formats("split", ayce=claim(channel="dine-in"), by_piece=claim(channel="takeout")),
            formats("feast", ayce=claim()),
            formats("piece", by_piece=claim()),
            formats("paused", ayce=claim("suspended"), by_piece=claim()),
            formats("named", note="Its name says AYCE."),
        ],
    )
    return data


@pytest.fixture
def search(real: RealData, store: Store, ontology: Ontology) -> PlaceSearchService:
    where = Places(REPO_DIR / "data" / "real")
    return PlaceSearchService(real, where, SearchService(store, ontology, None), ontology)


def test_browsing_by_a_way_of_ordering_shows_only_what_is_confirmed(search) -> None:
    def shown(mode: str) -> set[str]:
        return set(ids(search.search(Asked("", overrides={"mode": mode}))))

    assert shown("both") == {"split"}
    assert shown("ayce") == {"split", "feast", "gama"}, "a price that was read counts too"
    assert shown("alacarte") == {"split", "piece", "paused"}, "a lone price is not proof"
    assert len(shown("any")) == 7


def test_every_point_on_the_map_says_how_it_sells_sushi(search) -> None:
    points = {p.id: p for p in search.search(Asked("", overrides={"mode": "ayce"})).points}
    assert points["split"].formats and points["split"].formats.ayce.url
    named = points["named"].formats
    assert not named or not named.ayce, "nothing is confirmed there"


def test_what_is_not_confirmed_is_counted_and_not_called_a_no(search) -> None:
    found = search.search(Asked("", overrides={"mode": "ayce"}))
    assert found.unconfirmed == 3, "piece, named and mystery. The paused one gave its answer"
    assert [c.id for c in found.unread] == ["named"], "only its name says so"


def test_a_price_limit_leaves_out_all_you_can_eat_without_a_price(search) -> None:
    found = search.search(Asked("", overrides={"mode": "ayce", "pp": "40"}))
    assert ids(found) == ["gama"]
    assert {c.id for c in found.unread} == {"split", "feast", "named"}


def test_a_fish_at_an_all_you_can_eat_place_is_marked_as_inferred(search) -> None:
    found = search.search(Asked("salmon", overrides={"mode": "ayce"}))
    assert set(ids(found)) >= {"split", "feast"} and "paused" not in ids(found)
    feast = next(r for r in found.results if r.place.id == "feast")
    assert feast.inferred and feast.per_piece is None
    pieces = ids(search.search(Asked("salmon", overrides={"mode": "alacarte"})))
    assert "feast" not in pieces and {"split", "piece", "paused"} <= set(pieces)


def test_a_corrected_address_replaces_a_dead_one_and_drops_its_menu(real: RealData) -> None:
    salmon = line("wrong", "salmon", 5, 2)
    wrong = PlaceMenu(
        place="wrong", status="read", read_on=DAY, lines=[salmon], urls=["https://other.example/m"]
    )
    real.replace(
        [
            place("dead", DC, "11001"),
            place("wrong", DC, "11001"),
            place("bare", DC, "11001"),
        ],
        [PlaceMenu(place="dead", status="gone"), wrong],
        [PricePoint(line=salmon.id, place="wrong", seen_on=DAY, price=5, pieces=2)],
        [
            formats("dead", site=moved("https://new.example/", "https://dead.example/")),
            formats("wrong", site=moved(None, "https://other.example/")),
        ],
    )
    cards = {c.id: c for c in real.cards()}
    assert cards["dead"].website == "https://new.example/"
    assert cards["dead"].menu.status == "unread"
    assert cards["wrong"].website is None and cards["wrong"].menu.status == "no-site"
    assert real.lines(["salmon"]) == {}
    assert cards["bare"].website == "https://bare.example/" and cards["bare"].formats is None


def test_research_joins_the_review_list() -> None:
    twins = [place("one", DC, "11001"), place("two", DC, "11001")]
    items = researched(
        [formats("one", same_as="two"), formats("two", doubt="Its site says it closed.")], twins
    )
    assert [(i.kind, i.places) for i in items] == [
        ("duplicate", ["one", "two"]),
        ("status", ["two"]),
    ]


def test_the_audit_asks_for_evidence(files) -> None:  # noqa: F811
    def errors(**row) -> list[str]:
        full = {"place": "test", "checked": "2026-12-21", **row}
        (files / "formats.jsonl").write_text(json.dumps(full) + "\n")
        return audit(files, date(2026, 12, 21))["errors"]

    good = {"state": "yes", "quote": "AYCE", "url": "https://a.example/", "checked": "2026-12-21"}
    assert errors(ayce=good) == []
    assert errors() == ["Empty format record: test"]
    assert errors(ayce={**good, "quote": " "}) == ["Missing format evidence: test"]
    assert errors(ayce={**good, "url": "javascript:0"}) == ["Missing format evidence: test"]
    assert errors(place="lost", note="x") == ["Format refers to absent restaurant: lost"]
    assert errors(sameAs="lost") == ["Duplicate refers to absent restaurant: test"]
    assert errors(ayce={**good, "checked": "2027-01-01"}) != []


def test_the_restaurants_the_research_was_asked_about() -> None:
    known = {f.place: f for f in read_formats(REPO_DIR / "data" / "real")}
    masa = known["sushi-masa-henrico"]
    assert masa.offers_ayce and masa.offers_pieces
    assert masa.site and masa.site.url == "https://www.sushimasausa.com/"
    samurai = known["ocean-samurai-blacksburg"]
    assert samurai.ayce and samurai.ayce.state == "suspended" and samurai.offers_pieces
