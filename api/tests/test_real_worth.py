"""A real set price next to the same order by the piece, without a price nobody printed."""

from __future__ import annotations

import pytest
from test_formats import claim, formats
from test_places import DC, FAIRFAX, line, menu, place
from test_real_ayce import YES, offer

from sushifinder.config import REPO_DIR
from sushifinder.real.store import RealData
from sushifinder.real.where import Places
from sushifinder.real.worth import ayce_worth
from sushifinder.store import Store

RICHMOND = (37.5407, -77.436)


@pytest.fixture
def real(store: Store) -> RealData:
    data = RealData(store)
    data.replace(
        [
            place("both", DC, "11001"),
            place("only", FAIRFAX, "51600"),
            place("remote", RICHMOND, "51760"),
            place("silent", DC, "11001"),
            place("paused", DC, "11001"),
            place("pieces", (38.9, -77.05), "11001"),
            place("some", DC, "11001"),
            place("nocount", DC, "11001"),
        ],
        [
            menu(
                "both",
                line("both", "salmon", 5, 2),
                line("both", "unagi", 6),
                packages=[offer("both", 28, name="Dinner"), offer("both", 18, name="Lunch")],
            ),
            menu("only", packages=[offer("only", 25)]),
            menu("remote", packages=[offer("remote", 20)]),
            menu("paused", line("paused", "salmon", 5, 2), packages=[offer("paused", 9)]),
            menu("pieces", line("pieces", "salmon", 3, 1), line("pieces", "unagi", 4, 1)),
            menu("some", line("some", "salmon", 1, 1)),
            menu("nocount", line("nocount", "salmon", 6), line("nocount", "unagi", 6)),
        ],
        formats=[
            *(formats(name, **YES) for name in ("both", "only", "remote", "silent")),
            formats("paused", ayce=claim("suspended")),
        ],
    )
    return data


def test_only_confirmed_places_with_a_set_price_and_the_rest_are_counted(real) -> None:
    answer = ayce_worth(real, {"salmon": 4}, None)
    assert [p.place.id for p in answer.places] == ["both", "only", "remote"]
    assert [p.price for p in answer.places[0].packages] == [18, 28]
    assert answer.unpriced == 1, "silent sells it, and no page gave a price"


def test_its_own_prices_count_only_what_the_menu_settles(real) -> None:
    both, only, _ = ayce_worth(real, {"salmon": 4, "unagi": 2}, None).places
    assert (both.own.total, both.own.complete) == (10.0, False)
    assert [item.state for item in both.own.items] == ["priced", "no-count"]
    assert only.own is None


def test_others_are_named_price_everything_and_are_near_that_restaurant(real) -> None:
    both, only, remote = ayce_worth(real, {"salmon": 4, "unagi": 2}, None).places
    # One without the eel and one without piece counts cannot stand for the order.
    assert [(q.place.id, q.total) for q in both.elsewhere] == [("pieces", 20.0)]
    assert both.elsewhere[0].place.distance_mi < 2 < only.elsewhere[0].place.distance_mi
    assert remote.elsewhere == [], "ninety miles away says nothing about Richmond"


def test_picks_do_not_claim_that_the_price_covers_them(real) -> None:
    both, only, _ = ayce_worth(real, {"salmon": 4, "uni": 2}, None).places
    assert [pick.state for pick in both.picks] == ["listed", "unlisted"]
    assert [pick.state for pick in only.picks] == ["unread", "unread"]


def test_an_area_limits_the_set_prices_and_not_what_they_are_held_against(real) -> None:
    towns = Places(REPO_DIR / "data" / "real")
    answer = ayce_worth(real, {"salmon": 4}, towns.named("Fairfax"))
    assert answer.places[0].place.id == "only", "the nearest leads"
    county = ayce_worth(real, {"salmon": 4}, towns.named("Washington, D.C."))
    assert [p.place.id for p in county.places] == ["both"]


def test_the_worth_route(client) -> None:
    path = "/api/places/ayce/worth"
    places = client.get(path, params={"want": "salmon:4"}).json()["places"]
    assert places and all(p["packages"] for p in places)
    one = client.get(path, params={"want": "salmon:4", "at": places[0]["place"]["id"]}).json()
    assert [p["place"]["id"] for p in one["places"]] == [places[0]["place"]["id"]]
    assert client.get(path, params={"want": "salmon:4", "at": "nowhere"}).status_code == 404
    assert client.get(path, params={"want": ""}).status_code == 422
