"""Storage behind one interface.

SQLite is the default and needs no setup. PostgreSQL adds pgvector and PostGIS.
Almost all SQL is shared; a subclass supplies connections, the schema, nearest
vectors and distance search.
"""

from __future__ import annotations

import hashlib
import json
import logging
import uuid
from abc import ABC, abstractmethod
from collections.abc import Iterable, Iterator
from contextlib import AbstractContextManager
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any, Literal, NamedTuple, Self

import numpy as np

from ..embeddings import Vector
from ..schemas import AyceTier, MenuItem, Origin, Restaurant, Style

log = logging.getLogger(__name__)

#: Samples are for everyone. An imported menu is only for the visitor who brought it.
VISIBLE = "(r.owner IS NULL OR r.owner = ?)"


class NewItem(NamedTuple):
    item: MenuItem
    first_seen: str


class Sighting(NamedTuple):
    """What one look at one menu found out about one cut."""

    restaurant_id: str
    cut: str
    seen_on: str
    on_menu: bool
    per_piece: float | None = None
    menu_text: str | None = None
    #: The line it was read from, while that line is still stored.
    item_id: str | None = None


class StoredAlert(NamedTuple):
    id: str
    visitor: str
    query: str
    params: dict[str, str]
    seasonal_only: bool
    created_at: str


class StoredMatch(NamedTuple):
    id: str
    alert_id: str
    item_id: str
    created_at: str
    read_at: str | None


class StoredImport(NamedTuple):
    id: str
    visitor: str
    kind: str
    label: str
    url: str | None
    draft: dict[str, Any] | None
    restaurant_id: str | None
    created_at: str


JobStatus = Literal["queued", "running", "done", "failed"]


class StoredJob(NamedTuple):
    id: str
    name: str
    status: JobStatus
    result: Any
    error: str | None


class Connection(ABC):
    """The small part of a database connection the store needs."""

    @abstractmethod
    def execute(self, sql: str, params: Iterable[Any] = ()) -> Iterator[dict[str, Any]]: ...

    @abstractmethod
    def run(self, sql: str, params: Iterable[Any] = ()) -> int:
        """Execute a statement and return the number of rows it changed."""


def new_id() -> str:
    return uuid.uuid4().hex


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds")


#: How long a removed alert can be brought back.
UNDO_FOR = timedelta(days=1)


def iso_before(age: timedelta) -> str:
    return (datetime.now(UTC) - age).isoformat(timespec="milliseconds")


def text_of(value: Any) -> str:
    """A date or time as this service writes it, whichever database it comes from."""
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat(timespec="milliseconds")
    return value.isoformat() if isinstance(value, date) else str(value)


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
    def restaurants_near(
        self, lat: float, lng: float, miles: float | None, visitor: str | None = None
    ) -> list[Restaurant]:
        """Restaurants this visitor may see, with their distance filled in, nearest first."""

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

    def cuts_on_menus(self) -> set[str]:
        """Every cut that some menu line or package lists."""
        with self.transaction() as db:
            cuts = {r["cut"] for r in db.execute("SELECT DISTINCT cut FROM menu_items")}
            for row in db.execute("SELECT includes FROM ayce_tiers"):
                cuts |= {i["cut"] for i in _json(row["includes"])}
        return cuts

    def tiers(self, restaurant_ids: list[str] | None = None) -> list[AyceTier]:
        with self.transaction() as db:
            tiers = [
                AyceTier(
                    id=r["id"],
                    restaurant_id=r["restaurant_id"],
                    name=r["name"],
                    price=r["price"],
                    time_limit_minutes=r["time_limit_minutes"] or None,
                    includes=_json(r["includes"]),
                    excludes=_json(r["excludes"]),
                    rules=_json(r["rules"]),
                    styles=_json(r["styles"]),
                    menu_text=r["menu_text"],
                    last_verified=text_of(r["last_verified"]),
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
            last_verified=text_of(row["last_verified"]),
            seasonal=bool(row["seasonal"]),
            preparation=row["preparation"],
            ingredients=_json(row["ingredients"]),
        )

    @staticmethod
    def _restaurant(row: dict[str, Any], miles: float) -> Restaurant:
        return Restaurant(
            id=row["id"],
            name=row["name"],
            kind=row["kind"],
            lat=row["lat"],
            lng=row["lng"],
            distance_mi=miles,
            source=_json(row["source"]),
        )

    def add_restaurant(self, r: Restaurant, owner: str | None = None) -> None:
        source = r.source.model_dump_json() if r.source else None
        with self.transaction() as db:
            db.run(
                "INSERT INTO restaurants (id, name, kind, lat, lng, owner, source) "
                "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
                [r.id, r.name, r.kind, r.lat, r.lng, owner, source],
            )

    def remove_restaurant(self, restaurant_id: str) -> None:
        """Remove a restaurant with its menu lines and packages."""
        with self.transaction() as db:
            db.run("DELETE FROM ayce_tiers WHERE restaurant_id = ?", [restaurant_id])
            db.run("DELETE FROM restaurants WHERE id = ?", [restaurant_id])

    def add_items(self, items: Iterable[NewItem]) -> int:
        added = 0
        with self.transaction() as db:
            for item, first_seen in items:
                added += db.run(
                    "INSERT INTO menu_items (id, restaurant_id, cut, name, style, price, pieces, "
                    "menu_text, last_verified, first_seen, seasonal, preparation, ingredients) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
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
                        item.preparation,
                        json.dumps(item.ingredients),
                    ],
                )
                self._add_sighting(
                    db,
                    Sighting(
                        item.restaurant_id,
                        item.cut,
                        item.last_verified,
                        True,
                        item.price / item.pieces,
                        item.menu_text,
                        item.id,
                    ),
                )
        return added

    @staticmethod
    def _add_sighting(db: Connection, s: Sighting) -> None:
        db.run(
            "INSERT INTO sightings (id, restaurant_id, cut, seen_on, on_menu, per_piece, "
            "menu_text, item_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT (restaurant_id, cut, seen_on) DO NOTHING",
            [new_id(), *s],
        )

    def add_sightings(self, sightings: Iterable[Sighting]) -> None:
        with self.transaction() as db:
            for sighting in sightings:
                self._add_sighting(db, sighting)

    def sightings(self, cuts: list[str], restaurant_ids: list[str]) -> list[Sighting]:
        """Checks for these cuts, by cut, then restaurant, then date."""
        if not cuts or not restaurant_ids:
            return []
        marks = [", ".join("?" * len(ids)) for ids in (cuts, restaurant_ids)]
        with self.transaction() as db:
            rows = db.execute(
                f"SELECT * FROM sightings WHERE cut IN ({marks[0]}) "
                f"AND restaurant_id IN ({marks[1]}) ORDER BY cut, restaurant_id, seen_on",
                [*cuts, *restaurant_ids],
            )
            return [
                Sighting(
                    r["restaurant_id"],
                    r["cut"],
                    text_of(r["seen_on"]),
                    bool(r["on_menu"]),
                    r["per_piece"],
                    r["menu_text"],
                    r["item_id"],
                )
                for r in rows
            ]

    def add_tier(self, t: AyceTier) -> None:
        with self.transaction() as db:
            db.run(
                "INSERT INTO ayce_tiers (id, restaurant_id, name, price, time_limit_minutes, "
                "includes, excludes, rules, styles, menu_text, last_verified) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
                [
                    t.id,
                    t.restaurant_id,
                    t.name,
                    t.price,
                    t.time_limit_minutes or 0,
                    json.dumps([i.model_dump(exclude_none=True) for i in t.includes]),
                    json.dumps(t.excludes),
                    json.dumps(t.rules.model_dump(exclude_none=True, by_alias=True)),
                    json.dumps(t.styles),
                    t.menu_text,
                    t.last_verified,
                ],
            )

    def first_seen(self, item_ids: list[str]) -> dict[str, str]:
        if not item_ids:
            return {}
        marks = ", ".join("?" * len(item_ids))
        with self.transaction() as db:
            rows = db.execute(
                f"SELECT id, first_seen FROM menu_items WHERE id IN ({marks})", item_ids
            )
            return {r["id"]: text_of(r["first_seen"]) for r in rows}

    def remove_items(self, item_ids: list[str]) -> None:
        with self.transaction() as db:
            for item_id in item_ids:
                db.run("DELETE FROM menu_items WHERE id = ?", [item_id])

    # Alerts. A visitor is a random id kept by the browser, not an account.

    def add_alert(
        self, visitor: str, query: str, params: dict[str, str], seasonal_only: bool
    ) -> StoredAlert:
        alert = StoredAlert(new_id(), visitor, query, params, seasonal_only, now_iso())
        with self.transaction() as db:
            db.run(
                "INSERT INTO alerts (id, visitor, query, params, seasonal_only, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                [alert.id, visitor, query, json.dumps(params), seasonal_only, alert.created_at],
            )
        return alert

    def alerts(self, visitor: str | None = None) -> list[StoredAlert]:
        where, params = ("AND visitor = ?", [visitor]) if visitor else ("", [])
        with self.transaction() as db:
            rows = db.execute(
                f"SELECT * FROM alerts WHERE removed_at IS NULL {where} "
                "ORDER BY created_at DESC, id",
                params,
            )
            return [
                StoredAlert(
                    r["id"],
                    r["visitor"],
                    r["query"],
                    _json(r["params"]),
                    bool(r["seasonal_only"]),
                    text_of(r["created_at"]),
                )
                for r in rows
            ]

    def delete_alert(self, visitor: str, alert_id: str) -> bool:
        """Hide an alert. It and its matches are gone for good a day later."""
        with self.transaction() as db:
            db.run("DELETE FROM alerts WHERE removed_at < ?", [iso_before(UNDO_FOR)])
            return bool(
                db.run(
                    "UPDATE alerts SET removed_at = ? "
                    "WHERE id = ? AND visitor = ? AND removed_at IS NULL",
                    [now_iso(), alert_id, visitor],
                )
            )

    def restore_alert(self, visitor: str, alert_id: str) -> bool:
        with self.transaction() as db:
            return bool(
                db.run(
                    "UPDATE alerts SET removed_at = NULL "
                    "WHERE id = ? AND visitor = ? AND removed_at IS NOT NULL",
                    [alert_id, visitor],
                )
            )

    def add_matches(self, alert_id: str, item_ids: Iterable[str]) -> int:
        added = 0
        with self.transaction() as db:
            for item_id in item_ids:
                added += db.run(
                    "INSERT INTO alert_matches (id, alert_id, item_id, created_at) "
                    "VALUES (?, ?, ?, ?) ON CONFLICT (alert_id, item_id) DO NOTHING",
                    [new_id(), alert_id, item_id, now_iso()],
                )
        return added

    def inbox(self, visitor: str) -> list[StoredMatch]:
        with self.transaction() as db:
            rows = db.execute(
                "SELECT m.* FROM alert_matches m JOIN alerts a ON a.id = m.alert_id "
                "WHERE a.visitor = ? AND a.removed_at IS NULL ORDER BY m.created_at DESC, m.id",
                [visitor],
            )
            return [
                StoredMatch(
                    r["id"],
                    r["alert_id"],
                    r["item_id"],
                    text_of(r["created_at"]),
                    text_of(r["read_at"]) if r["read_at"] else None,
                )
                for r in rows
            ]

    def mark_read(self, visitor: str, item_ids: list[str] | None = None) -> int:
        sql = (
            "UPDATE alert_matches SET read_at = ? WHERE read_at IS NULL "
            "AND alert_id IN (SELECT id FROM alerts WHERE visitor = ?)"
        )
        params: list[Any] = [now_iso(), visitor]
        if item_ids is not None:
            if not item_ids:
                return 0
            sql += f" AND item_id IN ({', '.join('?' * len(item_ids))})"
            params += item_ids
        with self.transaction() as db:
            return db.run(sql, params)

    # Imported menus.

    def add_import(
        self, visitor: str, kind: str, label: str, url: str | None, content: bytes | None
    ) -> str:
        import_id = new_id()
        with self.transaction() as db:
            db.run(
                "INSERT INTO imports (id, visitor, kind, label, url, content, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                [import_id, visitor, kind, label, url, content, now_iso()],
            )
        return import_id

    def imports(self, visitor: str) -> list[StoredImport]:
        return self._imports("visitor = ? ORDER BY created_at DESC, id", [visitor])

    def find_import(self, import_id: str, visitor: str | None = None) -> StoredImport | None:
        """One import. With a visitor, only if it is theirs."""
        found = self._imports("id = ?", [import_id])
        return found[0] if found and visitor in (None, found[0].visitor) else None

    def _imports(self, where: str, params: list[Any]) -> list[StoredImport]:
        columns = "id, visitor, kind, label, url, draft, restaurant_id, created_at"
        with self.transaction() as db:
            return [
                StoredImport(
                    r["id"],
                    r["visitor"],
                    r["kind"],
                    r["label"],
                    r["url"],
                    _json(r["draft"]),
                    r["restaurant_id"],
                    text_of(r["created_at"]),
                )
                for r in db.execute(f"SELECT {columns} FROM imports WHERE {where}", params)
            ]

    def import_content(self, import_id: str) -> bytes | None:
        with self.transaction() as db:
            rows = list(db.execute("SELECT content FROM imports WHERE id = ?", [import_id]))
        return bytes(rows[0]["content"]) if rows and rows[0]["content"] is not None else None

    def save_content(self, import_id: str, content: bytes) -> None:
        with self.transaction() as db:
            db.run("UPDATE imports SET content = ? WHERE id = ?", [content, import_id])

    def save_draft(self, import_id: str, draft_json: str) -> None:
        with self.transaction() as db:
            db.run("UPDATE imports SET draft = ? WHERE id = ?", [draft_json, import_id])

    def link_import(self, import_id: str, restaurant_id: str) -> None:
        with self.transaction() as db:
            db.run("UPDATE imports SET restaurant_id = ? WHERE id = ?", [restaurant_id, import_id])

    def delete_import(self, import_id: str) -> None:
        with self.transaction() as db:
            db.run("DELETE FROM imports WHERE id = ?", [import_id])

    # Background jobs.

    def create_job(self, name: str) -> str:
        job_id = new_id()
        with self.transaction() as db:
            db.run(
                "INSERT INTO jobs (id, name, status, created_at) VALUES (?, ?, 'queued', ?)",
                [job_id, name, now_iso()],
            )
        return job_id

    def set_job(
        self, job_id: str, status: JobStatus, result: Any = None, error: str | None = None
    ) -> None:
        finished = now_iso() if status in ("done", "failed") else None
        with self.transaction() as db:
            db.run(
                "UPDATE jobs SET status = ?, result = ?, error = ?, finished_at = ? WHERE id = ?",
                [
                    status,
                    None if result is None else json.dumps(result),
                    error,
                    finished,
                    job_id,
                ],
            )

    def job(self, job_id: str) -> StoredJob | None:
        with self.transaction() as db:
            rows = list(db.execute("SELECT * FROM jobs WHERE id = ?", [job_id]))
        if not rows:
            return None
        r = rows[0]
        result = None if r["result"] is None else _json(r["result"])
        return StoredJob(r["id"], r["name"], r["status"], result, r["error"])

    # Embeddings.

    def cut_hashes(self, model: str) -> dict[str, str]:
        with self.transaction() as db:
            rows = db.execute("SELECT cut, text_hash FROM cut_embeddings WHERE model = ?", [model])
            return {r["cut"]: r["text_hash"] for r in rows}

    # Sample data.

    def seed(self, data_dir: Path) -> bool:
        """Load the bundled sample menus into an empty database."""
        menus = (data_dir / "sample-menus.json").readtext_of(encoding="utf-8")
        history = (data_dir / "sample-sightings.json").readtext_of(encoding="utf-8")
        version = text_hash(menus + history)
        if seeded := self.meta("seeded"):
            if seeded != version:
                log.warning(
                    "The sample menus changed since this database was made. To load them, "
                    "stop the service and delete the database."
                )
            return False
        raw = json.loads(menus)
        for r in raw["restaurants"]:
            self.add_restaurant(Restaurant.model_validate(r))
        self.add_items(
            NewItem(MenuItem.model_validate(i), f"{i['lastVerified']}T00:00:00+00:00")
            for i in raw["items"]
        )
        for t in raw["ayceTiers"]:
            self.add_tier(AyceTier.model_validate(t))
        self.add_sightings(
            Sighting(
                s["restaurantId"], s["cut"], s["seenOn"], s["onMenu"], s["perPiece"], s["menuText"]
            )
            for s in json.loads(history)["sightings"]
        )
        self.set_meta("origin", json.dumps(raw["origin"]))
        self.set_meta("as_of", raw["asOf"])
        self.set_meta("seeded", version)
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
