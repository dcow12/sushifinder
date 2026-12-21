"""Alerts on real menus: a craving, a price limit and an area.

Saving one notes what menus answer it today. Later readings of the menus are held
against that note, so only a dish that is new, or cheaper than before, is news.
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from typing import Literal

from ..schemas import Model
from ..store import Store
from ..store.base import UNDO_FOR, iso_before, new_id, now_iso, text_of
from .models import PlaceCard, PlaceLine, PlaceSearch
from .search import Asked, PlaceSearchService
from .store import RealData

MOST_WATCHES = 30
KEYS = ("near", "mi", "pc", "style")

Reason = Literal["new", "cheaper"]


class Watch(Model):
    id: str
    query: str
    #: near, mi, pc and style, as on the search page.
    params: dict[str, str]
    created_at: str
    #: Dishes on real menus that answer it today.
    matching_now: int


class Find(Model):
    #: The watch and the menu line together.
    id: str
    query: str
    reason: Reason
    #: The price before, for "cheaper".
    before: float | None = None
    found_at: str
    read: bool
    place: PlaceCard
    line: PlaceLine


class Finds(Model):
    unread: int
    finds: list[Find]


class Watches:
    def __init__(self, store: Store, data: RealData, places: PlaceSearchService) -> None:
        self._store, self._data, self._places = store, data, places

    def look(self, query: str, params: dict[str, str]) -> PlaceSearch:
        """Everything on real menus that answers, without pages."""
        overrides = {k: params.get(k) for k in ("mi", "pc", "style")} | {"mode": "alacarte"}
        return self._places.search(
            Asked(query, params.get("near"), overrides=overrides, everything=True)
        )

    def lines(self, query: str, params: dict[str, str]) -> dict[str, PlaceLine]:
        found = self.look(query, params)
        return {x.id: x for r in found.results if r.match != "related" for x in r.lines}

    def add(self, visitor: str, query: str, params: dict[str, str]) -> Watch:
        watch = Watch(id=new_id(), query=query, params=params, created_at=now_iso(), matching_now=0)
        now = self.lines(query, params)
        with self._store.transaction() as db:
            db.run(
                "INSERT INTO watches (id, visitor, query, params, created_at) "
                "VALUES (?, ?, ?, ?, ?)",
                [watch.id, visitor, query, json.dumps(params), watch.created_at],
            )
            for line in now.values():
                _note(db, watch.id, line, watch.created_at)
        return watch.model_copy(update={"matching_now": _dishes(now)})

    def of(self, visitor: str) -> list[Watch]:
        return [
            Watch(
                id=r["id"],
                query=r["query"],
                params=_params(r),
                created_at=text_of(r["created_at"]),
                matching_now=_dishes(self.lines(r["query"], _params(r))),
            )
            for r in self._rows("WHERE visitor = ? AND removed_at IS NULL", [visitor])
        ]

    def count(self, visitor: str) -> int:
        return len(self._rows("WHERE visitor = ? AND removed_at IS NULL", [visitor]))

    def remove(self, visitor: str, watch: str) -> bool:
        with self._store.transaction() as db:
            db.run("DELETE FROM watches WHERE removed_at < ?", [iso_before(UNDO_FOR)])
            return bool(
                db.run(
                    "UPDATE watches SET removed_at = ? "
                    "WHERE id = ? AND visitor = ? AND removed_at IS NULL",
                    [now_iso(), watch, visitor],
                )
            )

    def restore(self, visitor: str, watch: str) -> bool:
        with self._store.transaction() as db:
            return bool(
                db.run(
                    "UPDATE watches SET removed_at = NULL "
                    "WHERE id = ? AND visitor = ? AND removed_at IS NOT NULL",
                    [watch, visitor],
                )
            )

    def check(self) -> int:
        """Hold every watch against the menus as they are now. Returns how much is news."""
        news = 0
        for row in self._rows("", []):
            lines = self.lines(row["query"], _params(row))
            now = now_iso()
            with self._store.transaction() as db:
                known = {
                    r["line"]: r["price"]
                    for r in db.execute(
                        "SELECT line, price FROM watch_lines WHERE watch = ?", [row["id"]]
                    )
                }
                for line in lines.values():
                    if line.id not in known:
                        # Under the limit for the first time can also mean it got cheaper.
                        before = self._earlier_price(db, line, text_of(row["created_at"])[:10])
                        _note(db, row["id"], line, now, "cheaper" if before else "new", before)
                        news += 1
                        continue
                    before = known[line.id]
                    if line.price is None or before is None or line.price == before:
                        continue
                    cheaper = line.price < before
                    db.run(
                        "UPDATE watch_lines SET price = ?"
                        + (", before = ?, reason = 'cheaper', found_at = ?, read_at = NULL"
                           if cheaper else "")
                        + " WHERE watch = ? AND line = ?",
                        [line.price, *([before, now] if cheaper else []), row["id"], line.id],
                    )  # fmt: skip
                    news += cheaper
        return news

    @staticmethod
    def _earlier_price(db, line: PlaceLine, since: str) -> float | None:
        """What a dish cost before, when it was on the menu before the watch began."""
        if line.price is None or line.first_seen > since:
            return None
        rows = db.execute(
            "SELECT price, pieces FROM place_prices WHERE line = ? AND seen_on < ? "
            "ORDER BY seen_on DESC LIMIT 1",
            [line.id, line.read_on],
        )
        earlier = next(iter(rows), None)
        if not earlier or earlier["pieces"] != line.pieces or earlier["price"] <= line.price:
            return None
        return earlier["price"]

    def finds(self, visitor: str) -> Finds:
        with self._store.transaction() as db:
            rows = list(
                db.execute(
                    "SELECT l.*, w.query FROM watch_lines l JOIN watches w ON w.id = l.watch "
                    "WHERE w.visitor = ? AND w.removed_at IS NULL AND l.reason IS NOT NULL "
                    "ORDER BY l.found_at DESC, l.line LIMIT 100",
                    [visitor],
                )
            )
        cards = {c.id: c for c in self._data.cards(ids={r["place"] for r in rows})}
        lines = {x.id: x for found in self._data.lines(places=cards).values() for x in found}
        # A dish that has left the menu since is no longer worth a trip.
        finds = [
            Find(
                id=f"{r['watch']}:{r['line']}",
                query=r["query"],
                reason=r["reason"],
                before=r["before"],
                found_at=text_of(r["found_at"]),
                read=r["read_at"] is not None,
                place=cards[r["place"]],
                line=lines[r["line"]],
            )
            for r in rows
            if r["place"] in cards and r["line"] in lines
        ]
        return Finds(unread=sum(not f.read for f in finds), finds=finds)

    def mark_read(self, visitor: str) -> None:
        with self._store.transaction() as db:
            db.run(
                "UPDATE watch_lines SET read_at = ? WHERE read_at IS NULL AND reason IS NOT NULL "
                "AND watch IN (SELECT id FROM watches WHERE visitor = ?)",
                [now_iso(), visitor],
            )

    def _rows(self, where: str, params: Iterable[str]) -> list[dict]:
        with self._store.transaction() as db:
            return list(
                db.execute(
                    f"SELECT * FROM watches {where} ORDER BY created_at DESC, id", list(params)
                )
            )


def _dishes(lines: dict[str, PlaceLine]) -> int:
    """One dish sold as nigiri or as sashimi is two lines."""
    return len({(x.place, x.url, x.menu_text, x.name) for x in lines.values()})


def _note(
    db,
    watch: str,
    line: PlaceLine,
    at: str,
    reason: Reason | None = None,
    before: float | None = None,
) -> None:
    db.run(
        "INSERT INTO watch_lines (watch, line, place, price, before, reason, found_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        [watch, line.id, line.place, line.price, before, reason, at],
    )


def _params(row: dict) -> dict[str, str]:
    raw = row["params"]
    return json.loads(raw) if isinstance(raw, str) else raw
