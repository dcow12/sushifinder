"""Which county a point lies in, from Census boundaries.

Virginia's independent cities count like counties, as in every Census table.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

STATES = {"51": "VA", "24": "MD", "11": "DC"}
STATE_NAMES = {"VA": "Virginia", "MD": "Maryland", "DC": "Washington, D.C."}

Ring = list[tuple[float, float]]

#: Virginia, Maryland and D.C., with the toll-free ones, which say nothing.
LOCAL_CODES = frozenset(
    "276 434 540 571 686 703 757 804 826 948 "
    "227 240 301 410 443 667 202 771 "
    "800 833 844 855 866 877 888".split()
)


@dataclass(frozen=True)
class County:
    geoid: str
    name: str
    state: str
    #: The middle of its box, good enough to center a map on.
    lat: float
    lng: float


class Regions:
    """Point-in-polygon lookups. Shapes are GeoJSON features with GEOID, NAME and STATE."""

    def __init__(self, features: list[dict[str, Any]]) -> None:
        self.counties: list[County] = []
        self._shapes: list[tuple[tuple[float, float, float, float], list[Ring]]] = []
        for feature in sorted(features, key=lambda f: f["properties"]["GEOID"]):
            properties, geometry = feature["properties"], feature["geometry"]
            polygons = geometry["coordinates"]
            if geometry["type"] == "Polygon":
                polygons = [polygons]
            rings = [[(p[0], p[1]) for p in ring] for polygon in polygons for ring in polygon]
            xs = [x for ring in rings for x, _ in ring]
            ys = [y for ring in rings for _, y in ring]
            self.counties.append(
                County(
                    properties["GEOID"],
                    properties["NAME"],
                    STATES[properties["STATE"]],
                    round((min(ys) + max(ys)) / 2, 4),
                    round((min(xs) + max(xs)) / 2, 4),
                )
            )
            self._shapes.append(((min(xs), min(ys), max(xs), max(ys)), rings))

    @classmethod
    def load(cls, path: Path) -> Regions:
        return cls(json.loads(path.read_text(encoding="utf-8"))["features"])

    def county_at(self, lat: float, lng: float) -> County | None:
        """The county around a point, or None outside Virginia, Maryland and D.C."""
        for county, ((west, south, east, north), rings) in zip(
            self.counties, self._shapes, strict=True
        ):
            if west <= lng <= east and south <= lat <= north and _inside(lng, lat, rings):
                return county
        return None


def _inside(x: float, y: float, rings: list[Ring]) -> bool:
    """Even-odd rule, so holes such as a city inside a county need no special care."""
    inside = False
    for ring in rings:
        x1, y1 = ring[-1]
        for x2, y2 in ring:
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                inside = not inside
            x1, y1 = x2, y2
    return inside
