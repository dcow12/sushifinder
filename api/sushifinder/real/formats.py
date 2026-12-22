"""How a restaurant sells its sushi, and corrections to its web address.

These facts are researched one restaurant at a time and live in formats.jsonl, a
file of their own, because the imports write places.jsonl and menus.jsonl again.

All you can eat and by the piece are two separate claims. A page that proves one
says nothing about the other, so the other stays unknown until a page settles it.
"""

from __future__ import annotations

from pathlib import Path
from urllib.parse import urlsplit

from .models import Formats, Place, PlaceMenu

FILE = "formats.jsonl"


def read_formats(folder: Path) -> list[Formats]:
    path = folder / FILE
    if not path.exists():
        return []
    rows = path.read_text(encoding="utf-8").splitlines()
    return [Formats.model_validate_json(row) for row in rows]


def host(url: str | None) -> str:
    return (urlsplit(url or "").hostname or "").removeprefix("www.")


def corrected(place: Place, found: Formats | None) -> Place:
    """The place with its researched facts, and with the web address they settled on."""
    if not found:
        return place
    changes: dict[str, object] = {"formats": found}
    if found.site:
        changes |= {"website": found.site.url, "menu_url": None}
    return place.model_copy(update=changes)


def still_its_menu(place: Place, found: Formats | None, menu: PlaceMenu | None) -> bool:
    """Whether a menu that was read before still belongs to the corrected address."""
    if not menu or not found or not found.site:
        return True
    return found.site.url is not None and any(
        host(url) == host(found.site.url) for url in menu.urls
    )
