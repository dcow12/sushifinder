"""SQLite: R*Tree for distance, an in-memory scan for vectors."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import numpy as np

from ..embeddings import Vector
from ..geo import bounding_box, haversine_miles
from ..schemas import Restaurant
from .base import VISIBLE, Connection, Store, as_float32

#: Columns that came after the first release. Each is text and may be empty.
ADDED = [("alerts", "removed_at")]
SCHEMA = Path(__file__).with_name("sqlite.sql")


class _Sqlite(Connection):
    def __init__(self, raw: sqlite3.Connection) -> None:
        self._raw = raw

    def execute(self, sql: str, params: Iterable[Any] = ()) -> Iterator[dict[str, Any]]:
        for row in self._raw.execute(sql, tuple(params)):
            yield dict(row)

    def run(self, sql: str, params: Iterable[Any] = ()) -> int:
        return self._raw.execute(sql, tuple(params)).rowcount


class SqliteStore(Store):
    name = "sqlite"

    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._path = path

    @contextmanager
    def transaction(self) -> Iterator[Connection]:
        raw = sqlite3.connect(self._path, timeout=10)
        raw.row_factory = sqlite3.Row
        raw.execute("PRAGMA foreign_keys = ON")
        try:
            with raw:
                yield _Sqlite(raw)
        finally:
            raw.close()

    def migrate(self) -> None:
        raw = sqlite3.connect(self._path)
        try:
            raw.execute("PRAGMA journal_mode = WAL")
            raw.executescript(SCHEMA.read_text(encoding="utf-8"))
            # Databases from before a column existed. SQLite has no "add if missing".
            for table, column in ADDED:
                known = {row[1] for row in raw.execute(f"PRAGMA table_info({table})")}
                if column not in known:
                    raw.execute(f"ALTER TABLE {table} ADD COLUMN {column} TEXT")
            raw.commit()
        finally:
            raw.close()

    def add_restaurant(self, r: Restaurant, owner: str | None = None) -> None:
        super().add_restaurant(r, owner)
        with self.transaction() as db:
            db.run(
                "INSERT OR REPLACE INTO restaurant_boxes (id, south, north, west, east) "
                "SELECT rowid, lat, lat, lng, lng FROM restaurants WHERE id = ?",
                [r.id],
            )

    def remove_restaurant(self, restaurant_id: str) -> None:
        with self.transaction() as db:
            db.run(
                "DELETE FROM restaurant_boxes WHERE id IN "
                "(SELECT rowid FROM restaurants WHERE id = ?)",
                [restaurant_id],
            )
        super().remove_restaurant(restaurant_id)

    def restaurants_near(
        self, lat: float, lng: float, miles: float | None, visitor: str | None = None
    ) -> list[Restaurant]:
        sql, params = "SELECT * FROM restaurants r WHERE ", []
        if miles is not None:
            south, north, west, east = bounding_box(lat, lng, miles + 0.05)
            sql = (
                "SELECT r.* FROM restaurant_boxes b JOIN restaurants r ON r.rowid = b.id "
                "WHERE b.north >= ? AND b.south <= ? AND b.east >= ? AND b.west <= ? AND "
            )
            params = [south, north, west, east]
        with self.transaction() as db:
            rows = list(db.execute(sql + VISIBLE, [*params, visitor]))
        found = [
            self._restaurant(r, round(haversine_miles(lat, lng, r["lat"], r["lng"]), 1))
            for r in rows
        ]
        if miles is not None:
            found = [r for r in found if r.distance_mi <= miles]
        return sorted(found, key=lambda r: (r.distance_mi, r.id))

    def save_cut_vector(self, model: str, cut: str, text_hash: str, vector: Vector) -> None:
        with self.transaction() as db:
            db.run(
                "INSERT OR REPLACE INTO cut_embeddings (cut, model, text_hash, vector) "
                "VALUES (?, ?, ?, ?)",
                [cut, model, text_hash, as_float32(vector).tobytes()],
            )

    def nearest_cuts(self, model: str, vector: Vector, limit: int) -> list[tuple[str, float]]:
        with self.transaction() as db:
            rows = list(
                db.execute("SELECT cut, vector FROM cut_embeddings WHERE model = ?", [model])
            )
        if not rows:
            return []
        matrix = np.stack([np.frombuffer(r["vector"], dtype=np.float32) for r in rows])
        scores = matrix @ as_float32(vector)
        order = np.argsort(-scores)[:limit]
        return [(rows[i]["cut"], float(scores[i])) for i in order]
