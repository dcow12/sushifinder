"""Refresh the list of real restaurants.

    pip install -e "api[discovery]"
    python -m sushifinder.discovery            # downloads about 700 MB the first time

Downloads are cached in api/.cache for six days, so running it again is cheap.
"""

from __future__ import annotations

import argparse
import json
import logging
from datetime import date
from pathlib import Path

from ..config import API_DIR, REPO_DIR, get_settings
from ..real.formats import read_formats
from ..store import open_store
from .build import Place, build, researched
from .decisions import Decisions, collect
from .gazetteer import fetch as fetch_centers
from .regions import Regions
from .sources import dc_licenses, osm, overture
from .sources.download import save

COUNTIES = (
    "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/1/query"
    "?where=STATE+IN+('51','24','11')&outFields=GEOID,NAME,STATE&returnGeometry=true&outSR=4326"
    "&maxAllowableOffset=0.0005&geometryPrecision=5&f=geojson"
)

log = logging.getLogger("discovery")


def read_places(path: Path) -> list[Place]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as lines:
        return [Place.model_validate_json(line) for line in lines]


def write_json(path: Path, data: object) -> None:
    text = json.dumps(data, indent=1, ensure_ascii=False)
    path.write_text(text + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(prog="sushifinder.discovery", description=__doc__)
    parser.add_argument("--cache", type=Path, default=API_DIR / ".cache")
    parser.add_argument("--out", type=Path, default=REPO_DIR / "data" / "real")
    options = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    regions = Regions.load(save(COUNTIES, options.cache / "counties.geojson", max_age_days=180))
    records = []
    for source in (osm, overture):
        found = source.fetch(options.cache)
        log.info("%s: %d records", source.__name__.split(".")[-1], len(found))
        records += found
    licenses = dc_licenses.fetch(options.cache)
    log.info("dc_licenses: %d licenses", len(licenses))

    options.out.mkdir(parents=True, exist_ok=True)
    path = options.out / "places.jsonl"
    centers = fetch_centers(options.cache, regions)
    with open_store(get_settings().database_url) as store:
        store.migrate()
        decided = collect(options.out, store)
    write_json(
        options.out / "decisions.json",
        [d.model_dump(by_alias=True, exclude_none=True) for d in decided],
    )
    log.info("decisions by a person: %d", len(decided))
    result = build(
        records, licenses, regions, date.today(), read_places(path), Decisions(decided), centers
    )
    lines = [p.model_dump_json(by_alias=True, exclude_none=True) for p in result.places]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    known = {i.id: i for i in result.review}
    found = researched(read_formats(options.out), result.places, Decisions(decided))
    items = sorted((known | {i.id: i for i in found}).values(), key=lambda i: (i.kind, i.id))
    review = [i.model_dump(by_alias=True, exclude_none=True) for i in items]
    write_json(options.out / "review.json", review)
    write_json(options.out / "coverage.json", result.coverage)
    text = json.dumps(centers, separators=(",", ":"), ensure_ascii=False)
    (options.out / "centers.json").write_text(text + "\n", encoding="utf-8")

    log.info("places: %s", result.coverage["totals"])
    log.info("for review: %d", len(review))


if __name__ == "__main__":
    main()
