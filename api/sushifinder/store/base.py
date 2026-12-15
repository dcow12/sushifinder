"""Storage behind one interface.

SQLite is the default and needs no setup. PostgreSQL adds pgvector and PostGIS.
Almost all SQL is shared; a subclass supplies connections, the schema, nearest
vectors and distance search.
"""

from __future__ import annotations

import hashlib
import json
from abc import ABC, abstractmethod
from collections.abc import Iterable, Iterator
from contextlib import AbstractContextManager
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, NamedTuple, Self

import numpy as np

from ..embeddings import Vector
from ..schemas import AyceTier, MenuItem, Origin, Restaurant, Style

SCHEMA_VERSION = "1"


class NewItem(NamedTuple):
    item: MenuItem
    first_seen: str


class Connection(ABC):
    """The small part of a database connection the store needs."""

    @abstractmethod
    def execute(self, sql: str, params: Iterable[Any] = ()) -> Iterator[dict[str, Any]]: ...

    @abstractmethod
    def run(self, sql: str, params: Iterable[Any] = ()) -> int:
        """Execute a statement and return the number of rows it changed."""


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _text(value: Any) -> str:
    return value.isoformat() if isinstance(value, date | datetime) else str(value)


def _json(value: Any) -> Any:
    return json.loads(value) if isinstance(value, str) else value


class Store(ABC):
    name: str

    # What each database does in its own way.

    @abstractmethod
    def transaction(self) -> AbstractContextManager[Connection]: ...

    @abstractmethod
    def migrate(self) -> None: ...

    @abstractmethod
    def nearest_cuts(self, model: str, vector: Vector, limit: int) -> list[tuple[str, float]]:
        """Cut ids with their cosine similarity, best first."""

    @abstractmethod
    def save_cut_vector(self, model: str, cut: str, text_hash: str, vector: Vector) -> None: ...

    @abstractmethod
    def restaurants_near(self, lat: float, lng: float, miles: float | None) -> list[Restaurant]:
        """Restaurants with their distance filled in, nearest first."""

    def close(self) -> None:  # noqa: B027 - optional for a subclass
        """Release connections."""

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    # Catalog.

    def meta(self, key: str) -> str | None:
        with self.transaction() as db:
            rows = list(db.execute("SELECT value FROM meta WHERE key = ?", [key]))
        return rows[0]["value"] if rows else None

    def set_meta(self, key: str, value: str) -> None:
        with self.transaction() as db:
            db.run(
                "INSERT INTO meta (key, value) VALUES (?, ?) "
                "ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                [key, value],
            )

    def origin(self) -> Origin:
        return Origin.model_validate_json(self.meta("origin") or "{}")

    def as_of(self) -> str:
        return self.meta("as_of") or ""

    def items(
        self,
        *,
        cuts: list[str] | None = None,
        restaurant_ids: list[str] | None = None,
        style: Style | None = None,
        max_piece_price: float | None = None,
    ) -> list[MenuItem]:
        where, params = ["1 = 1"], []
        for column, values in (("cut", cuts), ("restaurant_id", restaurant_ids)):
            if values is not None:
                if not values:
                    return []
                where.append(f"{column} IN ({', '.join('?' * len(values))})")
                params.extend(values)
        if style:
            where.append("style = ?")
            params.append(style)
        if max_piece_price is not None:
            where.append("price / pieces <= ?")
            params.append(max_piece_price)
        with self.transaction() as db:
            rows = db.execute(
                f"SELECT * FROM menu_items WHERE {' AND '.join(where)} ORDER BY id", params
            )
            return [self._item(row) for row in rows]

    def tiers(self, restaurant_ids: list[str] | None = None) -> list[AyceTier]:
        with self.transaction() as db:
            tiers = [
                AyceTier(
                    id=r["id"],
                    restaurant_id=r["restaurant_id"],
                    name=r["name"],
                    price=r["price"],
                    time_limit_minutes=r["time_limit_minutes"],
                    includes=_json(r["includes"]),
                    excludes=_json(r["excludes"]),
                    styles=_json(r["styles"]),
                    menu_text=r["menu_text"],
                    last_verified=_text(r["last_verified"]),
                )
                for r in db.execute("SELECT * FROM ayce_tiers ORDER BY id")
            ]
        if restaurant_ids is None:
            return tiers
        wanted = set(restaurant_ids)
        return [t for t in tiers if t.restaurant_id in wanted]

    @staticmethod
    def _item(row: dict[str, Any]) -> MenuItem:
        return MenuItem(
            id=row["id"],
            restaurant_id=row["restaurant_id"],
            cut=row["cut"],
            name=row["name"],
            style=row["style"],
            price=row["price"],
            pieces=row["pieces"],
            menu_text=row["menu_text"],
            last_verified=_text(row["last_verified"]),
            seasonal=bool(row["seasonal"]),
        )

    def add_restaurant(self, r: Restaurant) -> None:
        with self.transaction() as db:
            db.run(
                "INSERT INTO restaurants (id, name, kind, lat, lng) VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT (id) DO NOTHING",
                [r.id, r.name, r.kind, r.lat, r.lng],
            )

    def add_items(self, items: Iterable[NewItem]) -> int:
        added = 0
        with self.transaction() as db:
            for item, first_seen in items:
                added += db.run(
                    "INSERT INTO menu_items (id, restaurant_id, cut, name, style, price, pieces, "
                    "menu_text, last_verified, first_seen, seasonal) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
                    [
                        item.id,
                        item.restaurant_id,
                        item.cut,
                        item.name,
                        item.style,
                        item.price,
                        item.pieces,
                        item.menu_text,
                        item.last_verified,
                        first_seen,
                        item.seasonal,
                    ],
                )
        return added

    def add_tier(self, t: AyceTier) -> None:
        with self.transaction() as db:
            db.run(
                "INSERT INTO ayce_tiers (id, restaurant_id, name, price, time_limit_minutes, "
                "includes, excludes, styles, menu_text, last_verified) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
                [
                    t.id,
                    t.restaurant_id,
                    t.name,
                    t.price,
                    t.time_limit_minutes,
                    json.dumps([i.model_dump(exclude_none=True) for i in t.includes]),
                    json.dumps(t.excludes),
                    json.dumps(t.styles),
                    t.menu_text,
                    t.last_verified,
                ],
            )

    # Embeddings.

    def cut_hashes(self, model: str) -> dict[str, str]:
        with self.transaction() as db:
            rows = db.execute("SELECT cut, text_hash FROM cut_embeddings WHERE model = ?", [model])
            return {r["cut"]: r["text_hash"] for r in rows}

    # Sample data.

    def seed(self, data_dir: Path) -> bool:
        """Load the bundled sample menus into an empty database."""
        if self.meta("seeded"):
            return False
        raw = json.loads((data_dir / "sample-menus.json").read_text(encoding="utf-8"))
        for r in raw["restaurants"]:
            self.add_restaurant(Restaurant.model_validate(r))
        self.add_items(
            NewItem(MenuItem.model_validate(i), f"{i['lastVerified']}T00:00:00+00:00")
            for i in raw["items"]
        )
        for t in raw["ayceTiers"]:
            self.add_tier(AyceTier.model_validate(t))
        self.set_meta("origin", json.dumps(raw["origin"]))
        self.set_meta("as_of", raw["asOf"])
        self.set_meta("seeded", SCHEMA_VERSION)
        return True


def text_hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def as_float32(vector: Vector) -> Vector:
    return np.asarray(vector, dtype=np.float32)


def open_store(url: str) -> Store:
    if url.startswith(("postgresql://", "postgres://")):
        from .postgres import PostgresStore

        return PostgresStore(url)
    from .sqlite import SqliteStore

    return SqliteStore(Path(url.removeprefix("sqlite:///")))
