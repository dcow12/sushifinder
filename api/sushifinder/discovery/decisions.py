"""What a person decided on the admin page, kept next to the data it changes.

The service stores a click in its database. The import moves it into
data/real/decisions.json with the records it is about, so the next import, on any
machine, comes to the same list. Take a decision back by deleting it there.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Literal

from ..real.models import Model
from ..store import Store


class Decided(Model):
    id: str
    kind: Literal["duplicate", "doubt", "status"]
    decision: Literal["approved", "rejected"]
    #: Records of the sources, which stay the same when names and ids change.
    records: list[str]
    names: list[str]


class Decisions:
    def __init__(self, decided: list[Decided] | None = None) -> None:
        decided = decided or []

        def of(kind: str, decision: str) -> list[Decided]:
            return [d for d in decided if (d.kind, d.decision) == (kind, decision)]

        def records(kind: str, decision: str) -> set[str]:
            return {r for d in of(kind, decision) for r in d.records}

        self.serves_sushi = records("doubt", "approved")
        self.left_out = records("doubt", "rejected")
        self.closed = records("status", "approved")
        self.still_open = records("status", "rejected")
        self.same = [d.records for d in of("duplicate", "approved")]
        self._pairs = [d.records for d in decided if d.kind == "duplicate"]

    def settled(self, a: set[str], b: set[str]) -> bool:
        """Whether a person already compared these two places, by any of their records."""
        return any(a.intersection(pair) and b.intersection(pair) for pair in self._pairs)


def read(path: Path) -> list[Decided]:
    if not path.exists():
        return []
    return [Decided.model_validate(d) for d in json.loads(path.read_text(encoding="utf-8"))]


def collect(folder: Path, store: Store) -> list[Decided]:
    """The file, plus what was clicked since the last import."""
    known = {d.id: d for d in read(folder / "decisions.json")}
    review = folder / "review.json"
    items = json.loads(review.read_text(encoding="utf-8")) if review.exists() else []
    with store.transaction() as db:
        clicked = {
            r["item"]: r["decision"]
            for r in db.execute("SELECT item, decision FROM review_decisions")
        }
    for item in items:
        if item["id"] in clicked:
            known[item["id"]] = Decided(
                id=item["id"],
                kind=item["kind"],
                decision=clicked[item["id"]],
                records=item["records"],
                names=item["names"],
            )
    return sorted(known.values(), key=lambda d: (d.kind, d.id))
