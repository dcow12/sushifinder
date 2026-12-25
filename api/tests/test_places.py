"""Search over real places, on a small list made up for these tests."""

from __future__ import annotations

from collections.abc import Iterator

import pytest

from sushifinder.config import REPO_DIR
from sushifinder.ontology import Ontology
from sushifinder.real.crave import crave
from sushifinder.real.cuts import cuts_on_menus
from sushifinder.real.feed import read_feed
from sushifinder.real.models import Place, PlaceLine, PlaceMenu, PlacePackage, PricePoint, SourceRef
from sushifinder.real.order import price_order
from sushifinder.real.rare import find_rare
from sushifinder.real.search import Asked, PlaceSearchService
from sushifinder.real.store import RealData
from sushifinder.real.where import Places
from sushifinder.search import SearchService
from sushifinder.store import Store

DAY = "2026-12-20"
FAIRFAX, DC = (38.8462, -77.3064), (38.9072, -77.0369)


def place(id: str, spot: tuple[float, float], county: str, **given) -> Place:
    base = {
        "name": id.title(),
        "state": "DC" if county == "11001" else "VA",
        "county_name": "",
        "level": "sushi",
        "evidence": ["Its name says so"],
        "status": "open",
        "website": f"https://{id}.example/",
    }
    source = SourceRef(source="osm", record=f"node/{id}", license="ODbL-1.0", checked=DAY)
    return Place(
        id=id,
        lat=spot[0],
        lng=spot[1],
        county=county,
        sources=[source],
        facts={},
        first_seen=DAY,
        last_checked=DAY,
        **{**base, **given},
    )


def line(place: str, cut: str, price: float | None, pieces: int | None = None, **given):
    base = {
        "id": f"{place}-{cut}-{price}",
        "name": cut.title(),
        "style": "nigiri",
        "menu_text": f"{cut} {price}",
        "first_seen": DAY,
    }
    return PlaceLine(
        place=place,
        cut=cut,
        price=price,
        pieces=pieces,
        url=f"https://{place}.example/menu",
        read_on=DAY,
        **{**base, **given},
    )


def menu(place: str, *lines: PlaceLine, packages=()) -> PlaceMenu:
    return PlaceMenu(
        place=place, status="read", read_on=DAY, lines=list(lines), packages=list(packages)
    )


OFFER = PlacePackage(
    id="gama-ayce",
    place="gama",
    name="All you can eat dinner",
    price=34.95,
    includes=["salmon", "akami"],
    menu_text="All you can eat dinner 34.95",
    url="https://gama.example/",
    read_on=DAY,
    first_seen=DAY,
)


@pytest.fixture
def real(store: Store) -> RealData:
    data = RealData(store)
    data.replace(
        [
            place("aki", FAIRFAX, "51600"),
            place("bento", (38.86, -77.31), "51059", level="japanese", website=None),
            place("chou", DC, "11001", kind="Omakase"),
            place("deshi", (38.91, -77.03), "11001"),
            place("gama", (38.90, -77.04), "11001", kind="All you can eat"),
            place("hako", (38.90, -77.02), "11001", kind="All you can eat"),
            place("gone", DC, "11001", status="closed"),
        ],
        [
            menu(
                "aki",
                line("aki", "otoro", 24, 2),
                line("aki", "hamachi", 8, 2),
                line("aki", "salmon", 7, 2, style="sashimi"),
            ),
            menu("chou", line("chou", "otoro", 14), line("chou", "uni", None)),
            menu("gama", line("gama", "akami", 3, 1), packages=[OFFER]),
        ],
        [PricePoint(line="aki-otoro-24", place="aki", seen_on=DAY, price=24, pieces=2)],
    )
    return data


@pytest.fixture
def search(real: RealData, store: Store, ontology: Ontology) -> Iterator[PlaceSearchService]:
    where = Places(REPO_DIR / "data" / "real")
    yield PlaceSearchService(real, where, SearchService(store, ontology, None), ontology)


def ids(found) -> list[str]:
    return [r.place.id for r in found.results]


def test_only_a_menu_that_names_the_fish_is_a_match(search: PlaceSearchService) -> None:
    found = search.search(Asked("otoro"))
    assert ids(found) == ["aki", "chou"]
    assert found.results[0].per_piece == 12
    assert found.results[1].per_piece is None, "the menu does not say how many pieces"
    assert {c.id for c in found.unread} == {"deshi", "hako"}
    assert found.without == 1, "gama was read and lists no otoro"
    assert {p.kind for p in found.points} == {"match", "unread"}


def test_a_price_without_a_piece_count_is_the_most_one_piece_can_cost(search) -> None:
    assert ids(search.search(Asked("otoro under $15"))) == ["aki", "chou"]
    assert ids(search.search(Asked("otoro under $13"))) == ["aki"]
    assert ids(search.search(Asked("uni under $13"))) == [], "no price is not a low price"


def test_places_in_a_sentence(search: PlaceSearchService) -> None:
    near = search.search(Asked("otoro near 22030"))
    assert near.where.label == "ZIP 22030" and near.filters.max_distance == 10
    assert ids(near) == ["aki"] and near.results[0].place.distance_mi is not None
    area = search.search(Asked("otoro in Northern Virginia"))
    assert ids(area) == ["aki"] and area.results[0].place.distance_mi is None
    assert ids(search.search(Asked("otoro in DC"))) == ["chou"]
    assert ids(search.search(Asked("otoro", near="Fairfax, VA"))) == ["aki"]
    assert ids(search.search(Asked("otoro", spot=DC))) == ["chou"]
    assert ids(search.search(Asked("otoro", box=(38.8, 38.88, -77.4, -77.2)))) == ["aki"]


def test_both_means_on_the_same_menu(search: PlaceSearchService) -> None:
    assert ids(search.search(Asked("both yellowtail and fatty tuna"))) == ["aki"]
    either = search.search(Asked("yellowtail or fatty tuna"))
    assert [r.place.id for r in either.results if r.match == "direct"] == ["aki", "chou"]


def test_kinds_and_packages(search: PlaceSearchService) -> None:
    omakase = search.search(Asked("affordable omakase in dc"))
    assert ids(omakase) == ["chou"]
    assert omakase.filters.kind == "Omakase" and omakase.filters.sort == "price"
    assert omakase.absent == []
    offers = search.search(Asked("AYCE sushi under $40"))
    assert ids(offers) == ["gama"]
    assert [c.id for c in offers.unread] == ["hako"], "its price is not known"
    assert ids(search.search(Asked("AYCE salmon"))) == ["gama"]
    assert ids(search.search(Asked("unlimited salmon"))) == []
    assert ids(search.search(Asked("unlimited uni"))) == []


def test_closed_places_are_never_offered(search: PlaceSearchService) -> None:
    found = search.search(Asked(""))
    assert found.total == 6
    assert "gone" not in ids(found)


@pytest.mark.parametrize(
    ("sentence", "label", "rest"),
    [
        ("uni in northern virginia", "Northern Virginia", "uni"),
        ("otoro arlington", "Arlington, VA", "otoro"),
        ("salmon near Silver Spring, MD under $5", "Silver Spring, MD", "salmon under $5"),
        ("omakase 20001", "ZIP 20001", "omakase"),
        ("within 5 miles of Reston otoro", "Reston, VA", "within 5 miles otoro"),
        ("toro in fairfax county", "Fairfax County, VA", "toro"),
        ("dc", "Washington, D.C.", ""),
    ],
)
def test_reading_the_place(sentence: str, label: str, rest: str) -> None:
    found = Places(REPO_DIR / "data" / "real").read(sentence)
    assert (found.where.label, found.rest) == (label, rest)


@pytest.mark.parametrize("sentence", ["fatty tuna", "rice", "salmon under $5", "", "both"])
def test_ordinary_words_are_not_places(sentence: str) -> None:
    assert Places(REPO_DIR / "data" / "real").read(sentence) is None


def test_the_api_serves_the_real_list(client) -> None:
    found = client.get("/api/places/search", params={"q": "sushi in DC"}).json()
    assert found["total"] > 50 and found["where"]["label"] == "Washington, D.C."
    first = found["results"][0]["place"]
    page = client.get(f"/api/places/{first['id']}").json()
    assert page["place"]["name"] == first["name"] and page["place"]["sources"]
    assert client.get("/api/places/nowhere").status_code == 404
    assert client.get("/api/places/search", params={"box": "1,2"}).status_code == 422
    assert client.get("/api/places/suggest", params={"q": "falls"}).json()["places"]
    assert len(client.get("/api/places/coverage").json()["counties"]) == 158


def test_the_samples_do_not_leak_into_the_real_list(client) -> None:
    found = client.get("/api/places/search", params={"q": "sushi restaurant a"}).json()
    names = {r["place"]["name"] for r in found["results"]}
    assert not any(name.startswith("Sushi Restaurant ") for name in names)


def test_loading_again_changes_nothing(store: Store) -> None:
    data = RealData(store)
    assert data.load(REPO_DIR / "data" / "real") is True
    assert data.load(REPO_DIR / "data" / "real") is False


def test_an_order_only_counts_what_the_menu_settles(real: RealData) -> None:
    answer = price_order(real, {"otoro": 3, "hamachi": 2, "uni": 1}, None)
    aki, chou = answer.quotes
    # Three pieces of a pair of otoro means ordering it twice.
    assert [(i.state, i.orders, i.cost) for i in aki.items] == [
        ("priced", 2, 48.0),
        ("priced", 1, 8.0),
        ("missing", None, None),
    ]
    assert (aki.total, aki.complete) == (56.0, False)
    assert [i.state for i in chou.items] == ["no-count", "missing", "no-price"]
    assert (chou.total, chou.complete) == (None, False)
    assert answer.complete == 0


def test_an_order_near_a_place_and_its_package(real: RealData) -> None:
    dc = Places(REPO_DIR / "data" / "real").named("Washington, DC")
    answer = price_order(real, {"maguro": 4}, dc)
    # Plain "tuna" is answered by lean bluefin, but not the other way around.
    [gama] = answer.quotes
    assert (gama.place.id, gama.total, gama.complete) == ("gama", 12.0, True)
    assert gama.package and gama.package.price == 34.95
    assert price_order(real, {"toro-any": 2}, dc).total == 1
    # The set price shows for any order in reach, also when that menu lists none of it.
    assert [o.place.id for o in price_order(real, {"kohada": 2}, dc).offers] == ["gama"]
    fairfax = Places(REPO_DIR / "data" / "real").named("22030")
    assert price_order(real, {"otoro": 2}, fairfax).offers == []
    assert price_order(real, {"kohada": 2}, None).quotes == []


@pytest.mark.parametrize(
    "want", ["", "salmon", "salmon:0", "salmon:61", "salmon:-1", "dragon:2", "salmon:2;uni:1"]
)
def test_an_order_it_cannot_read(client, want: str) -> None:
    assert client.get("/api/places/order", params={"want": want}).status_code == 422


def test_the_order_and_feed_routes(client) -> None:
    order = client.get("/api/places/order", params={"want": "salmon:4,hamachi:2"}).json()
    assert order["total"] >= len(order["quotes"]) > 0
    first = order["quotes"][0]
    assert first["complete"] and first["total"] == sum(i["cost"] for i in first["items"])
    lost = client.get("/api/places/order", params={"want": "salmon:1", "near": "Atlantis"})
    assert lost.status_code == 404
    feed = client.get("/api/places/feed").json()
    assert feed["menus"] > 0 and feed["rare"]


def test_a_slice_of_a_roll_is_not_a_piece(real: RealData, search: PlaceSearchService) -> None:
    roll = line("deshi", "saba", 14, 8, style="roll")
    pair = line("deshi", "saba", 9, 2)
    assert (roll.per_piece, pair.per_piece) == (None, 4.5)
    real.replace([place("deshi", DC, "11001")], [menu("deshi", roll, pair)])
    [found] = search.search(Asked("mackerel")).results
    # The roll costs less a slice, but the pair is what a piece costs.
    assert ([x.style for x in found.lines], found.per_piece) == (["nigiri", "roll"], 4.5)
    # A limit goes by the whole roll.
    assert [x.style for x in search.search(Asked("mackerel roll under $5")).results] == []


def test_rare_finds_come_from_real_menus(real: RealData, ontology: Ontology) -> None:
    real.replace(
        [place("aki", FAIRFAX, "51600"), place("chou", DC, "11001"), place("deshi", DC, "11001")],
        [
            menu("aki", line("aki", "kinmedai", 9, 1)),
            menu("chou", line("chou", "kinmedai", 7, 1), line("chou", "salmon", 3, 1)),
            menu(
                "deshi",
                line("deshi", "kinmedai", None),
                line("deshi", "kinmedai", 6, 8, style="roll"),
            ),
        ],
    )

    def found(near: str | None, miles: float = 10) -> list[tuple[str, str]]:
        spot = Places(REPO_DIR / "data" / "real").named(near) if near else None
        finds = find_rare(real, ontology, spot, miles)
        assert {c.cut for c in finds.cuts} == {c.id for c in ontology.cuts if c.rare}
        [kinmedai] = [c for c in finds.cuts if c.cut == "kinmedai"]
        return [(e.place.id, e.line.style) for e in kinmedai.found]

    # Cheapest first, and a roll never stands in for the fish itself.
    assert found(None) == [("chou", "nigiri"), ("aki", "nigiri"), ("deshi", "nigiri")]
    assert found("22030") == [("aki", "nigiri")]
    assert found("Washington, DC") == [("chou", "nigiri"), ("deshi", "nigiri")]


def test_each_cut_with_its_best_line_on_a_real_menu(real: RealData) -> None:
    real.replace(
        [place("aki", FAIRFAX, "51600"), place("chou", DC, "11001")],
        [
            menu(
                "aki",
                line("aki", "saba", 4, 1),
                line("aki", "uni", None),
                line("aki", "ikura", 1, 8, style="roll"),
            ),
            menu("chou", line("chou", "saba", 12, 2, ingredients=["yuzu"])),
        ],
    )

    def best(**limits) -> dict[str, tuple[str, float | None, int]]:
        found = cuts_on_menus(real, None, **limits)
        return {c.cut: (c.best.place.id, c.per_piece, c.menus) for c in found.cuts}

    # A roll is no way to try a fish.
    assert best() == {"saba": ("aki", 4, 2), "uni": ("aki", None, 1)}
    assert best(wanted=frozenset({"yuzu"}))["saba"] == ("chou", 6, 2)
    assert best(without=frozenset({"yuzu"}))["saba"] == ("aki", 4, 1)
    # Under a price limit, a price nobody states is no answer.
    assert best(most=5) == {"saba": ("aki", 4, 1)}
    assert cuts_on_menus(real, None).extras == ["yuzu"]
    dc = Places(REPO_DIR / "data" / "real").named("Washington, DC")
    assert [c.best.place.id for c in cuts_on_menus(real, dc).cuts] == ["chou"]


def test_nobody_is_sent_to_a_dead_or_wrong_address(real: RealData) -> None:
    spots = {"fine": "read", "lapsed": "gone", "namesake": "elsewhere"}
    real.replace(
        [place(id, DC, "11001", website=f"https://{id}.example") for id in spots],
        [PlaceMenu(place=id, status=status) for id, status in spots.items()],
    )
    assert [c.id for c in real.cards() if c.website] == ["fine"]
    assert real.place("lapsed").website is None


def states(result) -> dict[str, str]:
    return {w.wish: w.state for w in result.wishes}


def test_a_craving_keeps_near_misses_and_says_what_is_off(real: RealData, ontology) -> None:
    answer = crave(real, ontology, "otoro", style="nigiri", budget=12)
    # $24 a pair is $12 a piece. The other menu asks 14 and never says for how many.
    assert [r.place.id for r in answer.results] == ["aki", "chou"]
    assert (answer.exact, answer.results[0].per_piece) == (1, 12)
    assert states(answer.results[1]) == {"fish": "met", "style": "met", "budget": "unknown"}
    assert not answer.results[1].all_met

    over = crave(real, ontology, "otoro", budget=10).results[0]
    assert states(over)["budget"] == "close"
    assert states(crave(real, ontology, "otoro", budget=5).results[0])["budget"] == "unknown"


def test_a_craving_knows_related_fish_and_other_ways_to_serve_it(real: RealData, ontology) -> None:
    # Lean bluefin answers plain tuna, but plain tuna never answers lean bluefin.
    assert crave(real, ontology, "maguro").results[0].all_met
    chutoro = crave(real, ontology, "chutoro").results
    assert {states(r)["fish"] for r in chutoro} == {"close"}
    [salmon] = crave(real, ontology, "salmon", style="nigiri").results
    assert states(salmon)["style"] == "close"
    [roll] = crave(real, ontology, "salmon", style="roll").results
    assert states(roll)["style"] == "missed"


def test_a_craving_reaches_past_the_distance_but_marks_it(real: RealData, ontology) -> None:
    from_dc = Places(REPO_DIR / "data" / "real").named("20001")
    near = crave(real, ontology, "otoro", found=from_dc, miles=10).results
    assert [r.place.id for r in near] == ["chou", "aki"]
    assert [states(r)["distance"] for r in near] == ["met", "close"]
    assert len(crave(real, ontology, "otoro", found=from_dc, miles=5).results) == 1


def test_the_craving_route(client) -> None:
    got = client.get("/api/places/crave", params={"cut": "salmon", "near": "22030", "budget": 4})
    assert got.json()["results"][0]["allMet"]
    assert client.get("/api/places/crave", params={"cut": "dragon"}).status_code == 422
    params = {"cut": "salmon", "near": "Atlantis"}
    assert client.get("/api/places/crave", params=params).status_code == 404


def test_the_feed_only_calls_later_things_new(real: RealData, ontology: Ontology) -> None:
    feed = read_feed(real, ontology)
    assert (feed.places, feed.dishes, feed.changes) == ([], [], [])
    later = "2026-12-28"
    real.replace(
        [
            place("aki", FAIRFAX, "51600"),
            place("nori", DC, "11001").model_copy(update={"first_seen": later}),
        ],
        [
            menu(
                "aki",
                line("aki", "otoro", 24, 2),
                line("aki", "uni", 9, 1, first_seen=later, seasonal=True),
            )
        ],
        [
            PricePoint(line="aki-otoro-24", place="aki", seen_on=DAY, price=20, pieces=2),
            PricePoint(line="aki-otoro-24", place="aki", seen_on=later, price=24, pieces=2),
            PricePoint(line="aki-uni-9", place="aki", seen_on=DAY, price=9, pieces=2),
            PricePoint(line="aki-uni-9", place="aki", seen_on=later, price=5, pieces=1),
        ],
    )
    feed = read_feed(real, ontology)
    assert [p.id for p in feed.places] == ["nori"]
    assert [d.line.cut for d in feed.dishes] == ["uni"] == [d.line.cut for d in feed.seasonal]
    [change] = feed.changes
    assert (change.before, change.now, change.now_on) == (20, 24, later)


def test_proof_survives_storage_and_search(client):
    services = client.app.state.services
    assert not client.get("/api/places/search", params={"q": "unlimited salmon"}).json()["total"]
    packages = []
    for price, text in enumerate(
        (
            "Salmon 2 pieces per person",
            "Unlimited salmon",
            "Unlimited akami",
            "Salmon 2 pieces per round",
            "All you can eat sushi",
        ),
        start=30,
    ):
        proof = services.reader.allowances(text)
        packages.append(
            PlacePackage.model_validate(
                {
                    **OFFER.model_dump(),
                    "price": price,
                    "id": str(price),
                    "menu_text": text,
                    "includes": list(proof) or (["salmon"] if price == 33 else []),
                    "allowances": proof,
                }
            )
        )
    services.real.replace(
        [place("gama", DC, "11001")],
        [menu("gama", line("gama", "salmon", 4, 1), packages=packages)],
    )

    def query(text):
        return client.get("/api/places/search", params={"q": text}).json()

    assert query("ayce salmon")["total"] == 1
    strict = query("unlimited salmon")
    assert strict["spread"]["packages"] == [31]
    [tier] = strict["results"][0]["packages"]
    assert tier["allowances"]["salmon"]["excerpt"] == "Unlimited salmon"
    assert not query("unlimited salmon under $30")["total"]
    assert not query("both unlimited salmon and akami")["total"]
