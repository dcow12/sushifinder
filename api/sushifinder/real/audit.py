"""Check a real-data import without network requests or a database.

    python -m sushifinder.real.audit

Prints measured counts and integrity errors as JSON. A nonzero exit means the
files disagree; this checks consistency, not whether a restaurant's claims are true.
"""

from __future__ import annotations

import argparse
import json
import math
import re
from collections import Counter, defaultdict
from datetime import date
from itertools import combinations
from pathlib import Path
from typing import Any

from ..config import REPO_DIR
from .formats import FILE as FORMATS
from .models import Formats, Place, PlaceMenu, PricePoint, unique_object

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


CHECK = {
    "format_conflict": "Compare opposing claims for the same service and dates.",
    "package_vs_denial": "Confirm whether this tier still runs in the denied service window.",
    "identity_review": "Verify the address and branch website before merging evidence.",
    "package_details_missing": "Locate current tier prices and terms.",
    "unnamed_coverage": "Find the list of fish included in this tier.",
    "allowance_unknown": "Confirm unlimited service or a total per person for this cut.",
    "ambiguous_limit": "Separate order sizes and round limits from per-person totals.",
    "ayce_unknown": "Check the branch for an explicit AYCE policy.",
    "by_piece_unknown": "Check for individually priced sushi and applicable channels.",
}
PRIORITY = dict(zip(CHECK, (0, 0, 1, 2, 2, 2, 2, 3, 3), strict=True))


def separate(a: str | None, b: str | None) -> bool:
    """Only known disjoint windows rule out overlap."""
    # A day range can include days not spelled out in the label.
    if any(re.search(r"[-–]|\b(?:to|through)\b", v or "", re.I) for v in (a, b)):
        return False
    for choices in (
        ("lunch", "dinner"),
        ("weekday", "weekend"),
        ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"),
    ):

        def windows(value, choices=choices):
            found = {w for w in choices if re.search(rf"\b{w}s?\b", value or "", re.I)}
            if len(choices) == 7:
                if re.search(r"\bweekdays?\b", value or "", re.I):
                    found.update(choices[:5])
                if re.search(r"\bweekends?\b", value or "", re.I):
                    found.update(choices[5:])
            return found

        left, right = windows(a), windows(b)
        if left and right and left.isdisjoint(right):
            return True
    return False


def review_rows(places, formats, menus, prices, today, errors):
    records, tiers = defaultdict(list), defaultdict(list)
    for f in formats:
        records[f.place].append(f)
    for m in menus:
        tiers[m.place].extend(m.packages)
    queue, inactive = [], []
    active = {p.id for p in places if p.status == "open" and p.level == "sushi"}
    for key, p in sorted({p.id: p for p in places}.items()):
        rows = records[key]
        packages = sorted(tiers[key], key=lambda x: x.id)
        findings = {}

        def flag(code, evidence, package=None, cut=None, *, findings=findings):
            pid = package.id if package else None
            findings[PRIORITY[code], code, pid or "", cut or "", tuple(evidence)] = dict(
                code=code, package_id=pid, cut=cut, evidence=evidence, next_check=CHECK[code]
            )

        for axis in ("ayce", "by_piece", "by_plate"):
            claims = [
                (getattr(f, axis), f"formats/{i}/{axis}")
                for i, f in enumerate(rows)
                if getattr(f, axis)
            ]
            if key in active and not claims and axis != "by_plate":
                flag(axis + "_unknown", [f"formats/{i}/{axis}" for i in range(max(1, len(rows)))])
            for (a, x), (b, y) in combinations(claims, 2):
                if (a.state == "yes") == (b.state == "yes"):
                    continue
                if (a.channel and b.channel and a.channel != b.channel) or separate(a.when, b.when):
                    continue
                flag("format_conflict", [x, y])
            if axis == "ayce":
                for claim, path in claims:
                    if claim.state == "yes":
                        if not packages:
                            flag("package_details_missing", [path])
                        continue
                    for i, t in enumerate(packages):
                        if not separate(claim.when, t.meal) and not (
                            t.weekdays_only and separate(claim.when, "weekday")
                        ):
                            flag("package_vs_denial", [path, f"packages/{i}"], t)
        for i, f in enumerate(rows):
            if f.same_as or f.doubt:
                flag("identity_review", [f"formats/{i}"])
        for i, t in enumerate(packages):
            ref = [f"packages/{i}"]
            if not t.includes:
                flag("unnamed_coverage", ref, t)
            for cut in t.includes:
                if cut not in t.allowances:
                    flag("allowance_unknown", ref, t, cut)
            if (not t.includes or set(t.includes) - t.allowances.keys()) and re.search(
                r"\b(?:\d+\s*(?:pcs?|pieces?|orders?|slices?)|per round|"
                r"(?<!time )limit(?!\s*:?\s*\d+\s*min))\b",
                t.menu_text,
                re.I,
            ):
                flag("ambiguous_limit", ref, t)
        if findings:
            target = queue if key in active else inactive
            target.append(
                dict(
                    id=key,
                    name=p.name,
                    city=p.city,
                    state=p.state,
                    address=p.street,
                    postcode=p.postcode,
                    website=p.website,
                    status=p.status,
                    level=p.level,
                    formats=[f.model_dump() for f in rows]
                    or [dict(ayce=None, by_piece=None, by_plate=None)],
                    packages=[t.model_dump() for t in packages],
                    findings=[findings[k] for k in sorted(findings)],
                )
            )
    for group in (queue, inactive):
        group.sort(key=lambda row: (PRIORITY[row["findings"][0]["code"]], row["id"]))
    codes = [[f["code"] for f in r["findings"]] for r in queue]
    return dict(
        schema_version=1,
        as_of=today.isoformat(),
        errors=errors,
        inputs=dict(
            places=len(places),
            formats=len(formats),
            menus=len(menus),
            prices=len(prices),
            packages=sum(map(len, tiers.values())),
            restaurants_with_packages=sum(bool(v) for v in tiers.values()),
            unnamed_packages=sum(not t.includes for group in tiers.values() for t in group),
            active_dual_positive=sum(
                any(f.offers_ayce and f.offers_pieces for f in records[k]) for k in active
            ),
            missing_active_formats=sum(not records[k] for k in active),
        ),
        active=len(active),
        queued=len(queue),
        clear=len(active) - len(queue),
        places_by_reason={c: sum(c in group for group in codes) for c in CHECK},
        finding_counts={c: sum(group.count(c) for group in codes) for c in CHECK},
        restaurants=queue,
        inactive_findings=inactive,
    )


def audit(folder: Path, today: date | None = None, *, review=False) -> dict[str, Any]:
    today = today or date.today()
    errors: list[str] = []

    def rows(name: str, model):
        result = []
        for n, row in enumerate((folder / name).read_text(encoding="utf-8").splitlines(), 1):
            try:
                result.append(
                    model.model_validate(json.loads(row, object_pairs_hook=unique_object))
                )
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
    cuts = {c["id"] for c in json.loads((REPO_DIR / "data/ontology.json").read_text())["cuts"]}
    unique((line.id for line in lines), "line ID")
    unique((t.id for m in menus for t in m.packages), "package ID")
    for m in menus:
        for t in m.packages:
            if t.time_limit_minutes is not None and t.time_limit_minutes <= 0:
                errors.append(f"Invalid time limit: {m.place}/{t.id}")
            if set(t.includes + t.excludes) - cuts:
                errors.append(f"Unknown package cut: {m.place}/{t.id}")
        for line in m.lines:
            if line.cut not in cuts:
                errors.append(f"Unknown line cut: {m.place}/{line.id}")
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

    if review:
        return review_rows(places, formats, menus, prices, today, errors)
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
    parser.add_argument("--review", action="store_true")
    parser.add_argument("--as-of", type=date.fromisoformat)
    options = parser.parse_args()
    try:
        result = audit(options.folder, options.as_of, review=options.review)
    except (OSError, ValueError) as error:
        parser.exit(2, f"Cannot audit data: {type(error).__name__}\n")
    print(json.dumps(result, indent=2, ensure_ascii=False))
    raise SystemExit(bool(result["errors"]))


if __name__ == "__main__":
    main()
