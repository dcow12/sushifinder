"""A real set price next to the same order by the piece.

Few all-you-can-eat restaurants print a price for one piece. Where one does, its own
prices are used. Next to them stand the nearest restaurants that price the whole order,
by name. Nothing is averaged, and no restaurant is given a price it did not print.
"""

from __future__ import annotations

from ..geo import haversine_miles
from ..schemas import Model
from .ayce import AycePick, pick_for, sells_ayce
from .models import PlaceCard, PlacePackage, Where
from .order import ALSO, Quote, quote_for
from .store import RealData
from .where import Found

#: How many other restaurants to show, and how far from the first one they may be.
MOST_ELSEWHERE = 3
REACH = 40.0


class AyceWorth(Model):
    place: PlaceCard
    #: Every set price that was read, lowest first. Never empty.
    packages: list[PlacePackage]
    #: How far each fish is known to be there. None of this says the price covers it.
    picks: list[AycePick]
    #: The order at this restaurant's own prices by the piece. Null when its menu lists none of it.
    own: Quote | None = None
    #: The nearest others that price the whole order. Their distance is from this restaurant.
    elsewhere: list[Quote]


class WorthAnswer(Model):
    where: Where | None = None
    #: Nearest first, or by name without a point to measure from.
    places: list[AyceWorth]
    #: Places in the same area with confirmed all you can eat and no set price that was read.
    unpriced: int


def ayce_worth(
    data: RealData, want: dict[str, int], found: Found | None, at: str | None = None
) -> WorthAnswer:
    where = found.where if found else None
    point = where is not None and where.kind == "point"
    cards = [
        card
        for card in data.cards(center=(where.lat, where.lng) if where and point else None)
        if card.status == "open"
    ]
    inside = cards
    if found and found.counties:
        near = {card.id for card in data.cards(counties=found.counties)}
        inside = [card for card in cards if card.id in near]
    packages = data.packages()
    sellers = [card for card in inside if sells_ayce(card, bool(packages.get(card.id)))]
    priced = [card for card in sellers if packages.get(card.id) and at in (None, card.id)]
    lines = data.lines({c for cut in want for c in (cut, *ALSO.get(cut, ()))})
    quotes = [
        quote
        for card in cards
        if (quote := quote_for(card, want, lines.get(card.id, []), packages.get(card.id, [])))
    ]
    menus = data.lines(places=[card.id for card in priced])
    own = {quote.place.id: quote for quote in quotes}
    places = [
        AyceWorth(
            place=card,
            packages=sorted(packages[card.id], key=lambda p: (p.price, p.id)),
            picks=[pick_for(cut, menus.get(card.id, []), packages[card.id]) for cut in want],
            own=own.get(card.id),
            elsewhere=_nearest(card, quotes),
        )
        for card in priced
    ]
    places.sort(key=lambda p: (p.place.distance_mi or 0.0, p.place.name.lower(), p.place.id))
    unpriced = sum(not packages.get(card.id) for card in sellers)
    return WorthAnswer(where=where, places=places, unpriced=unpriced)


def _nearest(card: PlaceCard, quotes: list[Quote]) -> list[Quote]:
    def miles(other: PlaceCard) -> float:
        return round(haversine_miles(card.lat, card.lng, other.lat, other.lng), 1)

    others = [
        quote.model_copy(
            update={"place": quote.place.model_copy(update={"distance_mi": miles(quote.place)})}
        )
        for quote in quotes
        if quote.complete and quote.place.id != card.id
    ]
    reachable = [quote for quote in others if (quote.place.distance_mi or 0.0) <= REACH]
    reachable.sort(key=lambda q: (q.place.distance_mi, q.total, q.place.id))
    return reachable[:MOST_ELSEWHERE]
