"""What each cut costs on the menus in reach, and where to get it. Feeds the taste profile."""

from __future__ import annotations

from collections import Counter, defaultdict

from ..schemas import Model
from .feed import FeedLine
from .models import PlaceCard, PlaceLine, Where
from .store import RealData
from .where import Found

#: Extras to offer as a taste, by how many menus use them.
EXTRAS = 12


class CutOnMenus(Model):
    cut: str
    #: Menus with a line that fits, on rice or on its own.
    menus: int
    #: The cheapest piece, or the nearest place when no menu says what one costs.
    best: FeedLine
    per_piece: float | None = None


class CutsOnMenus(Model):
    where: Where | None = None
    menus: int
    cuts: list[CutOnMenus]
    extras: list[str]


def cuts_on_menus(
    data: RealData,
    found: Found | None,
    miles: float | None = None,
    most: float | None = None,
    wanted: frozenset[str] = frozenset(),
    without: frozenset[str] = frozenset(),
) -> CutsOnMenus:
    """Leaves out lines over the price for a piece, and those with an unwanted extra.

    A line with something wanted, such as yuzu, comes before a cheaper one.
    """
    where = found.where if found else None
    point = where is not None and where.kind == "point"
    cards = {
        c.id: c
        for c in data.cards(
            center=(where.lat, where.lng) if where and point else None,
            miles=miles if point else None,
            counties=found.counties if found else None,
        )
    }
    fit: dict[str, list[tuple[PlaceCard, PlaceLine]]] = defaultdict(list)
    extras: Counter[str] = Counter()
    for place, rows in data.lines().items():
        if place not in cards:
            continue
        fish = [r for r in rows if r.style in ("nigiri", "sashimi")]
        extras.update({word for r in fish for word in r.ingredients})
        for row in fish:
            if without & _words(row):
                continue
            if most is not None and (row.per_piece is None or row.per_piece > most):
                continue
            fit[row.cut].append((cards[place], row))
    cuts = []
    for cut, options in sorted(fit.items()):
        card, line = min(options, key=lambda o: (-len(wanted & _words(o[1])), *_rank(o)))
        cuts.append(
            CutOnMenus(
                cut=cut,
                menus=len({c.id for c, _ in options}),
                best=FeedLine(place=card, line=line),
                per_piece=round(line.per_piece, 4) if line.per_piece else None,
            )
        )
    return CutsOnMenus(
        where=where,
        menus=sum(c.menu.status == "read" for c in cards.values()),
        cuts=cuts,
        extras=[word for word, _ in extras.most_common(EXTRAS)],
    )


def _words(line: PlaceLine) -> set[str]:
    return {*line.ingredients, line.preparation or ""}


def _rank(option: tuple[PlaceCard, PlaceLine]) -> tuple:
    card, line = option
    each = line.per_piece
    miles = card.distance_mi if card.distance_mi is not None else 0.0
    return (each is None, each or 0.0, miles, line.price is None, card.name, line.id)
