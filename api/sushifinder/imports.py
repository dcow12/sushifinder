"""Brings a menu in: read it in the background, review it, then save it."""

from __future__ import annotations

import logging
import re
from collections.abc import Callable
from datetime import date
from typing import TYPE_CHECKING, Any

from .alerts import announce
from .geo import MILES_PER_DEGREE
from .jobs import JobFailed, job
from .reader import Draft, SourceLine
from .reader.fetch import FetchRefused
from .reader.page import read_page
from .reader.vision import VisionReader, VisionUnavailable
from .schemas import AyceTier, MenuItem, Origin, Restaurant, Source, TierInclusion
from .store.base import StoredImport

if TYPE_CHECKING:
    from .services import Services

log = logging.getLogger(__name__)


@job("read_menu")
def read_menu(services: Services, payload: dict[str, Any]) -> dict[str, int]:
    found = services.store.find_import(payload["import_id"])
    if not found:
        raise JobFailed("This import was removed.")
    try:
        return _read(services, found)
    except Exception:
        # Nothing to review, so nothing to keep. It would only count against the limit.
        services.store.delete_import(found.id)
        raise


def _read(services: Services, found: StoredImport) -> dict[str, int]:
    title, lines = _lines(services, found)
    if not lines:
        raise JobFailed(
            "No text was found in this photo. Try a sharper one, taken straight on."
            if found.kind == "photo"
            else "No text was found on this page. It may be built by scripts, which are not run."
        )
    draft = services.reader.read(lines)
    draft.title = draft.title or title
    if not draft.items and not draft.tiers:
        raise JobFailed("There is text here, but nothing that reads like a dish with a price.")
    services.store.save_draft(found.id, draft.model_dump_json(by_alias=True))
    return {"items": len(draft.items)}


def _lines(services: Services, found: StoredImport) -> tuple[str | None, list[SourceLine]]:
    content = services.store.import_content(found.id)
    if found.kind == "photo":
        from .reader.photo import read_photo, turn_upright

        upright = turn_upright(content or b"")
        if upright != content:  # The person checks the lines against this photo.
            services.store.save_content(found.id, upright)
        return None, photo_lines(upright, services.vision, read_photo)
    if found.kind == "text":
        text = (content or b"").decode("utf-8", errors="replace")
        return None, [SourceLine(line[:300]) for line in text.splitlines() if line.strip()]
    if content is not None:
        return read_page(content.decode("utf-8", errors="replace"))
    try:
        page = services.fetcher.fetch(found.url or "")
    except FetchRefused as error:
        services.desk.count_call("Menu pages from links", failed=True)
        raise JobFailed(str(error)) from error
    services.desk.count_call("Menu pages from links")
    if page.content_type.startswith("text/plain"):
        return None, [SourceLine(line[:300]) for line in page.text.splitlines() if line.strip()]
    return read_page(page.text)


def photo_lines(
    jpeg: bytes, vision: VisionReader | None, read_locally: Callable[[bytes], list[SourceLine]]
) -> list[SourceLine]:
    if vision:
        try:
            return vision.read(jpeg)
        except VisionUnavailable as error:
            log.warning("The vision model was no help (%s), reading the photo here.", error)
    return read_locally(jpeg)


def place(origin: Origin, miles: float) -> tuple[float, float]:
    """A point that many miles away. The direction is not known, so it is due north."""
    return origin.lat + miles / MILES_PER_DEGREE, origin.lng


def save(
    services: Services,
    found: StoredImport,
    name: str,
    miles: float,
    items: list[MenuItem],
    tiers: list[AyceTier],
) -> tuple[Restaurant, str | None]:
    """Put a reviewed menu in the catalog of the visitor who brought it."""
    store = services.store
    if found.restaurant_id:
        store.remove_restaurant(found.restaurant_id)
    lat, lng = place(store.origin(), miles)
    restaurant = Restaurant(
        id=f"i-{found.id}",
        name=name,
        kind="Imported menu",
        lat=lat,
        lng=lng,
        distance_mi=round(miles, 1),
        source=Source(kind=found.kind, label=found.label, url=found.url),
    )
    store.add_restaurant(restaurant, owner=found.visitor)
    for tier in tiers:
        store.add_tier(tier)
    store.link_import(found.id, restaurant.id)
    _, job_id = announce(services, items)
    return restaurant, job_id


def reviewed_items(found: StoredImport, rows: list[dict[str, Any]]) -> list[MenuItem]:
    """Combine what the person confirmed with the text it was read from.

    The source text comes from the stored draft, never from the browser, so a
    citation always shows what the menu said.
    """
    draft = Draft.model_validate(found.draft or {})
    sources = {item.id: item.source for item in draft.items}
    today = date.today().isoformat()
    return [
        MenuItem(
            id=f"i-{found.id}-{index}",
            restaurant_id=f"i-{found.id}",
            menu_text=sources.get(row.pop("draft_id") or "", "Added by hand during review"),
            last_verified=today,
            **row,
        )
        for index, row in enumerate(rows)
    ]


def reviewed_tiers(found: StoredImport, rows: list[dict[str, Any]]) -> list[AyceTier]:
    """The confirmed packages. Their menu text and house rules come from the stored draft."""
    read = {tier.id: tier for tier in Draft.model_validate(found.draft or {}).tiers}
    today = date.today().isoformat()
    tiers = []
    for index, row in enumerate(rows):
        source = read[row["draft_id"]]
        included = {i["cut"]: i["limit"] for i in row["includes"]}
        tiers.append(
            AyceTier(
                id=f"i-{found.id}-p{index}",
                restaurant_id=f"i-{found.id}",
                name=row["name"],
                price=row["price"],
                time_limit_minutes=row["minutes"],
                includes=[TierInclusion(cut=c, limit=n) for c, n in included.items()],
                excludes=[c for c in dict.fromkeys(row["excludes"]) if c not in included],
                rules=source.rules,
                styles=source.styles,
                menu_text=source.source,
                last_verified=today,
            )
        )
    return tiers


def label_for_upload(filename: str | None) -> str:
    name = re.sub(r"[^\w .()-]", "", (filename or "").replace("\\", "/").split("/")[-1]).strip()
    return name[:60] or "Menu photo"
