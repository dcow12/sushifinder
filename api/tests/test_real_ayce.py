"""Which all-you-can-eat places suit a plate, and what is only assumed about them."""

from __future__ import annotations

import pytest
from test_formats import claim, formats
from test_places import DAY, DC, FAIRFAX, OFFER, line, menu, place

from sushifinder.config import REPO_DIR
from sushifinder.real.ayce import ayce_for
from sushifinder.real.models import PlaceMenu
from sushifinder.real.order import price_order
from sushifinder.real.store import RealData
from sushifinder.real.where import Places
from sushifinder.store import Store

YES = {"ayce": claim()}


def offer(place: str, price: float = 30, **given):
    changes = {"id": f"{place}-{price}", "place": place, "price": price, "includes": []}
    return OFFER.model_copy(update=changes | given)


def states(found) -> dict[str, str]:
    return {pick.cut: pick.state for pick in found.picks}


@pytest.fixture
def real(store: Store) -> RealData:
    data = RealData(store)
    data.replace(
        [
            place("counter", DC, "11001"),
            place("rolls", DC, "11001"),
            place("empty", DC, "11001"),
            place("silent", DC, "11001"),
            place("other", DC, "11001"),
            place("package", DC, "11001"),
            place("paused", DC, "11001"),
            place("never", DC, "11001"),
            place("shut", DC, "11001", status="closed"),
            place("doubt", DC, "11001", status="unsure"),
            place("pieces", DC, "11001"),
            place("far", FAIRFAX, "51600"),
        ],
        [
            menu("counter", line("counter", "salmon", None), line("counter", "akami", 3, 1)),
            menu("rolls", line("rolls", "salmon", 6, 8, style="roll"), packages=[offer("rolls")]),
            # The page was read and had a price on it, but no line with a fish.
            menu("empty", packages=[offer("empty", 25), offer("empty", 15, name="Lunch")]),
            menu("other", line("other", "tamago", 3, 1)),
            menu("package", packages=[offer("package", includes=["salmon"], excludes=["maguro"])]),
            menu("paused", line("paused", "salmon", 3, 1), packages=[offer("paused")]),
            menu("never", line("never", "salmon", 3, 1), packages=[offer("never")]),
            menu("pieces", line("pieces", "salmon", 3, 1)),
            PlaceMenu(place="silent", status="unreachable", read_on=DAY),
        ],
        formats=[
            formats("counter", **YES),
            formats("rolls", **YES),
            formats("empty", **YES),
            formats("silent", **YES),
            formats("other", **YES),
            formats("paused", ayce=claim("suspended")),
            formats("never", ayce=claim("no")),
            formats("shut", **YES),
            formats("doubt", **YES),
            formats("pieces", by_piece=claim()),
            formats("far", **YES),
        ],
    )
    return data


def test_every_confirmed_place_is_there_and_menus_that_name_the_plate_lead(real) -> None:
    answer = ayce_for(real, ["salmon", "maguro"], None)
    # No distance to go by here, so a known price comes before the name.
    assert [(p.place.id, p.answer) for p in answer.places] == [
        ("counter", "named"),
        ("package", "named"),
        ("rolls", "roll"),
        ("empty", "unknown"),
        ("far", "unknown"),
        ("other", "unknown"),
        ("silent", "unknown"),
    ]
    assert answer.beyond == []


def test_each_pick_says_how_far_it_is_known(real) -> None:
    found = {p.place.id: p for p in ayce_for(real, ["salmon", "maguro"], None).places}
    # Lean bluefin answers plain tuna. On the menu is not the same as covered.
    assert states(found["counter"]) == {"salmon": "listed", "maguro": "listed"}
    assert states(found["package"]) == {"salmon": "included", "maguro": "excluded"}
    assert states(found["rolls"]) == {"salmon": "roll", "maguro": "unlisted"}
    assert states(found["other"]) == {"salmon": "unlisted", "maguro": "unlisted"}
    # A page without one line with a fish on it says nothing about the fish.
    assert states(found["empty"]) == {"salmon": "unread", "maguro": "unread"}
    assert states(found["silent"]) == {"salmon": "unread", "maguro": "unread"}
    assert found["counter"].picks[1].line.cut == "akami"


def test_a_set_price_is_shown_only_where_one_was_read(real) -> None:
    found = {p.place.id: p for p in ayce_for(real, ["salmon"], None).places}
    assert [(p.name, p.price) for p in found["empty"].packages] == [
        ("Lunch", 15),
        ("All you can eat dinner", 25),
    ]
    assert found["counter"].packages == found["silent"].packages == []


def test_a_wide_exclusion_covers_the_exact_cut_but_not_the_reverse(real) -> None:
    def state(cut: str, *excludes: list[str]) -> str:
        offers = [offer("a", 20 + i, excludes=words) for i, words in enumerate(excludes)]
        real.replace([place("a", DC, "11001")], [menu("a", packages=offers)])
        [found] = ayce_for(real, [cut], None).places
        return found.picks[0].state

    assert state("akami", ["maguro"]) == "excluded"
    assert state("maguro", ["akami"]) == "unread"
    # The other set menu may still have it.
    assert state("akami", ["akami"], []) == "unread"


def test_near_a_place_the_closest_lead_and_the_rest_are_apart(real) -> None:
    towns = Places(REPO_DIR / "data" / "real")
    answer = ayce_for(real, ["salmon"], towns.named("22030"))
    assert [p.place.id for p in answer.places] == ["far"]
    assert len(answer.beyond) == 5 and all(p.place.distance_mi > 10 for p in answer.beyond)
    county = ayce_for(real, ["salmon"], towns.named("Fairfax County"))
    assert (county.places, county.beyond) == ([], []), "an area has no point to measure from"


def test_the_ayce_route(client) -> None:
    got = client.get("/api/places/ayce", params={"want": "salmon:2,uni:1"}).json()
    assert got["places"] and all(len(p["picks"]) == 2 for p in got["places"])
    assert client.get("/api/places/ayce", params={"want": "dragon:2"}).status_code == 422
    params = {"want": "salmon:1", "near": "Atlantis"}
    assert client.get("/api/places/ayce", params=params).status_code == 404


def test_a_roll_never_prices_a_piece_of_an_order(real) -> None:
    roll = line("a", "salmon", 4, 8, style="roll")
    cone = line("a", "uni", 5, 1, style="handroll")
    pair = line("a", "salmon", 9, 2)
    real.replace([place("a", DC, "11001")], [menu("a", roll, cone, pair)])
    [quote] = price_order(real, {"salmon": 2, "uni": 1}, None).quotes
    assert [(i.state, i.cost) for i in quote.items] == [("priced", 9.0), ("missing", None)]
    # A menu with nothing but rolls has no price for the plate at all.
    real.replace([place("a", DC, "11001")], [menu("a", roll, cone)])
    assert price_order(real, {"salmon": 2, "uni": 1}, None).quotes == []
