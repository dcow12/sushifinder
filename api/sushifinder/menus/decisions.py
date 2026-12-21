"""What a person said about menu lines the reader held back.

The admin page stores a click in the service's database. The next menu import moves it
into data/real/menu-decisions.json with the line it is about, and publishes the lines that
were given a style, marked as checked. When a menu changes a line, it is a new question.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ..query import normalize
from ..real.desk import STYLES, LineDecision, doubt_id
from ..real.models import Model, PlaceLine, PlaceMenu
from ..store import Store
from .extract import line_id


class DecidedLine(Model):
    id: str
    decision: LineDecision
    place: str
    text: str
    name: str
    url: str
    cut: str | None = None
    price: float | None = None
    pieces: int | None = None


def read(path: Path) -> dict[str, DecidedLine]:
    if not path.exists():
        return {}
    rows = [DecidedLine.model_validate(d) for d in json.loads(path.read_text(encoding="utf-8"))]
    return {row.id: row for row in rows}


def collect(folder: Path, store: Store) -> dict[str, DecidedLine]:
    """The file, plus what was clicked since the last import."""
    known = read(folder / "menu-decisions.json")
    review = folder / "menu-review.json"
    held = json.loads(review.read_text(encoding="utf-8")) if review.exists() else []
    with store.transaction() as db:
        rows = list(db.execute("SELECT item, decision FROM review_decisions"))
    clicked = {row["item"]: row["decision"] for row in rows}
    for doubt in held:
        found = doubt_id(doubt)
        if found in clicked:
            line = {k: v for k, v in doubt.items() if k in DecidedLine.model_fields}
            known[found] = DecidedLine(id=found, decision=clicked[found], **line)
    return dict(sorted(known.items()))


def apply(
    menus: list[PlaceMenu],
    doubts: list[dict[str, Any]],
    decided: dict[str, DecidedLine],
    branches: dict[str, list[str]],
) -> list[dict[str, Any]]:
    """Publish what a person gave a style. Returns the lines that still need a decision."""
    by_place = {menu.place: menu for menu in menus}
    open_doubts = []
    for doubt in doubts:
        answer = decided.get(doubt_id(doubt))
        if not answer:
            open_doubts.append(doubt)
            continue
        if answer.decision not in STYLES or not answer.cut:
            continue
        for place in branches.get(answer.place, [answer.place]):
            menu = by_place.get(place)
            if menu and menu.read_on and menu.status in ("read", "nothing"):
                _publish(menu, answer)
    return open_doubts


def _publish(menu: PlaceMenu, answer: DecidedLine) -> None:
    assert answer.cut
    assert menu.read_on
    found = line_id(menu.place, answer.cut, answer.decision, normalize(answer.name))
    menu.lines = [line for line in menu.lines if line.id != found]
    menu.lines.append(
        PlaceLine(
            id=found,
            place=menu.place,
            cut=answer.cut,
            name=answer.name,
            style=answer.decision,  # type: ignore[arg-type]
            price=answer.price,
            pieces=answer.pieces,
            menu_text=answer.text,
            url=answer.url,
            read_on=menu.read_on,
            first_seen=menu.read_on,
            certainty="confirmed",
        )
    )
    if menu.status == "nothing":
        menu.status, menu.note = "read", None
    menu.urls = sorted({*(line.url for line in menu.lines), *(p.url for p in menu.packages)})
