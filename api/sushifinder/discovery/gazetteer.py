"""Centers of ZIP codes and towns, so "near 22030" needs no geocoding service.

Census Gazetteer files, which are in the public domain.
"""

from __future__ import annotations

import csv
import io
import zipfile
from pathlib import Path
from typing import Any

from .regions import Regions
from .sources.download import save

BASE = "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer"
ZIPS = f"{BASE}/2024_Gaz_zcta_national.zip"
TOWNS = f"{BASE}/2024_Gaz_place_national.zip"
STATES = {"VA", "MD", "DC"}


def fetch(cache: Path, regions: Regions) -> dict[str, Any]:
    zips = _rows(save(ZIPS, cache / "gazetteer-zips.zip", max_age_days=365))
    towns = _rows(save(TOWNS, cache / "gazetteer-towns.zip", max_age_days=365))
    return centers(zips, towns, regions)


def _rows(path: Path) -> list[dict[str, str]]:
    with zipfile.ZipFile(path) as archive:
        text = archive.read(archive.namelist()[0]).decode("utf-8")
    rows = csv.DictReader(io.StringIO(text), delimiter="\t")
    return [{key.strip(): value.strip() for key, value in row.items()} for row in rows]


def centers(
    zips: list[dict[str, str]], towns: list[dict[str, str]], regions: Regions
) -> dict[str, Any]:
    def spot(row: dict[str, str]) -> tuple[float, float]:
        return round(float(row["INTPTLAT"]), 4), round(float(row["INTPTLONG"]), 4)

    return {
        "source": "U.S. Census Bureau Gazetteer Files, 2024",
        "zips": {row["GEOID"]: spot(row) for row in zips if regions.county_at(*spot(row))},
        "towns": [
            [_plain(row["NAME"]), row["USPS"], *spot(row)] for row in towns if row["USPS"] in STATES
        ],
    }


def _plain(name: str) -> str:
    """Drops the legal form: "Fairfax city" and "Tysons CDP"."""
    for form in (" city", " town", " CDP", " village"):
        name = name.removesuffix(form)
    return name
