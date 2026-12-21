"""Business licenses of the District of Columbia, CC BY 4.0.

The list holds names of owners and agents. They are never requested. Its
coordinates are rounded to whole degrees, so licenses are matched by address.
"""

from __future__ import annotations

import json
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import NamedTuple
from urllib.parse import urlencode

from ..match import street_key
from .download import get

URL = "https://maps2.dcgis.dc.gov/dcgis/rest/services/FEEDS/DCRA/FeatureServer/0/query"
FIELDS = "CUSTOMERNUMBER,ENTITYTRADENAME,PREMISEADDRESS,LICENSESTATUS,LICENSEENDDATE"
PAGE = 2000


class License(NamedTuple):
    id: str
    trade_name: str | None
    street: str
    active: bool
    #: The day the license ends or ended.
    ends: str | None


def fetch(cache: Path) -> list[License]:
    path = cache / "dc-licenses.json"
    if not path.exists() or time.time() - path.stat().st_mtime > 6 * 86_400:
        rows: list[dict] = []
        while True:
            query = {
                "where": "CATEGORYSERVICETYPE = 'Food Services'",
                "outFields": FIELDS,
                "returnGeometry": "false",
                "orderByFields": "OBJECTID",
                "resultOffset": len(rows),
                "resultRecordCount": PAGE,
                "f": "json",
            }
            page = json.loads(get(f"{URL}?{urlencode(query)}"))
            if "features" not in page:
                raise RuntimeError(f"DC licenses: {page.get('error', {}).get('message')}")
            rows += [f["attributes"] for f in page["features"]]
            if len(page["features"]) < PAGE:
                break
            time.sleep(1)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(rows), encoding="utf-8")
    return parse(json.loads(path.read_text(encoding="utf-8")))


def parse(rows: list[dict]) -> list[License]:
    found = []
    for row in rows:
        street = street_key((row.get("PREMISEADDRESS") or "").split(",")[0])
        if not street:
            continue
        ends = row.get("LICENSEENDDATE")
        found.append(
            License(
                str(row["CUSTOMERNUMBER"]),
                (row.get("ENTITYTRADENAME") or "").strip() or None,
                street,
                row.get("LICENSESTATUS") == "Active",
                datetime.fromtimestamp(ends / 1000, UTC).date().isoformat() if ends else None,
            )
        )
    return found
