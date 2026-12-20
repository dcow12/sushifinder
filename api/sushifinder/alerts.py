"""Saved cravings, checked against menu lines as they arrive."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import TYPE_CHECKING, Any

from .jobs import job
from .schemas import MenuItem, PieceResult
from .store import NewItem
from .store.base import StoredAlert, now_iso

if TYPE_CHECKING:
    from .services import Services


def find_matches(services: Services, alert: StoredAlert, item_ids: list[str]) -> list[PieceResult]:
    """The new lines that answer an alert. Close cousins do not count."""
    found = services.search.search(
        alert.query, alert.params, only_items=set(item_ids), visitor=alert.visitor
    )
    return [
        r
        for r in found.results
        if isinstance(r, PieceResult)
        and r.match != "related"
        and (r.item.seasonal or not alert.seasonal_only)
    ]


@job("match_alerts")
def match_alerts(services: Services, payload: dict[str, Any]) -> dict[str, int]:
    """Check new menu lines against every saved alert."""
    notified = 0
    for alert in services.store.alerts():
        found = find_matches(services, alert, payload["item_ids"])
        notified += services.store.add_matches(alert.id, [r.id for r in found])
    return {"notified": notified}


def announce(services: Services, items: list[MenuItem]) -> tuple[int, str | None]:
    """Store new lines and queue the alert check. Returns how many were new and the job id."""
    known = {i.id for i in services.store.items()}
    fresh = [i for i in items if i.id not in known]
    added = services.store.add_items(NewItem(i, now_iso()) for i in fresh)
    if not added:
        return 0, None
    job_id = services.jobs.submit(services, "match_alerts", {"item_ids": [i.id for i in fresh]})
    return added, job_id


def load_drops(data_dir: Path) -> list[MenuItem]:
    raw = json.loads((data_dir / "sample-drops.json").read_text(encoding="utf-8"))
    today = date.today().isoformat()
    return [MenuItem.model_validate({**d, "lastVerified": today}) for d in raw["drops"]]
