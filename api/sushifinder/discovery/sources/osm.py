"""OpenStreetMap, from Geofabrik's regional extracts.

The public Overpass servers ask automated jobs to stay away, so this reads the
extracts instead. Data: OpenStreetMap contributors, ODbL.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterable, Iterator
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

from ..records import Record, clean_city, clean_phone, clean_postcode, clean_website
from .download import save

EXTRACTS = {
    "VA": "https://download.geofabrik.de/north-america/us/virginia-latest.osm.pbf",
    "MD": "https://download.geofabrik.de/north-america/us/maryland-latest.osm.pbf",
    "DC": "https://download.geofabrik.de/north-america/us/district-of-columbia-latest.osm.pbf",
}
WANTED = re.compile(r"sushi|japanese|hibachi|teppanyaki|izakaya", re.I)
NAMED = re.compile(r"sushi|omakase|sashimi|nigiri|temaki", re.I)
PLACES = {"restaurant", "fast_food", "cafe", "bar", "pub", "food_court"}
SHOPS = {"supermarket", "grocery", "deli", "seafood", "convenience"}
YES_NO = {"yes": True, "only": True, "no": False}


def fetch(cache: Path) -> list[Record]:
    paths = [
        save(url, cache / f"osm-{state}.osm.pbf", max_age_days=6) for state, url in EXTRACTS.items()
    ]
    # Reading a state takes a while, so each has a process of its own.
    with ProcessPoolExecutor(len(paths)) as pool:
        found = [element for elements in pool.map(_extract, paths) for element in elements]
    return [r for element in found if (r := to_record(element))]


def _extract(path: Path) -> list[dict[str, Any]]:
    """The matching elements of one extract, kept beside it until it is replaced."""
    kept = path.with_suffix(".json")
    if not kept.exists() or kept.stat().st_mtime < path.stat().st_mtime:
        kept.write_text(json.dumps(list(_elements(path)), default=str), encoding="utf-8")
    return json.loads(kept.read_text(encoding="utf-8"))


def wanted(tags: dict[str, str]) -> bool:
    if not (tags.get("amenity") in PLACES or tags.get("shop") in SHOPS or _closed(tags)):
        return False
    return bool(WANTED.search(tags.get("cuisine", "")) or NAMED.search(tags.get("name", "")))


def _elements(path: Path) -> Iterator[dict[str, Any]]:
    """Matching nodes and ways. A way sits at the middle of its corners."""
    import osmium

    found: list[dict[str, Any]] = []
    corners: dict[int, tuple[float, float] | None] = {}
    tagged = (
        osmium.FileProcessor(str(path))
        .with_filter(osmium.filter.EmptyTagFilter())
        .with_filter(osmium.filter.KeyFilter("cuisine", "name"))
    )
    for item in tagged:
        if not (item.is_node() or item.is_way()):
            continue
        tags = {tag.k: tag.v for tag in item.tags}
        if not wanted(tags):
            continue
        element = {"tags": tags, "timestamp": item.timestamp}
        if item.is_node():
            element |= {"id": f"node/{item.id}", "lat": item.location.lat, "lng": item.location.lon}
        else:
            element |= {"id": f"way/{item.id}", "nodes": [n.ref for n in item.nodes]}
            corners.update(dict.fromkeys(element["nodes"]))
        found.append(element)
    if corners:
        by_id = osmium.FileProcessor(str(path), osmium.osm.NODE).with_filter(
            osmium.filter.IdFilter(corners)
        )
        for node in by_id:
            corners[node.id] = (node.location.lat, node.location.lon)
    yield from place_ways(found, corners)


def place_ways(
    elements: Iterable[dict[str, Any]], corners: dict[int, tuple[float, float] | None]
) -> Iterator[dict[str, Any]]:
    for element in elements:
        if "nodes" in element:
            points = [p for n in set(element.pop("nodes")) if (p := corners.get(n))]
            if not points:
                continue
            element["lat"] = sum(p[0] for p in points) / len(points)
            element["lng"] = sum(p[1] for p in points) / len(points)
        yield element


def _closed(tags: dict[str, str]) -> bool:
    return any(key.split(":")[0] in ("disused", "abandoned", "was", "closed") for key in tags)


def to_record(element: dict[str, Any]) -> Record | None:
    tags = element["tags"]
    name = tags.get("name:en") or tags.get("name")
    if not name:
        return None
    street = " ".join(filter(None, [tags.get("addr:housenumber"), tags.get("addr:street")]))
    if street and (unit := tags.get("addr:unit")):
        street = f"{street}, {unit if not unit[:1].isdigit() else f'#{unit}'}"
    changed = str(element["timestamp"])[:10]
    checked = tags.get("check_date") or tags.get("check_date:opening_hours") or ""
    checked = checked if re.fullmatch(r"\d{4}-\d\d-\d\d", checked) else ""
    cuisine = [c.strip().lower() for c in tags.get("cuisine", "").split(";") if c.strip()]
    return Record(
        source="osm",
        id=element["id"],
        name=name.strip(),
        lat=round(element["lat"], 6),
        lng=round(element["lng"], 6),
        updated=max(changed, checked),
        license="ODbL-1.0",
        street=street if tags.get("addr:street") else None,
        city=clean_city(tags.get("addr:city")),
        postcode=clean_postcode(tags.get("addr:postcode")),
        phone=clean_phone(tags.get("phone") or tags.get("contact:phone")),
        website=clean_website(tags.get("website") or tags.get("contact:website")),
        menu_url=clean_website(tags.get("website:menu")),
        hours=tags.get("opening_hours", "")[:200] or None,
        categories=[*cuisine, *(c for c in (tags.get("amenity"), tags.get("shop")) if c)],
        status="closed" if _closed(tags) and not tags.get("amenity") else "open",
        dine_in=YES_NO.get(tags.get("indoor_seating", "")),
        takeout=YES_NO.get(tags.get("takeaway", "")),
        delivery=YES_NO.get(tags.get("delivery", "")),
    )
