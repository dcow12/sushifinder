"""One exact craving, held against every menu in reach.

Search leaves out what misses a limit. This keeps near misses and says what is
off about each, wish by wish, because the second-best otoro is still an answer.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Literal

from ..ontology import Ontology
from ..schemas import Model, Style
from .models import PlaceCard, PlaceLine, Where
from .order import ALSO
from .store import RealData
from .where import NEARBY, Found

PAGE = 30
#: A price this much over the budget, or a drive this much longer, still counts as close.
OVER = 1.25
FARTHER = 2.0

State = Literal["met", "close", "unknown", "missed"]
WORTH: dict[State, int] = {"met": 4, "close": 3, "unknown": 1, "missed": 0}
#: The fish is the craving. The rest is about getting it.
WEIGHT = {"fish": 5, "style": 2, "budget": 2, "distance": 1}
FISH_ON_ITS_OWN = ("nigiri", "sashimi")


class Wish(Model):
    wish: Literal["fish", "style", "budget", "distance"]
    state: State


class Nearest(Model):
    """The line on one menu that comes closest."""

    place: PlaceCard
    line: PlaceLine
    per_piece: float | None = None
    wishes: list[Wish]
    #: Whether every wish is met.
    all_met: bool


class CraveAnswer(Model):
    where: Where | None = None
    results: list[Nearest]
    total: int
    #: Restaurants that meet every wish.
    exact: int


def crave(
    data: RealData,
    ontology: Ontology,
    cut: str,
    *,
    style: Style | None = None,
    budget: float | None = None,
    found: Found | None = None,
    miles: float | None = None,
) -> CraveAnswer:
    where = found.where if found else None
    point = where is not None and where.kind == "point"
    reach = (miles or NEARBY) if point else None
    cards = data.cards(
        center=(where.lat, where.lng) if where and point else None,
        miles=reach * FARTHER if reach else None,
        counties=found.counties if found else None,
    )
    same = {cut, *ALSO.get(cut, ())}
    related = set(ontology.by_id[cut].related) - same
    lines = data.lines(same | related)
    results = []
    for card in cards:
        options = [
            _judge(card, line, line.cut in same, style, budget, reach)
            for line in lines.get(card.id, ())
        ]
        if options:
            results.append(min(options, key=_rank))
    results.sort(key=_rank)
    return CraveAnswer(
        where=where,
        results=results[:PAGE],
        total=len(results),
        exact=sum(r.all_met for r in results),
    )


def _judge(
    card: PlaceCard,
    line: PlaceLine,
    same: bool,
    style: Style | None,
    budget: float | None,
    reach: float | None,
) -> Nearest:
    each = line.per_piece
    wishes = [Wish(wish="fish", state="met" if same else "close")]
    if style:
        both_plain = {style, line.style} <= set(FISH_ON_ITS_OWN)
        state: State = "met" if line.style == style else "close" if both_plain else "missed"
        wishes.append(Wish(wish="style", state=state))
    if budget is not None:
        wishes.append(Wish(wish="budget", state=_within(each, budget, OVER)))
    if reach is not None:
        wishes.append(Wish(wish="distance", state=_within(card.distance_mi, reach, FARTHER)))
    return Nearest(
        place=card,
        line=line,
        per_piece=round(each, 4) if each is not None else None,
        wishes=wishes,
        all_met=all(w.state == "met" for w in wishes),
    )


def _within(value: float | None, limit: float, slack: float) -> State:
    if value is None:
        return "unknown"
    return "met" if value <= limit else "close" if value <= limit * slack else "missed"


def _score(wishes: Iterable[Wish]) -> int:
    return sum(WEIGHT[w.wish] * WORTH[w.state] for w in wishes)


def _rank(result: Nearest) -> tuple:
    """Everything asked for first, then the closest, the cheapest piece and the nearest."""
    far = float("inf")
    miles = result.place.distance_mi
    return (
        not result.all_met,
        -_score(result.wishes),
        # Fish on rice or on its own before a roll with the same fish in it.
        result.line.style not in FISH_ON_ITS_OWN,
        result.per_piece if result.per_piece is not None else far,
        miles if miles is not None else far,
        result.line.price if result.line.price is not None else far,
        result.place.id,
        result.line.id,
    )
