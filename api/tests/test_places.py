"""Search over real places, on a small list made up for these tests."""

from __future__ import annotations

from collections.abc import Iterator

import pytest

from sushifinder.config import REPO_DIR
from sushifinder.ontology import Ontology
from sushifinder.real.models import Place, PlaceLine, PlaceMenu, PlacePackage, PricePoint, SourceRef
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
    base = {"name": cut.title(), "style": "nigiri", "menu_text": f"{cut} {price}"}
    return PlaceLine(
        id=f"{place}-{cut}-{price}",
        place=place,
        cut=cut,
        price=price,
        pieces=pieces,
        url=f"https://{place}.example/menu",
        read_on=DAY,
        first_seen=DAY,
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
    assert ids(search.search(Asked("unlimited salmon"))) == ["gama"]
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
