"""Real restaurants: search, one place, and how complete the list is."""

from __future__ import annotations

import json
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query

from ..real.ayce import AyceAnswer, ayce_for
from ..real.crave import CraveAnswer, crave
from ..real.cuts import CutsOnMenus, cuts_on_menus
from ..real.desk import Report
from ..real.feed import Feed, read_feed
from ..real.models import (
    Place,
    PlaceLine,
    PlaceMenu,
    PlacePackage,
    PlaceSearch,
    PricePoint,
    Where,
)
from ..real.order import MOST_CUTS, MOST_PIECES, OrderAnswer, price_order
from ..real.rare import RareFinds, find_rare
from ..real.search import Asked
from ..real.where import Found
from ..real.worth import WorthAnswer, ayce_worth
from ..schemas import Model, Style
from ..services import Services, ServicesDep

router = APIRouter(prefix="/places", tags=["places"])

Miles = Annotated[str | None, Query(max_length=10, description="Miles, or 'any'")]


class PlacePage(Model):
    place: Place
    menu: PlaceMenu
    #: Every price that was read, oldest first. Days without an entry were not checked.
    prices: list[PricePoint]
    #: What visitors sent in and a person approved.
    reports: list[Report]


class Suggestions(Model):
    places: list[str]


@router.get("/search")
def search(
    services: ServicesDep,
    q: Annotated[str, Query(max_length=200)] = "",
    near: Annotated[str | None, Query(max_length=80, description="A town, area or ZIP")] = None,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lng: Annotated[float | None, Query(ge=-180, le=180)] = None,
    box: Annotated[
        str | None, Query(max_length=80, description="Map view: south,north,west,east")
    ] = None,
    mi: Miles = None,
    pc: Annotated[str | None, Query(description="Most for one piece, or 'any'")] = None,
    pp: Annotated[str | None, Query(description="Most for an AYCE package, or 'any'")] = None,
    mode: str | None = None,
    style: str | None = None,
    sort: str | None = None,
    kind: Annotated[str | None, Query(max_length=40)] = None,
    offset: Annotated[int, Query(ge=0, le=5000)] = 0,
) -> PlaceSearch:
    """Restaurants whose own menu answers the craving, then those nobody has read yet."""
    overrides = {"mi": mi, "pc": pc, "pp": pp, "mode": mode, "style": style, "sort": sort}
    spot = (lat, lng) if lat is not None and lng is not None else None
    return services.places.search(
        Asked(q, near, spot, _box(box), overrides, kind=kind, offset=offset)
    )


def _box(raw: str | None) -> tuple[float, float, float, float] | None:
    if not raw:
        return None
    try:
        south, north, west, east = (float(part) for part in raw.split(","))
    except ValueError:
        raise HTTPException(422, "The map view needs four numbers.") from None
    if not (-90 <= south <= north <= 90 and -180 <= west <= east <= 180):
        raise HTTPException(422, "The map view is not on the map.")
    return south, north, west, east


@router.get("/suggest")
def suggest(services: ServicesDep, q: Annotated[str, Query(max_length=60)]) -> Suggestions:
    """Names of towns, areas and ZIP codes that start with these letters."""
    return Suggestions(places=services.where.suggest(q))


@router.get("/coverage")
def coverage(services: ServicesDep) -> dict[str, Any]:
    """Counts by state, county and city, as the last import measured them."""
    path = services.settings.data_dir / "real" / "coverage.json"
    return json.loads(path.read_text(encoding="utf-8"))


@router.get("/order")
def order(
    services: ServicesDep,
    want: Annotated[str, Query(max_length=400, description="Such as salmon:4,uni:2")],
    near: Annotated[str | None, Query(max_length=80)] = None,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lng: Annotated[float | None, Query(ge=-180, le=180)] = None,
) -> OrderAnswer:
    """The cost of the same order at each restaurant, as far as its menu tells."""
    items = _items(want, set(services.ontology.by_id))
    found = _found(services, near, lat, lng)
    return price_order(services.real, items, found, services.pricing)


@router.get("/ayce")
def ayce(
    services: ServicesDep,
    want: Annotated[str, Query(max_length=400, description="Such as salmon:4,uni:2")],
    near: Annotated[str | None, Query(max_length=80)] = None,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lng: Annotated[float | None, Query(ge=-180, le=180)] = None,
) -> AyceAnswer:
    """Real all-you-can-eat places for an order, and how far each menu is known to have it."""
    items = _items(want, set(services.ontology.by_id))
    return ayce_for(services.real, list(items), _found(services, near, lat, lng))


@router.get("/ayce/worth")
def worth(
    services: ServicesDep,
    want: Annotated[str, Query(max_length=400, description="Such as salmon:4,uni:2")],
    at: Annotated[str | None, Query(max_length=120, description="Only this restaurant")] = None,
    near: Annotated[str | None, Query(max_length=80)] = None,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lng: Annotated[float | None, Query(ge=-180, le=180)] = None,
) -> WorthAnswer:
    """Real set prices next to the same order by the piece, there and at the nearest others."""
    items = _items(want, set(services.ontology.by_id))
    answer = ayce_worth(services.real, items, _found(services, near, lat, lng), at)
    if at and not answer.places:
        raise HTTPException(404, "We have no set price for this restaurant.")
    return answer


@router.get("/crave")
def closest(
    services: ServicesDep,
    cut: Annotated[str, Query(max_length=40)],
    style: Style | None = None,
    budget: Annotated[float | None, Query(gt=0, le=500, description="Most for one piece")] = None,
    mi: Annotated[float | None, Query(gt=0, le=200)] = None,
    near: Annotated[str | None, Query(max_length=80)] = None,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lng: Annotated[float | None, Query(ge=-180, le=180)] = None,
) -> CraveAnswer:
    """The menus that come closest to one exact craving, and what is off about each."""
    if cut not in services.ontology.by_id:
        raise HTTPException(422, "That is not a cut we know.")
    found = _found(services, near, lat, lng)
    return crave(
        services.real,
        services.ontology,
        cut,
        style=style,
        budget=budget,
        found=found,
        miles=mi,
    )


Words = Annotated[str, Query(max_length=300, description="Such as yuzu,torched")]


@router.get("/cuts")
def cuts(
    services: ServicesDep,
    wanted: Words = "",
    without: Words = "",
    pc: Annotated[float | None, Query(gt=0, le=500, description="Most for one piece")] = None,
    mi: Annotated[float | None, Query(gt=0, le=200)] = None,
    near: Annotated[str | None, Query(max_length=80)] = None,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lng: Annotated[float | None, Query(ge=-180, le=180)] = None,
) -> CutsOnMenus:
    """Every cut on a real menu in reach, with the best line for each."""
    return cuts_on_menus(
        services.real,
        _found(services, near, lat, lng),
        miles=mi,
        most=pc,
        wanted=frozenset(filter(None, wanted.split(","))),
        without=frozenset(filter(None, without.split(","))),
    )


@router.get("/rare")
def rare(
    services: ServicesDep,
    mi: Annotated[float, Query(gt=0, le=200)] = 25,
    near: Annotated[str | None, Query(max_length=80)] = None,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lng: Annotated[float | None, Query(ge=-180, le=180)] = None,
) -> RareFinds:
    """Which real menus list the cuts that are hard to find."""
    return find_rare(services.real, services.ontology, _found(services, near, lat, lng), mi)


def _found(
    services: Services, near: str | None, lat: float | None, lng: float | None
) -> Found | None:
    if near:
        if found := services.where.named(near):
            return found
        raise HTTPException(404, "That place is not one we know. Try a town, county or ZIP code.")
    if lat is not None and lng is not None:
        return Found(Where(label="your location", kind="point", lat=lat, lng=lng), None, "")
    return None


def _items(raw: str, known: set[str]) -> dict[str, int]:
    items: dict[str, int] = {}
    for part in filter(None, raw.split(",")):
        cut, _, count = part.partition(":")
        if cut not in known or not count.isdecimal() or not 1 <= int(count) <= MOST_PIECES:
            raise HTTPException(422, "An order is a list like salmon:4,uni:2.")
        items[cut] = int(count)
    if not 1 <= len(items) <= MOST_CUTS:
        raise HTTPException(422, f"An order has 1 to {MOST_CUTS} kinds of fish.")
    return items


@router.get("/feed")
def feed(services: ServicesDep) -> Feed:
    """New places, dishes and prices since the first import."""
    return read_feed(services.real, services.ontology)


@router.get("/{place_id}")
def place(services: ServicesDep, place_id: str) -> PlacePage:
    found = services.real.place(place_id)
    if not found:
        raise HTTPException(404, "This restaurant is not on the list.")
    (card,) = services.real.cards(ids=[place_id], closed=True)
    lines: list[PlaceLine] = services.real.lines(places=[place_id]).get(place_id, [])
    packages: list[PlacePackage] = services.real.packages([place_id]).get(place_id, [])
    return PlacePage(
        place=found,
        menu=PlaceMenu(
            place=place_id,
            status=card.menu.status,
            note=card.menu.note,
            read_on=card.menu.read_on,
            urls=sorted({x.url for x in [*lines, *packages]}),
            lines=lines,
            packages=packages,
        ),
        prices=services.real.prices([place_id]),
        reports=services.desk.reports(place_id),
    )
