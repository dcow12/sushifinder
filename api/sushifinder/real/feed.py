"""What is new, from dates in the data and nothing else."""

from __future__ import annotations

from collections import defaultdict

from ..ontology import Ontology
from ..schemas import Model
from .models import PlaceCard, PlaceLine
from .store import RealData

MOST = 12


class FeedLine(Model):
    place: PlaceCard
    line: PlaceLine


class PriceChange(Model):
    place: PlaceCard
    line: PlaceLine
    before: float
    before_on: str
    now: float
    now_on: str


class Feed(Model):
    #: The day the first import ran. Nothing from that day counts as new.
    since: str
    #: Places that came onto the list after it.
    places: list[PlaceCard]
    #: Dishes that were not on a menu the time before.
    dishes: list[FeedLine]
    changes: list[PriceChange]
    seasonal: list[FeedLine]
    #: Hard-to-find cuts that a menu lists now.
    rare: list[FeedLine]
    menus: int


def read_feed(data: RealData, ontology: Ontology) -> Feed:
    cards = {c.id: c for c in data.cards()}
    lines = {p: rows for p, rows in data.lines().items() if p in cards}
    first_place = min((d for d in data.first_seen().values()), default="")
    fresh = [(p, d) for p, d in data.first_seen().items() if d > first_place and p in cards]
    fresh.sort(key=lambda pair: (pair[1], pair[0]), reverse=True)

    new, seasonal, rare = [], [], []
    for place, rows in lines.items():
        opened = min(r.first_seen for r in rows)
        for row in rows:
            entry = FeedLine(place=cards[place], line=row)
            if row.first_seen > opened:
                new.append(entry)
            if row.seasonal:
                seasonal.append(entry)
            if ontology.by_id[row.cut].rare:
                rare.append(entry)

    history: dict[str, list] = defaultdict(list)
    for point in data.prices(lines):
        history[point.line].append(point)
    by_id = {r.id: (p, r) for p, rows in lines.items() for r in rows}
    changes = []
    for line, points in history.items():
        found = by_id.get(line)
        if not found or len(points) < 2 or points[-1].price == points[-2].price:
            continue
        # Another number of pieces makes it another offer, not another price.
        if points[-1].pieces != points[-2].pieces:
            continue
        changes.append(
            PriceChange(
                place=cards[found[0]],
                line=found[1],
                before=points[-2].price,
                before_on=points[-2].seen_on,
                now=points[-1].price,
                now_on=points[-1].seen_on,
            )
        )
    new.sort(key=lambda e: (e.line.first_seen, e.line.id), reverse=True)
    changes.sort(key=lambda c: (c.now_on, c.line.id), reverse=True)
    return Feed(
        since=first_place,
        places=[cards[p] for p, _ in fresh[:MOST]],
        dishes=new[:MOST],
        changes=changes[:MOST],
        seasonal=_one_each(seasonal),
        rare=_one_each(rare),
        menus=len(lines),
    )


def _one_each(entries: list[FeedLine]) -> list[FeedLine]:
    """At most two dishes a restaurant, taking turns between the cuts, priced ones first."""
    kept: list[FeedLine] = []
    count: dict[str, int] = defaultdict(int)
    turn: dict[str, int] = defaultdict(int)
    order = []
    for entry in sorted(entries, key=lambda e: (e.line.price is None, e.line.id)):
        order.append((turn[entry.line.cut], entry.line.cut, entry))
        turn[entry.line.cut] += 1
    for *_, entry in sorted(order, key=lambda item: item[:2]):
        if count[entry.place.id] < 2:
            count[entry.place.id] += 1
            kept.append(entry)
    return kept[:MOST]
