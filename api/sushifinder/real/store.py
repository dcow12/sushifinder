"""Keeps data/real in the database, in tables of its own.

The files are the source of truth. When they change, the tables are filled again
in one go. What visitors contribute lives elsewhere and is not touched.
"""

from __future__ import annotations

import json
from collections import defaultdict
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Any

from ..geo import bounding_box, haversine_miles
from ..store import Store
from ..store.base import text_hash
from .formats import FILE as FORMATS
from .formats import corrected, still_its_menu
from .models import (
    Formats,
    MenuSummary,
    Place,
    PlaceCard,
    PlaceLine,
    PlaceMenu,
    PlacePackage,
    PricePoint,
)

FILES = ("places.jsonl", "menus.jsonl", "prices.jsonl", FORMATS)

#: The address is dead, was taken over, or belongs to a restaurant somewhere else.
NO_LINK = ("gone", "elsewhere")


class RealData:
    def __init__(self, store: Store) -> None:
        self._store = store

    def load(self, folder: Path) -> bool:
        """Fill the tables from the files. Returns False when nothing changed."""
        texts = {
            name: path.read_text(encoding="utf-8") if (path := folder / name).exists() else ""
            for name in FILES
        }
        version = text_hash("\n".join(texts.values()))
        if self._store.meta("real") == version:
            return False
        places = [Place.model_validate_json(row) for row in texts["places.jsonl"].splitlines()]
        menus = [PlaceMenu.model_validate_json(row) for row in texts["menus.jsonl"].splitlines()]
        prices = [PricePoint.model_validate_json(row) for row in texts["prices.jsonl"].splitlines()]
        formats = [Formats.model_validate_json(row) for row in texts[FORMATS].splitlines()]
        self.replace(places, menus, prices, formats)
        self._store.set_meta("real", version)
        return True

    def replace(
        self,
        places: Iterable[Place],
        menus: Iterable[PlaceMenu] = (),
        prices: Iterable[PricePoint] = (),
        formats: Iterable[Formats] = (),
    ) -> None:
        with self._store.transaction() as db:
            for table in ("place_prices", "place_packages", "place_lines", "places"):
                db.run(f"DELETE FROM {table}")
            by_place = {menu.place: menu for menu in menus}
            researched = {found.place: found for found in formats}
            not_theirs = set()
            for place in places:
                menu, found = by_place.get(place.id), researched.get(place.id)
                place = corrected(place, found)
                if not still_its_menu(place, found, menu):
                    # It was read from an address that is not this restaurant's.
                    menu = None
                    not_theirs.add(place.id)
                unread = "unread" if place.website else "no-site"
                if menu and menu.status in NO_LINK:
                    # The file keeps the address. Visitors are not sent there.
                    place = place.model_copy(update={"website": None, "menu_url": None})
                db.run(
                    "INSERT INTO places (id, name, lat, lng, state, county, level, status, kind, "
                    "menu_status, menu_read_on, menu_note, data) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    [
                        place.id,
                        place.name,
                        place.lat,
                        place.lng,
                        place.state,
                        place.county,
                        place.level,
                        place.status,
                        place.kind,
                        menu.status if menu else unread,
                        menu.read_on if menu else None,
                        menu.note if menu else None,
                        place.model_dump_json(exclude_none=True),
                    ],
                )
                for line in menu.lines if menu else []:
                    db.run(
                        "INSERT INTO place_lines (id, place, cut, style, price, pieces, data) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?)",
                        [
                            line.id,
                            place.id,
                            line.cut,
                            line.style,
                            line.price,
                            line.pieces,
                            line.model_dump_json(exclude_none=True),
                        ],
                    )
                for package in menu.packages if menu else []:
                    db.run(
                        "INSERT INTO place_packages (id, place, price, data) VALUES (?, ?, ?, ?)",
                        [
                            package.id,
                            place.id,
                            package.price,
                            package.model_dump_json(exclude_none=True),
                        ],
                    )
            for point in prices:
                if point.place in not_theirs:
                    continue
                db.run(
                    "INSERT INTO place_prices (line, place, seen_on, price, pieces) "
                    "VALUES (?, ?, ?, ?, ?) ON CONFLICT (line, seen_on) DO NOTHING",
                    [point.line, point.place, point.seen_on, point.price, point.pieces],
                )

    # Reading.

    def cards(
        self,
        *,
        center: tuple[float, float] | None = None,
        miles: float | None = None,
        box: tuple[float, float, float, float] | None = None,
        counties: Iterable[str] | None = None,
        ids: Iterable[str] | None = None,
        closed: bool = False,
    ) -> list[PlaceCard]:
        """Places inside every limit given. A box is south, north, west, east."""
        where, params = ["1 = 1"], []
        if not closed:
            where.append("status <> 'closed'")
        boxes = [box] if box else []
        if center and miles is not None:
            boxes.append(bounding_box(*center, miles + 0.05))
        for south, north, west, east in boxes:
            where.append("lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?")
            params += [south, north, west, east]
        for column, values in (("county", counties), ("id", ids)):
            if values is not None:
                chosen = list(values)
                if not chosen:
                    return []
                where.append(f"{column} IN ({', '.join('?' * len(chosen))})")
                params += chosen
        counts = "SELECT place, COUNT(*) AS n FROM place_lines GROUP BY place"
        with self._store.transaction() as db:
            rows = list(
                db.execute(
                    f"SELECT p.*, c.n FROM places p LEFT JOIN ({counts}) c ON c.place = p.id "
                    f"WHERE {' AND '.join(where)} ORDER BY p.id",
                    params,
                )
            )
        found = [_card(row, center) for row in rows]
        if center and miles is not None:
            found = [c for c in found if c.distance_mi is not None and c.distance_mi <= miles]
        return found

    def place(self, place_id: str) -> Place | None:
        with self._store.transaction() as db:
            rows = list(db.execute("SELECT data FROM places WHERE id = ?", [place_id]))
        return Place.model_validate(_data(rows[0])) if rows else None

    def first_seen(self) -> dict[str, str]:
        """The day each place came onto the list."""
        with self._store.transaction() as db:
            rows = db.execute("SELECT id, data FROM places")
            return {r["id"]: _data(r)["first_seen"] for r in rows}

    def cuts_on_menus(self) -> set[str]:
        with self._store.transaction() as db:
            return {r["cut"] for r in db.execute("SELECT DISTINCT cut FROM place_lines")}

    def priced_by_piece(self) -> set[str]:
        """Places whose menu puts a price on single fish, on rice or on its own."""
        with self._store.transaction() as db:
            rows = db.execute(
                "SELECT DISTINCT place FROM place_lines "
                "WHERE price IS NOT NULL AND style IN ('nigiri', 'sashimi')"
            )
            return {r["place"] for r in rows}

    def lines(
        self, cuts: Iterable[str] | None = None, places: Iterable[str] | None = None
    ) -> dict[str, list[PlaceLine]]:
        """Menu lines by place."""
        found: dict[str, list[PlaceLine]] = defaultdict(list)
        for row in self._rows("place_lines", {"cut": cuts, "place": places}):
            found[row["place"]].append(PlaceLine.model_validate(_data(row)))
        return found

    def packages(self, places: Iterable[str] | None = None) -> dict[str, list[PlacePackage]]:
        found: dict[str, list[PlacePackage]] = defaultdict(list)
        for row in self._rows("place_packages", {"place": places}):
            found[row["place"]].append(PlacePackage.model_validate(_data(row)))
        return found

    def prices(self, places: Iterable[str]) -> list[PricePoint]:
        rows = self._rows("place_prices", {"place": places}, order="line, seen_on")
        return [
            PricePoint(
                line=r["line"],
                place=r["place"],
                seen_on=str(r["seen_on"])[:10],
                price=r["price"],
                pieces=r["pieces"],
            )
            for r in rows
        ]

    def _rows(
        self, table: str, limits: dict[str, Iterable[str] | None], order: str = "id"
    ) -> Iterator[dict[str, Any]]:
        where, params = ["1 = 1"], []
        for column, values in limits.items():
            if values is not None:
                chosen = list(values)
                if not chosen:
                    return
                where.append(f"{column} IN ({', '.join('?' * len(chosen))})")
                params += chosen
        with self._store.transaction() as db:
            yield from list(
                db.execute(
                    f"SELECT * FROM {table} WHERE {' AND '.join(where)} ORDER BY {order}", params
                )
            )


def _data(row: dict[str, Any]) -> dict[str, Any]:
    raw = row["data"]
    return json.loads(raw) if isinstance(raw, str) else raw


def _card(row: dict[str, Any], center: tuple[float, float] | None) -> PlaceCard:
    data = _data(row)
    miles = round(haversine_miles(*center, row["lat"], row["lng"]), 1) if center else None
    return PlaceCard(
        **{key: data.get(key) for key in CARD_FIELDS},
        source_count=len({s["source"] for s in data["sources"]}),
        distance_mi=miles,
        menu=MenuSummary(
            status=row["menu_status"],
            read_on=str(row["menu_read_on"])[:10] if row["menu_read_on"] else None,
            lines=row["n"] or 0,
            note=row["menu_note"],
        ),
    )


CARD_FIELDS = [
    name for name in PlaceCard.model_fields if name not in ("source_count", "distance_mi", "menu")
]
