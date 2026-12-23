"""Check a real-data import without network requests or a database.

    python -m sushifinder.real.audit

Prints measured counts and integrity errors as JSON. A nonzero exit means the
files disagree; this checks consistency, not whether a restaurant's claims are true.
"""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter
from datetime import date
from pathlib import Path
from typing import Any

from ..config import REPO_DIR
from .formats import FILE as FORMATS
from .models import Formats, Place, PlaceMenu, PricePoint

DEFINITIONS = {
    "menu_entries": "Published serving variants, including separate nigiri and sashimi entries",
    "source_lines": "Distinct (restaurant, menu URL, original menu text) among published entries",
    "read_menus": "Restaurant records with menu status read, including shared branch menus",
    "confirmed_lines": "Entries marked confirmed by a person; not a count of verified menus",
    "priced_with_count": "Entries with a price and explicit piece count; includes rolls",
    "price_observations": "Stored (restaurant, item, date) prices, including past items",
    "formats": "Open sushi places by confirmed way of ordering; unknown is not a no",
    "errors": "File consistency errors, not an assessment of factual accuracy or completeness",
}


def audit(folder: Path, today: date | None = None) -> dict[str, Any]:
    today = today or date.today()
    errors: list[str] = []

    def rows(name: str, model):
        result = []
        for n, row in enumerate((folder / name).read_text(encoding="utf-8").splitlines(), 1):
            try:
                result.append(model.model_validate_json(row))
            except ValueError:
                errors.append(f"{name}:{n}: invalid {model.__name__} record")
        return result

    def unique(keys, label: str) -> None:
        errors.extend(f"Duplicate {label}: {key}" for key, n in Counter(keys).items() if n > 1)

    def day(value: str, label: str) -> None:
        try:
            if date.fromisoformat(value) > today:
                errors.append(f"Future date: {label}")
        except ValueError:
            errors.append(f"Invalid date: {label}")

    places = rows("places.jsonl", Place)
    menus = rows("menus.jsonl", PlaceMenu)
    prices = rows("prices.jsonl", PricePoint)
    formats = rows(FORMATS, Formats) if (folder / FORMATS).exists() else []
    ids = {p.id for p in places}
    unique((p.id for p in places), "restaurant")
    unique((m.place for m in menus), "menu")
    unique(((p.place, p.line, p.seen_on) for p in prices), "price observation")
    for p in places:
        if p.state not in {"VA", "MD", "DC"}:
            errors.append(f"Outside target states: {p.id}")
        if not (-90 <= p.lat <= 90 and -180 <= p.lng <= 180):
            errors.append(f"Invalid coordinates: {p.id}")
        sources = {s.source for s in p.sources}
        if not sources or any(not s.license.strip() for s in p.sources):
            errors.append(f"Missing source or license: {p.id}")
        if set(p.facts.values()) - sources:
            errors.append(f"Fact refers to absent source: {p.id}")
        day(p.first_seen, f"{p.id} first seen")
        day(p.last_checked, f"{p.id} last checked")
        for s in p.sources:
            day(s.checked, f"{p.id} source {s.source}")
    lines = [line for m in menus for line in m.lines]
    for m in menus:
        if m.place not in ids:
            errors.append(f"Menu refers to absent restaurant: {m.place}")
        if bool(m.lines or m.packages) != (m.status == "read"):
            errors.append(f"Menu contents disagree with status: {m.place}")
        if m.read_on:
            day(m.read_on, f"{m.place} menu")
        unique((x.id for x in [*m.lines, *m.packages]), f"menu entry in {m.place}")
        for x in [*m.lines, *m.packages]:
            if x.place != m.place:
                errors.append(f"Menu entry belongs to another restaurant: {m.place}/{x.id}")
            if not x.url or not x.menu_text:
                errors.append(f"Missing menu evidence: {m.place}/{x.id}")
            if x.price is not None and (not math.isfinite(x.price) or x.price <= 0):
                errors.append(f"Invalid price: {m.place}/{x.id}")
            if getattr(x, "pieces", None) is not None and x.pieces <= 0:
                errors.append(f"Invalid piece count: {m.place}/{x.id}")
            day(x.read_on, f"{m.place}/{x.id} read")
            day(x.first_seen, f"{m.place}/{x.id} first seen")
            if x.first_seen > x.read_on:
                errors.append(f"First seen after last read: {m.place}/{x.id}")
    unique((f.place for f in formats), "format record")
    for f in formats:
        if f.place not in ids:
            errors.append(f"Format refers to absent restaurant: {f.place}")
        if f.same_as is not None and (f.same_as not in ids or f.same_as == f.place):
            errors.append(f"Duplicate refers to absent restaurant: {f.place}")
        claims = [c for c in (f.ayce, f.by_piece, f.by_plate) if c]
        if not (claims or f.note or f.site or f.same_as or f.doubt):
            errors.append(f"Empty format record: {f.place}")
        for claim in claims:
            if not claim.url.startswith(("https://", "http://")) or not claim.quote.strip():
                errors.append(f"Missing format evidence: {f.place}")
            day(claim.checked, f"{f.place} format")
        if f.site and (not f.site.reason.strip() or f.site.url == f.site.was):
            errors.append(f"Unexplained website change: {f.place}")
        if f.site:
            day(f.site.checked, f"{f.place} website")
        day(f.checked, f"{f.place} research")
    current = {(x.place, x.id, x.read_on): x for x in lines}
    for p in prices:
        if p.place not in ids:
            errors.append(f"Price refers to absent restaurant: {p.place}")
        if not math.isfinite(p.price) or p.price <= 0 or (p.pieces is not None and p.pieces <= 0):
            errors.append(f"Invalid price observation: {p.place}/{p.line}")
        day(p.seen_on, f"{p.place}/{p.line} price")
        line = current.get((p.place, p.line, p.seen_on))
        if line and (line.price, line.pieces) != (p.price, p.pieces):
            errors.append(f"Price observation disagrees with menu: {p.place}/{p.line}")

    opened = [p for p in places if p.status == "open"]
    sushi = {p.id for p in opened if p.level == "sushi"}
    ours = [f for f in formats if f.place in sushi]
    return {
        "as_of": today.isoformat(),
        "definitions": DEFINITIONS,
        "places": {
            "total": len(places),
            "status": dict(sorted(Counter(p.status for p in places).items())),
            "open_sushi_by_state": dict(
                sorted(Counter(p.state for p in opened if p.level == "sushi").items())
            ),
        },
        "menus": {
            "statuses": dict(sorted(Counter(m.status for m in menus).items())),
            "read_menus": sum(m.status == "read" for m in menus),
            "menu_entries": len(lines),
            "source_lines": len({(x.place, x.url, x.menu_text) for x in lines}),
            "priced": sum(x.price is not None for x in lines),
            "priced_with_count": sum(x.price is not None and x.pieces is not None for x in lines),
            "confirmed_lines": sum(x.certainty == "confirmed" for x in lines),
            "packages": sum(len(m.packages) for m in menus),
            "restaurants_with_packages": sum(bool(m.packages) for m in menus),
            "price_observations": len(prices),
            "observation_days": sorted({p.seen_on for p in prices}),
        },
        "formats": {
            "both": sum(f.offers_ayce and f.offers_pieces for f in ours),
            "ayce_other_unknown": sum(f.offers_ayce and not f.offers_pieces for f in ours),
            "by_piece_other_unknown": sum(
                f.offers_pieces and not f.offers_ayce and not f.ayce for f in ours
            ),
            "by_piece_ayce_ruled_out": sum(
                f.offers_pieces and not f.offers_ayce and f.ayce is not None for f in ours
            ),
            "by_plate": sum(f.by_plate is not None for f in ours),
            "unknown": len(sushi)
            - sum(f.offers_ayce or f.offers_pieces or f.by_plate is not None for f in ours),
            "websites_set": sum(f.site is not None and f.site.url is not None for f in formats),
            "websites_removed": sum(f.site is not None and f.site.url is None for f in formats),
        },
        "errors": errors,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=REPO_DIR / "data" / "real")
    options = parser.parse_args()
    try:
        result = audit(options.folder)
    except (OSError, ValueError) as error:
        parser.exit(2, f"Cannot audit data: {type(error).__name__}\n")
    print(json.dumps(result, indent=2, ensure_ascii=False))
    raise SystemExit(bool(result["errors"]))


if __name__ == "__main__":
    main()
