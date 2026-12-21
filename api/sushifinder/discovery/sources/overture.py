"""Overture Maps places: openly licensed listings pooled from several companies.

Read straight from the public bucket with DuckDB, which only downloads the
parts inside the box. No account or key is needed.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from ..records import (
    Record,
    clean_city,
    clean_phone,
    clean_postcode,
    clean_street,
    clean_website,
)
from .download import get

BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com"
#: Around Virginia, Maryland and D.C. Neighbors inside the box are cut off later by county.
BOX = (-83.7, 36.5, -75.0, 39.75)
#: Records under any other license are not used.
OPEN_LICENSES = {"CDLA-Permissive-2.0", "Apache-2.0", "CC0-1.0"}
REGIONS = {"VA", "MD", "DC"}


def latest_release() -> str:
    listing = get(f"{BUCKET}/?list-type=2&prefix=release/&delimiter=/").decode()
    return max(re.findall(r"<Prefix>release/([\d.-]+)/</Prefix>", listing))


def fetch(cache: Path) -> list[Record]:
    release = latest_release()
    path = cache / f"overture-{release}.jsonl"
    if not path.exists():
        _extract(release, path)
    with path.open(encoding="utf-8") as rows:
        return [r for row in rows if (r := to_record(json.loads(row)))]


def _extract(release: str, path: Path) -> None:
    import duckdb

    path.parent.mkdir(parents=True, exist_ok=True)
    west, south, east, north = BOX
    part = path.with_suffix(".part")
    with duckdb.connect() as db:
        db.execute("INSTALL httpfs; LOAD httpfs; SET s3_region = 'us-west-2'")
        db.execute("SET memory_limit = '1500MB'")
        db.execute(f"""
            COPY (
                SELECT id, names.primary AS name, confidence, websites, phones, addresses,
                    basic_category, taxonomy, operating_status, sources,
                    (bbox.xmin + bbox.xmax) / 2 AS lng, (bbox.ymin + bbox.ymax) / 2 AS lat
                FROM read_parquet(
                    's3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*')
                WHERE bbox.xmin BETWEEN {west} AND {east} AND bbox.ymin BETWEEN {south} AND {north}
                AND (
                    concat_ws(' ', basic_category, taxonomy.primary,
                        array_to_string(taxonomy.alternates, ' '))
                        ~ '(sushi|japanese|izakaya|hibachi|teppanyaki|asian_fusion)'
                    OR lower(names.primary) ~ '(sushi|omakase|sashimi|nigiri|temaki)'
                )
            ) TO '{part}' (FORMAT JSON)""")
    part.replace(path)


def to_record(row: dict[str, Any]) -> Record | None:
    address = (row.get("addresses") or [{}])[0]
    region = (address.get("region") or "").removeprefix("US-")
    origins = [s for s in row.get("sources") or [] if s.get("property") in ("", None)]
    licenses = {s.get("license") for s in origins}
    if not row.get("name") or (region and region not in REGIONS) or not licenses <= OPEN_LICENSES:
        return None
    taxonomy = row.get("taxonomy") or {}
    updated = max((s["update_time"][:10] for s in origins if s.get("update_time")), default=None)
    return Record(
        source="overture",
        id=row["id"],
        name=re.sub(r"\s+", " ", row["name"]).strip(),
        lat=round(row["lat"], 6),
        lng=round(row["lng"], 6),
        updated=updated,
        license=", ".join(sorted(filter(None, licenses))),
        street=clean_street(address.get("freeform")),
        city=clean_city(address.get("locality")),
        postcode=clean_postcode(address.get("postcode")),
        phone=clean_phone((row.get("phones") or [None])[0]),
        website=clean_website((row.get("websites") or [None])[0]),
        # Alternates are guesses of the publisher, so only the main category counts.
        categories=[c for c in {taxonomy.get("primary"), row.get("basic_category")} if c],
        status={"open": "open", "permanently_closed": "closed"}.get(
            row.get("operating_status") or "", "unknown"
        ),
        confidence=round(row["confidence"], 3) if row.get("confidence") is not None else None,
    )
