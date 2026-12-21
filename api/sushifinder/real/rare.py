"""Hard-to-find cuts on real menus, and since when they were seen there."""

from __future__ import annotations

from ..ontology import Ontology
from ..schemas import Model
from .feed import FeedLine
from .models import PlaceLine, Where
from .store import RealData
from .where import Found


class RareOnMenus(Model):
    cut: str
    #: One dish for each restaurant, the nearest first, or the priced ones without a place.
    found: list[FeedLine]


class RareFinds(Model):
    where: Where | None = None
    #: Menus that were read in this area, which is how far "not found" reaches.
    menus: int
    cuts: list[RareOnMenus]


def find_rare(data: RealData, ontology: Ontology, found: Found | None, miles: float) -> RareFinds:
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
    rare = [cut.id for cut in ontology.cuts if cut.rare]
    on_menu: dict[str, list[FeedLine]] = {cut: [] for cut in rare}
    for place, rows in data.lines(rare).items():
        if place not in cards:
            continue
        for cut in rare:
            if fit := [r for r in rows if r.cut == cut]:
                on_menu[cut].append(FeedLine(place=cards[place], line=min(fit, key=_best)))
    for entries in on_menu.values():
        entries.sort(
            key=lambda e: (
                e.place.distance_mi if e.place.distance_mi is not None else 0.0,
                *_best(e.line),
                e.place.name,
            )
        )
    return RareFinds(
        where=where,
        menus=sum(c.menu.status == "read" for c in cards.values()),
        cuts=[RareOnMenus(cut=cut, found=entries) for cut, entries in on_menu.items()],
    )


def _best(line: PlaceLine) -> tuple:
    """Fish on rice or on its own before a roll, and a price before none."""
    each = line.per_piece or line.price
    return (line.style == "roll", each is None, each or 0.0, line.id)
