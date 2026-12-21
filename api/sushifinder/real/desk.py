"""The review desk: what visitors send in, and what the import was not sure about.

Nothing a visitor sends is shown before a person has approved it. Decisions live
in the database, apart from the files, so a new import does not undo them.
"""

from __future__ import annotations

import json
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any, Literal

from pydantic import Field

from ..schemas import Model
from ..store import Store
from ..store.base import iso_before, new_id, now_iso, text_of

Kind = Literal["outdated", "closed", "price", "correction", "missing"]
Decision = Literal["approved", "rejected"]
#: A held menu line is published by saying what it is.
LineDecision = Literal["approved", "rejected", "nigiri", "sashimi", "roll"]
STYLES = ("nigiri", "sashimi", "roll")

#: For one browser in a day, and for everyone together while waiting.
MOST_A_DAY = 10
MOST_WAITING = 500


class Submission(Model):
    id: str
    kind: Kind
    #: Null for a restaurant that is not on the list yet.
    place: str | None = None
    #: What the visitor wrote. Text only, never shown as anything else.
    details: dict[str, str]
    status: Literal["pending", "approved", "rejected"]
    created_at: str
    decided_at: str | None = None


class Report(Model):
    """An approved submission as visitors see it: nothing about who sent it."""

    kind: Kind
    details: dict[str, str]
    sent_on: str


class QueueItem(Model):
    id: str
    source: Literal["import", "menu"]
    kind: str
    title: str
    why: str
    place: str | None = None
    url: str | None = None
    #: What the reader took a menu line for. Null when there is nothing to publish.
    cut: str | None = None
    price: float | None = None
    pieces: int | None = None
    decision: LineDecision | None = None


class Usage(Model):
    service: str
    calls: int = 0
    failed: int = 0
    #: What it cost by the provider's price list, zero for free services.
    cost_usd: float = 0
    since: str | None = Field(default=None, description="First day with a count")


class TooMany(Exception):
    pass


class Desk:
    def __init__(self, store: Store, folder: Path) -> None:
        self._store, self._folder = store, folder

    # What visitors send.

    def submit(self, visitor: str, kind: Kind, place: str | None, details: dict[str, str]) -> str:
        with self._store.transaction() as db:
            today = _count(
                db,
                "SELECT COUNT(*) AS n FROM submissions WHERE visitor = ? AND created_at > ?",
                [visitor, iso_before(timedelta(days=1))],
            )
            waiting = _count(
                db, "SELECT COUNT(*) AS n FROM submissions WHERE status = 'pending'", []
            )
            if today >= MOST_A_DAY or waiting >= MOST_WAITING:
                raise TooMany
            found = new_id()
            db.run(
                "INSERT INTO submissions (id, visitor, kind, place, details, status, created_at) "
                "VALUES (?, ?, ?, ?, ?, 'pending', ?)",
                [found, visitor, kind, place, json.dumps(details), now_iso()],
            )
        return found

    def withdraw(self, visitor: str, submission: str) -> bool:
        with self._store.transaction() as db:
            return bool(
                db.run(
                    "DELETE FROM submissions WHERE id = ? AND visitor = ? AND status = 'pending'",
                    [submission, visitor],
                )
            )

    def submissions(self, status: str | None = None, place: str | None = None) -> list[Submission]:
        where, params = ["1 = 1"], []
        for column, value in (("status", status), ("place", place)):
            if value:
                where.append(f"{column} = ?")
                params.append(value)
        with self._store.transaction() as db:
            rows = list(
                db.execute(
                    f"SELECT * FROM submissions WHERE {' AND '.join(where)} "
                    "ORDER BY created_at DESC, id LIMIT 500",
                    params,
                )
            )
        return [
            Submission(
                id=r["id"],
                kind=r["kind"],
                place=r["place"],
                details=_json(r["details"]),
                status=r["status"],
                created_at=text_of(r["created_at"]),
                decided_at=text_of(r["decided_at"]) if r["decided_at"] else None,
            )
            for r in rows
        ]

    def reports(self, place: str) -> list[Report]:
        return [
            Report(kind=s.kind, details=s.details, sent_on=s.created_at[:10])
            for s in self.submissions("approved", place)
        ]

    def decide(self, submission: str, status: str) -> bool:
        """Approve, reject, or put back in the queue."""
        with self._store.transaction() as db:
            return bool(
                db.run(
                    "UPDATE submissions SET status = ?, decided_at = ? WHERE id = ?",
                    [status, None if status == "pending" else now_iso(), submission],
                )
            )

    # What the import was not sure about.

    def queue(self) -> list[QueueItem]:
        with self._store.transaction() as db:
            decided = {
                r["item"]: r["decision"]
                for r in db.execute("SELECT item, decision FROM review_decisions")
            }
        items = [
            QueueItem(
                id=r["id"],
                source="import",
                kind=r["kind"],
                title=" / ".join(r["names"]),
                why=r["reason"],
                place=next(iter(r["places"]), None),
            )
            for r in self._read("review.json", [])
        ]
        for d in self._read("menu-review.json", []):
            items.append(
                QueueItem(
                    id=doubt_id(d),
                    source="menu",
                    kind="line",
                    title=d["text"],
                    why=d["why"],
                    place=d["place"],
                    url=d.get("url"),
                    cut=d.get("cut"),
                    price=d.get("price"),
                    pieces=d.get("pieces"),
                )
            )
        unique = {item.id: item for item in items}
        for item in unique.values():
            item.decision = decided.get(item.id)
        return list(unique.values())

    def settle(self, item: str, decision: LineDecision | None) -> None:
        with self._store.transaction() as db:
            db.run("DELETE FROM review_decisions WHERE item = ?", [item])
            if decision:
                db.run(
                    "INSERT INTO review_decisions (item, decision, decided_at) VALUES (?, ?, ?)",
                    [item, decision, now_iso()],
                )

    # Calls to outside services.

    def count_call(self, service: str, *, failed: bool = False, cost_usd: float = 0) -> None:
        with self._store.transaction() as db:
            db.run(
                "INSERT INTO api_usage (day, service, calls, failed, cost_usd) "
                "VALUES (?, ?, 1, ?, ?) ON CONFLICT (day, service) DO UPDATE SET "
                "calls = api_usage.calls + 1, failed = api_usage.failed + excluded.failed, "
                "cost_usd = api_usage.cost_usd + excluded.cost_usd",
                [_today().isoformat(), service, int(failed), cost_usd],
            )

    def usage(self) -> list[Usage]:
        with self._store.transaction() as db:
            rows = list(
                db.execute(
                    "SELECT service, SUM(calls) AS calls, SUM(failed) AS failed, "
                    "SUM(cost_usd) AS cost, MIN(day) AS since FROM api_usage "
                    "GROUP BY service ORDER BY service"
                )
            )
        return [
            Usage(
                service=r["service"],
                calls=int(r["calls"]),
                failed=int(r["failed"]),
                cost_usd=round(float(r["cost"]), 4),
                since=str(r["since"])[:10],
            )
            for r in rows
        ]

    # Counts for the dashboard.

    def health(self) -> dict[str, Any]:
        """How fresh and how complete the places in the database are."""
        with self._store.transaction() as db:
            places = list(db.execute("SELECT menu_status, menu_read_on, status, data FROM places"))
            items = _count(db, "SELECT COUNT(*) AS n FROM place_lines", [])
            priced = _count(db, "SELECT COUNT(*) AS n FROM place_lines WHERE price IS NOT NULL", [])
            packages = _count(db, "SELECT COUNT(*) AS n FROM place_packages", [])
            readings = _count(db, "SELECT COUNT(*) AS n FROM place_prices", [])
            failed = list(
                db.execute(
                    "SELECT id, name, error, finished_at FROM jobs WHERE status = 'failed' "
                    "ORDER BY created_at DESC LIMIT 20"
                )
            )
        standing = [row for row in places if row["status"] != "closed"]
        missing: Counter[str] = Counter()
        for row in standing:
            data = _json(row["data"])
            missing.update(f for f in ("street", "phone", "website", "hours") if not data.get(f))
        ages: Counter[str] = Counter()
        for row in standing:
            if row["menu_status"] == "read" and row["menu_read_on"]:
                days = (_today() - date.fromisoformat(str(row["menu_read_on"])[:10])).days
                ages[next((n for n, most in AGES if days <= most), "Over 90 days")] += 1
        return {
            "places": len(standing),
            "menus": dict(Counter(row["menu_status"] for row in standing)),
            "items": items,
            "priced": priced,
            "packages": packages,
            "readings": readings,
            "missing": dict(missing),
            "ages": dict(ages),
            "failed_jobs": [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "error": r["error"] or "",
                    "finished_at": text_of(r["finished_at"]) if r["finished_at"] else None,
                }
                for r in failed
            ],
        }

    def failures(self, limit: int = 200) -> list[dict[str, Any]]:
        """Sites whose menu could not be read, for another try."""
        with self._store.transaction() as db:
            rows = db.execute(
                "SELECT id, name, menu_status, menu_note FROM places WHERE status <> 'closed' "
                "AND menu_status IN ('unreachable', 'gone', 'scripts') "
                "ORDER BY menu_status, name, id LIMIT ?",
                [limit],
            )
            return [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "status": r["menu_status"],
                    "note": r["menu_note"],
                }
                for r in rows
            ]

    def runs(self) -> list[dict[str, Any]]:
        return self._read("runs.json", [])

    def _read(self, name: str, default: Any) -> Any:
        path = self._folder / name
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


AGES = (("Within 7 days", 7), ("Within 30 days", 30), ("Within 90 days", 90))


def _today() -> date:
    return datetime.now(UTC).date()


def _count(db: Any, sql: str, params: list[Any]) -> int:
    return int(next(iter(db.execute(sql, params)))["n"])


def _json(value: Any) -> Any:
    return json.loads(value) if isinstance(value, str) else value


def doubt_id(doubt: dict[str, Any]) -> str:
    import hashlib

    key = f"{doubt['place']}|{doubt['text']}|{doubt['why']}"
    return hashlib.sha256(key.encode()).hexdigest()[:12]
