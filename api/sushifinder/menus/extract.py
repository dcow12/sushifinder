"""Menu pages into lines this project is willing to publish without a person.

The reader was built for a person to check its work. Here nobody does, so a line
only counts when the menu itself settles the fish and the style. The rest is
handed to the review queue.
"""

from __future__ import annotations

import hashlib
import io
import re
from dataclasses import dataclass, field

from ..query import normalize
from ..reader import DraftItem, DraftTier, MenuReader, SourceLine
from ..reader.fetch import Page
from ..reader.page import read_page
from ..real.models import PlaceLine, PlacePackage

UNSURE_COUNT = "The menu does not say how many pieces"
NO_PRICE = "No price found"
MARKET = "Market price"
#: Most a single order of nigiri, sashimi or one roll plausibly costs.
MOST = 75.0
PACKAGE_PRICE = (12.0, 120.0)
#: A list of fish without prices needs this many names before it counts as a menu.
MENU_NAMES = 5
#: Cooked mains and sides that carry a fish name.
DISH = re.compile(
    r"\b(?:fried|crispy|tempura|sauce|rice|noodles?|steak|chicken|beef|pork|dinner|lunch|entree|"
    r"skewers?|cakes?|fritters?|dumplings?|shumai|wrap|sandwich|toast|pizza|nachos?|pasta|filet|"
    r"fillet|lettuce|cocktail|spring|egg|wontons?|bisque|croquettes?|kids?|box|special|"
    r"deluxe|assort\w*|pieces of|choice|any|"
    r"party|tray|combination|regular|sampler|sushi and|trio|duo)\b"
)
ROLL = re.compile(r"\b(?:rolls?|maki|futomaki|hosomaki|temaki)\b")


@dataclass
class Doubt:
    text: str
    name: str
    why: str
    url: str


@dataclass
class Extract:
    lines: list[PlaceLine] = field(default_factory=list)
    packages: list[PlacePackage] = field(default_factory=list)
    doubts: list[Doubt] = field(default_factory=list)
    #: Lines of text on all pages. Next to none means the page needs JavaScript.
    text_lines: int = 0


def page_lines(page: Page) -> list[SourceLine]:
    if page.content_type.startswith("application/pdf"):
        return _pdf_lines(page.body)
    if page.content_type.startswith("text/plain"):
        return [SourceLine(row[:300]) for row in page.text.splitlines() if row.strip()]
    return read_page(page.text)[1]


def _pdf_lines(body: bytes) -> list[SourceLine]:
    from pypdf import PdfReader
    from pypdf.errors import PyPdfError

    try:
        pages = PdfReader(io.BytesIO(body)).pages[:12]
        text = "\n".join(p.extract_text(extraction_mode="layout") for p in pages)
    except (PyPdfError, ValueError, KeyError, TypeError, AttributeError):
        return []  # Broken or unusual files are common, and one of them is not worth a crash.
    return [SourceLine(row.strip()[:300]) for row in text.splitlines() if row.strip()]


def extract(place: str, pages: list[Page], reader: MenuReader, today: str) -> Extract:
    result = Extract()
    seen: dict[tuple[str, str, str], PlaceLine] = {}
    for page in pages:
        lines = page_lines(page)
        result.text_lines += len(lines)
        draft = reader.read(lines)
        named = {item.cut for item in draft.items if item.cut}
        for item in draft.items:
            why = _refusal(item, len(named) >= MENU_NAMES)
            if why:
                if item.cut and item.price and why != "dish":
                    result.doubts.append(Doubt(item.source[:200], item.name, why, page.url))
                continue
            line = _line(place, item, page.url, today)
            key = (line.cut, line.style, normalize(line.name))
            before = seen.get(key)
            # The same dish on a second page: keep the one that says more.
            if before is None or (before.price is None and line.price is not None):
                seen[key] = line
        for tier in draft.tiers:
            package = _package(place, tier, page.url, today)
            if package and package.id not in {p.id for p in result.packages}:
                result.packages.append(package)
    result.lines = list(seen.values())
    return result


def _refusal(item: DraftItem, menu: bool) -> str | None:
    """Why a line is not published. "dish" means it is simply not sushi."""
    plain = normalize(item.name)
    if not item.cut or DISH.search(plain) or len(plain.split()) > 7:
        return "dish"
    if item.style in ("roll", "handroll") and not ROLL.search(plain):
        return "dish"
    if not item.style_stated:
        return "The menu does not say if it is nigiri, sashimi or a roll"
    serious = [i for i in item.issues if i not in (UNSURE_COUNT, NO_PRICE, MARKET)]
    if serious:
        return serious[0]
    if item.price is None:
        return None if menu and len(plain.split()) <= 5 else "dish"
    if item.price > MOST:
        return "The price is unusually high"
    return None


def _id(*parts: str) -> str:
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:12]


def _line(place: str, item: DraftItem, url: str, today: str) -> PlaceLine:
    assert item.cut
    return PlaceLine(
        id=_id(place, item.cut, item.style, normalize(item.name)),
        place=place,
        cut=item.cut,
        name=item.name,
        style=item.style,
        price=item.price,
        pieces=item.pieces if item.pieces_stated else None,
        menu_text=item.source[:240],
        url=url,
        read_on=today,
        first_seen=today,
        seasonal=item.seasonal,
        preparation=item.preparation,
        ingredients=item.ingredients,
    )


def _package(place: str, tier: DraftTier, url: str, today: str) -> PlacePackage | None:
    if tier.price is None or not PACKAGE_PRICE[0] <= tier.price <= PACKAGE_PRICE[1]:
        return None
    if tier.issues and not tier.keep:
        return None
    plain = normalize(f"{tier.name} {tier.source}")
    meal = next((m for m in ("lunch", "dinner") if m in plain), None)
    return PlacePackage(
        id=_id(place, "package", normalize(tier.name), str(tier.price)),
        place=place,
        name=tier.name,
        price=tier.price,
        time_limit_minutes=tier.minutes,
        meal=meal if not ("lunch" in plain and "dinner" in plain) else None,
        includes=[i.cut for i in tier.includes],
        excludes=tier.excludes,
        menu_text=tier.source[:400],
        url=url,
        read_on=today,
        first_seen=today,
    )
