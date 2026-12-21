"""Alerts on real menus only call a dish news when it is new or cheaper."""

from __future__ import annotations

import pytest
from test_places import DC, FAIRFAX, line, menu, place

from sushifinder.config import REPO_DIR
from sushifinder.ontology import Ontology
from sushifinder.real.models import PricePoint
from sushifinder.real.search import PlaceSearchService
from sushifinder.real.store import RealData
from sushifinder.real.watch import Watches
from sushifinder.real.where import Places
from sushifinder.search import SearchService
from sushifinder.store import Store

ME, OTHER = "visitor-aaaaaaaaaaaa", "visitor-bbbbbbbbbbbb"
LATER = "2099-01-02"


def read_menus(data: RealData, aki: list, chou: list, prices=()) -> None:
    data.replace(
        [place("aki", FAIRFAX, "51600"), place("chou", DC, "11001")],
        [menu("aki", *aki), menu("chou", *chou)],
        prices,
    )


@pytest.fixture
def data(store: Store) -> RealData:
    data = RealData(store)
    read_menus(data, [line("aki", "otoro", 24, 2, id="aki-otoro")], [])
    return data


@pytest.fixture
def watches(store: Store, data: RealData, ontology: Ontology) -> Watches:
    where = Places(REPO_DIR / "data" / "real")
    search = PlaceSearchService(data, where, SearchService(store, ontology, None), ontology)
    return Watches(store, data, search)


def news(watches: Watches, visitor: str = ME) -> list[tuple]:
    return [(f.line.id, f.reason, f.before) for f in watches.finds(visitor).finds]


def test_what_is_there_already_is_no_news(watches: Watches) -> None:
    assert watches.add(ME, "otoro", {}).matching_now == 1
    assert watches.check() == 0
    assert news(watches) == []


def test_a_new_dish_and_a_lower_price_are_news_once(watches: Watches, data: RealData) -> None:
    watches.add(ME, "otoro", {})
    read_menus(
        data,
        [line("aki", "otoro", 20, 2, id="aki-otoro")],
        [line("chou", "otoro", 15, id="chou-otoro", first_seen=LATER), line("chou", "uni", 9)],
    )
    assert watches.check() == 2
    assert sorted(news(watches)) == [("aki-otoro", "cheaper", 24), ("chou-otoro", "new", None)]
    assert watches.check() == 0
    assert watches.finds(ME).unread == 2
    watches.mark_read(ME)
    assert watches.finds(ME).unread == 0
    # Dearer is noted, so that a later drop is measured from there.
    read_menus(data, [line("aki", "otoro", 26, 2, id="aki-otoro")], [])
    assert watches.check() == 0
    read_menus(data, [line("aki", "otoro", 25, 2, id="aki-otoro")], [])
    assert watches.check() == 1
    assert news(watches) == [("aki-otoro", "cheaper", 26)]
    assert watches.finds(ME).unread == 1


def test_a_dish_that_drops_under_the_limit(watches: Watches, data: RealData) -> None:
    assert watches.add(ME, "otoro", {"pc": "10"}).matching_now == 0
    old = PricePoint(line="aki-otoro", place="aki", seen_on="2026-12-01", price=24, pieces=2)
    read_menus(data, [line("aki", "otoro", 18, 2, id="aki-otoro")], [], [old])
    assert watches.check() == 1
    assert news(watches) == [("aki-otoro", "cheaper", 24)]


def test_an_area_keeps_other_places_out(watches: Watches, data: RealData) -> None:
    watches.add(ME, "otoro", {"near": "Washington, DC", "mi": "5"})
    more = [line("aki", "chutoro", 9, 1), line("aki", "otoro", 20, 2, id="aki-otoro")]
    read_menus(data, more, [line("chou", "otoro", 15, id="chou-otoro", first_seen=LATER)])
    watches.check()
    assert [x[0] for x in news(watches)] == ["chou-otoro"]


def test_removing_and_bringing_back(watches: Watches, data: RealData) -> None:
    mine = watches.add(ME, "otoro", {})
    read_menus(data, [line("aki", "otoro", 20, 2, id="aki-otoro")], [])
    watches.check()
    assert not watches.remove(OTHER, mine.id)
    assert watches.remove(ME, mine.id) and not watches.remove(ME, mine.id)
    assert (watches.of(ME), news(watches)) == ([], [])
    assert not watches.restore(OTHER, mine.id)
    assert watches.restore(ME, mine.id)
    assert [w.id for w in watches.of(ME)] == [mine.id]
    assert len(news(watches)) == 1
    assert news(watches, OTHER) == []


def test_the_routes(client) -> None:
    me = {"X-Visitor": ME}

    def add(query: str, **params):
        body = {"query": query, "params": params}
        return client.post("/api/watches", json=body, headers=me)

    first = add("uni", near="Washington, DC", mi="10", junk="x")
    assert first.status_code == 201
    assert first.json()["params"] == {"near": "Washington, DC", "mi": "10"}
    assert first.json()["matchingNow"] > 0
    assert add("UNI", near="Washington, DC", mi="10").status_code == 409
    assert add("uni", near="Atlantis").status_code == 422
    assert add("somewhere nice").status_code == 422
    assert add("  ").status_code == 422
    assert client.get("/api/watches").status_code == 422
    assert len(client.get("/api/watches", headers=me).json()) == 1
    assert client.get("/api/watches/finds", headers=me).json() == {"unread": 0, "finds": []}
    url = f"/api/watches/{first.json()['id']}"
    assert client.delete(url, headers=me).status_code == 204
    assert client.post(f"{url}/restore", headers=me).json()["query"] == "uni"
