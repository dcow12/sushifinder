"""What one order would cost at each restaurant, going by its own menu.

A total only counts what the menu settles. A price without a piece count is
shown beside the total, never turned into a price a piece.
"""

from __future__ import annotations

from math import ceil
from typing import Literal

from ..schemas import Model
from .models import PlaceCard, PlaceLine, PlacePackage, Where
from .store import RealData
from .where import NEARBY, Found

#: Cuts in one order, and pieces of one cut.
MOST_CUTS = 12
MOST_PIECES = 60
PAGE = 25
MOST_OFFERS = 8

#: What a menu's plain word also answers. "Tuna" is not a promise of lean bluefin,
#: so these only go from the plain word to the exact cut, and never the other way.
ALSO = {
    "maguro": ("akami", "yellowfin"),
    "toro-any": ("otoro", "chutoro"),
    "uni": ("hokkaido-uni",),
    "bluefin-any": ("akami",),
}

State = Literal["priced", "no-count", "no-price", "missing"]


class OrderItem(Model):
    cut: str
    pieces: int
    #: "no-count": there is a price, but the menu does not say for how many pieces.
    state: State
    line: PlaceLine | None = None
    #: How many times to order it, because menus sell pieces in sets.
    orders: int | None = None
    cost: float | None = None


class Quote(Model):
    place: PlaceCard
    items: list[OrderItem]
    #: Cost of the priced items, null when there are none.
    total: float | None
    #: Whether the total covers the whole order.
    complete: bool
    #: The cheapest all-you-can-eat offer here, whatever it covers.
    package: PlacePackage | None = None


class Offer(Model):
    place: PlaceCard
    package: PlacePackage


class OrderAnswer(Model):
    where: Where | None = None
    quotes: list[Quote]
    #: Restaurants in reach whose menu lists at least one of the items.
    total: int
    complete: int
    #: Set prices in reach, the lowest for each restaurant. Few say what they cover.
    offers: list[Offer]


def price_order(data: RealData, want: dict[str, int], found: Found | None) -> OrderAnswer:
    where = found.where if found else None
    point = where is not None and where.kind == "point"
    cards = {
        c.id: c
        for c in data.cards(
            center=(where.lat, where.lng) if where and point else None,
            miles=NEARBY if point else None,
            counties=found.counties if found else None,
        )
    }
    cuts = {c for cut in want for c in (cut, *ALSO.get(cut, ()))}
    lines = data.lines(cuts) if want else {}
    listed = {place: rows for place, rows in lines.items() if place in cards}
    packages = data.packages(cards)
    quotes = []
    for place, rows in listed.items():
        if quote := quote_for(cards[place], want, rows, packages.get(place, [])):
            quotes.append(quote)
    quotes.sort(key=_rank)
    return OrderAnswer(
        where=where,
        quotes=quotes[:PAGE],
        total=len(quotes),
        complete=sum(q.complete for q in quotes),
        offers=_offers(cards, packages),
    )


def quote_for(
    card: PlaceCard, want: dict[str, int], rows: list[PlaceLine], packages: list[PlacePackage]
) -> Quote | None:
    """The order at one restaurant. None when its menu lists nothing of it."""
    items = [_item(cut, pieces, rows) for cut, pieces in want.items()]
    if all(item.state == "missing" for item in items):
        return None
    costs = [item.cost for item in items if item.cost is not None]
    return Quote(
        place=card,
        items=items,
        total=round(sum(costs), 2) if costs else None,
        complete=len(costs) == len(items),
        package=min(packages, key=lambda p: p.price, default=None),
    )


def _offers(cards: dict[str, PlaceCard], packages: dict[str, list[PlacePackage]]) -> list[Offer]:
    offers = [
        Offer(place=cards[place], package=min(found, key=lambda p: (p.price, p.id)))
        for place, found in packages.items()
        if found and cards[place].status == "open"
    ]
    offers.sort(key=lambda o: (o.package.price, o.place.distance_mi or 0.0, o.place.id))
    return offers[:MOST_OFFERS]


def _item(cut: str, pieces: int, rows: list[PlaceLine]) -> OrderItem:
    wanted = (cut, *ALSO.get(cut, ()))
    # A roll is another dish, so only fish on rice or on its own answers.
    fit = [r for r in rows if r.cut in wanted and r.style in ("nigiri", "sashimi")]
    counted = [r for r in fit if r.price and r.pieces]
    if counted:
        best = min(counted, key=lambda r: (_cost(r, pieces), r.style != "nigiri", r.id))
        orders = ceil(pieces / (best.pieces or 1))
        return OrderItem(
            cut=cut,
            pieces=pieces,
            state="priced",
            line=best,
            orders=orders,
            cost=round(orders * (best.price or 0), 2),
        )
    priced = [r for r in fit if r.price]
    if priced:
        best = min(priced, key=lambda r: (r.price or 0, r.style != "nigiri", r.id))
        return OrderItem(cut=cut, pieces=pieces, state="no-count", line=best)
    if fit:
        return OrderItem(cut=cut, pieces=pieces, state="no-price", line=fit[0])
    return OrderItem(cut=cut, pieces=pieces, state="missing")


def _cost(line: PlaceLine, pieces: int) -> float:
    return ceil(pieces / (line.pieces or 1)) * (line.price or 0)


def _rank(quote: Quote) -> tuple:
    """The most answered order first, then the cheapest, then the nearest."""
    states = [item.state for item in quote.items]
    miles = quote.place.distance_mi
    return (
        -states.count("priced"),
        states.count("missing"),
        states.count("no-price"),
        quote.total if quote.total is not None else float("inf"),
        miles if miles is not None else float("inf"),
        quote.place.id,
    )
