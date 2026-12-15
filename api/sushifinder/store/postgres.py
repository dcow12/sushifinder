"""PostgreSQL: PostGIS for distance, pgvector for nearest vectors."""

from __future__ import annotations

from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from ..embeddings import Vector
from ..geo import METERS_PER_MILE
from ..schemas import Restaurant
from .base import Connection, Store, as_float32

SCHEMA = Path(__file__).with_name("postgres.sql")


class _Postgres(Connection):
    def __init__(self, raw: psycopg.Connection[dict[str, Any]]) -> None:
        self._raw = raw

    def execute(self, sql: str, params: Iterable[Any] = ()) -> Iterator[dict[str, Any]]:
        yield from self._raw.execute(sql.replace("?", "%s"), list(params))

    def run(self, sql: str, params: Iterable[Any] = ()) -> int:
        return self._raw.execute(sql.replace("?", "%s"), list(params)).rowcount


def _literal(vector: Vector) -> str:
    return "[" + ",".join(f"{x:.8g}" for x in as_float32(vector)) + "]"


class PostgresStore(Store):
    name = "postgres"

    def __init__(self, url: str) -> None:
        self._pool = ConnectionPool(
            url, min_size=1, max_size=8, kwargs={"row_factory": dict_row}, open=True
        )

    def close(self) -> None:
        self._pool.close()

    @contextmanager
    def transaction(self) -> Iterator[Connection]:
        with self._pool.connection() as raw:
            yield _Postgres(raw)

    def migrate(self) -> None:
        with self._pool.connection() as raw:
            raw.execute(SCHEMA.read_text(encoding="utf-8"))

    def restaurants_near(self, lat: float, lng: float, miles: float | None) -> list[Restaurant]:
        sql = (
            "SELECT id, name, kind, lat, lng, "
            "ST_Distance(spot, ST_MakePoint(?, ?)::geography, false) / ? AS miles FROM restaurants"
        )
        params: list[Any] = [lng, lat, METERS_PER_MILE]
        if miles is not None:
            # Half of the last shown digit, so "within 5.2 mi" keeps a place listed at 5.2.
            sql += " WHERE ST_DWithin(spot, ST_MakePoint(?, ?)::geography, ?, false)"
            params += [lng, lat, (miles + 0.05) * METERS_PER_MILE]
        with self.transaction() as db:
            rows = list(db.execute(sql, params))
        found = [
            Restaurant(
                id=r["id"],
                name=r["name"],
                kind=r["kind"],
                lat=r["lat"],
                lng=r["lng"],
                distance_mi=round(r["miles"], 1),
            )
            for r in rows
        ]
        if miles is not None:
            found = [r for r in found if r.distance_mi <= miles]
        return sorted(found, key=lambda r: (r.distance_mi, r.id))

    def save_cut_vector(self, model: str, cut: str, text_hash: str, vector: Vector) -> None:
        with self.transaction() as db:
            db.run(
                "INSERT INTO cut_embeddings (cut, model, text_hash, vector) "
                "VALUES (?, ?, ?, ?::vector) ON CONFLICT (cut, model) DO UPDATE "
                "SET text_hash = excluded.text_hash, vector = excluded.vector",
                [cut, model, text_hash, _literal(vector)],
            )

    def nearest_cuts(self, model: str, vector: Vector, limit: int) -> list[tuple[str, float]]:
        query = _literal(vector)
        with self.transaction() as db:
            rows = db.execute(
                # <#> is the negative inner product, which is cosine for unit vectors.
                "SELECT cut, -(vector <#> ?::vector) AS score FROM cut_embeddings "
                "WHERE model = ? ORDER BY vector <#> ?::vector LIMIT ?",
                [query, model, query, limit],
            )
            return [(r["cut"], float(r["score"])) for r in rows]
