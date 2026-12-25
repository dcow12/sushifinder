"""Menu pages into lines this project is willing to publish without a person.

The reader was built for a person to check its work. Here nobody does, so a line
only counts when the menu itself settles the fish and the style. The rest is
handed to the review queue.
"""

from __future__ import annotations

import hashlib
import io
import re
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from itertools import pairwise

from ..query import normalize
from ..reader import DraftItem, MenuReader, SourceLine
from ..reader.fetch import Page
from ..reader.page import read_page
from ..real.models import PackageNote, Place, PlaceLine, PlacePackage
from .ayce import Offer, read_offers, sashimi_extra, sold_at, weekday_lunch

#: An approximate portion cannot justify an exact per-piece price.
APPROX_COUNT = re.compile(
    r"(?:[~≈]|\b(?:about|approximately|approx\.?))\s*\d{1,2}\s*(?:pcs?|pieces?|slices?)\b",
    re.I,
)

UNSURE_COUNT = "The menu does not say how many pieces"
NO_PRICE = "No price found"
MARKET = "Market price"
CRAB_CONFLICT = "The description names imitation crab; confirm the item"
#: Most a single order of nigiri, sashimi or one roll plausibly costs.
MOST = 75.0
#: Above this, a price without a piece count is more often a dish number or calories.
MOST_UNCOUNTED = {"nigiri": 28.0, "sashimi": 42.0, "roll": 36.0, "handroll": 20.0}
#: Below this it is a count: "1 Tuna Roll, 5 pieces of nigiri".
LEAST = 1.5
#: Without a dollar sign or cents, a number this high is rarely a price for one order.
MOST_BARE = 25.0
#: A list of fish without prices needs this many names before it counts as a menu.
MENU_NAMES = 5
#: Cooked mains and sides that carry a fish name.
DISH = re.compile(
    r"\b(?:fried|crispy|tempura|sauce|rice|noodles?|steak|chicken|beef|pork|dinner|lunch|entree|"
    r"skewers?|cakes?|fritters?|dumplings?|shumai|wrap|sandwich|toast|pizza|nachos?|pasta|filet|"
    r"fillet|lettuce|cocktail|spring|egg|wontons?|bisque|croquettes?|kids?|box|special|"
    r"deluxe|assort\w*|pieces of|choice|any|"
    r"party|tray|combination|combo|regular|sampler|sushi and|trio|duo|hibachi|"
    r"teriyaki|lovers?|love|"
    r"boat|platter|bowl|don|donburi|chirashi|vegetables?|salad|soup|tartare|ceviche|poke|tacos?|"
    r"burger|katsu|set|jumbo|omakase|flight|tasting|"
    r"bacon|carpaccio|rangoons?|legs?|tails?|one item|soft shell crab app\w*)\b"
)
#: Two counts in one line describe a plate: "8 pcs nigiri, 15 pcs sashimi", "Tuna (3), Salmon (2)".
#: Names of rolls too, so these only rule out nigiri and sashimi.
KITCHEN = re.compile(
    r"\b(?:gyozas?|yakisoba|shioyaki|deopbap|gohan|volcano|baked|sundae|tower|necks?|jaw|veggies?|"
    r"mushrooms?|sunomono|glazed|diner|cup|flakes|tartar|minor|rol|yaki|icon|\d+ ?oz)\b"
)
#: A legend such as "Eggs / Sesame / Soy", not a dish.
ALLERGEN = r"(?:eggs?|sesame|fish|(?:crustacean )?shellfish|soy(?:beans?)?|wheat|milk|dairy|"
ALLERGEN += r"(?:pea|tree )?nuts?|gluten|mollus[ck]s?)(?: icon)?"
ALLERGENS = re.compile(rf"^\s*{ALLERGEN} / {ALLERGEN}\b", re.I)
#: The line under "Ika Geso" says "Fried Calamari Legs".
FRIED = re.compile(r"^[^/]*/ (?:deep[- ])?fried\b(?!.*\b(?:roll|rice|tofu)\b)", re.I)
PLATE = re.compile(
    r"\b\d{1,2} ?(?:pcs?|pieces?|nigiri|sashimi)\b.*"
    r"\b\d{1,2} ?(?:pcs?|pieces?|nigiri|sashimi|\w+ (?:\w+ )?rolls?)\b"
    r"|^\d{1,2} \w+ (?:\w+ )?roll, \d"
    r"|\brolls?, ?\d{1,2} ?(?:pcs?|pieces?)\b"
    r"|\brolls?, (?:\d{1,2} )?(?:\w+ ){1,4}rolls?\b"
    r"|\(\d{1,2}\).*\(\d{1,2}\)",
    re.I,
)
#: "California Roll (No Masago)" and "Duo combination: select any two".
NOT_IT = re.compile(
    r"\b(?:no|without|w/o) \w+|"
    r"\b(?:select|choose|pick) \w+|\bsummer rolls?\b|\bcombination\b|\bwhite toro\b",
    re.I,
)
#: Said about the dish itself, which "chef's special sauce" and a "Specials" heading are not.
SEASONAL = re.compile(
    r"\b(?:seasonal|in season|limited(?: quantity| time)?|market fresh|this (?:week|month)|"
    r"(?:winter|spring|summer|autumn|fall) (?:special|only))\b",
    re.I,
)
#: "Order sashimi-grade Bluefin, never frozen" sells, it does not list.
PITCH = re.compile(r"^\W*(?:order|try|enjoy|discover|visit|join)\b", re.I)
CALORIES = re.compile(r"\b\d+ ?cal\b", re.I)
#: "10. SEA SCALLOP", "104) Crab" and "A5) Cucumber Roll": the number of the dish.
ORDINAL = re.compile(r"^\W{0,3}[A-Z]?\d{1,3}\s*[.):]\s*(?=[^\d\s])")
#: "R Tuna", "C Eel", "V Cucumber Roll": raw, cooked, vegetable.
MARK = re.compile(r"^([A-Z])\s+(?=[A-Z][a-z])")
BARE_NUMBER = re.compile(r"^(\d{1,3})\s+(?=[A-Z])")
#: A number with a line to itself: the number of the dish below it, or the price of the one above.
LONE_NUMBER = re.compile(r"^\d{1,3}$")
PRICE_ONLY = re.compile(r"^\$?\s*\d{1,3}(?:\.\d{1,2})?$")
GLUED = re.compile(r"^(\$?\d{1,3}(?:\.\d{2})?)(?=[A-Z*])")
STUCK = re.compile(r"(?<=[A-Za-z)])(\$?\d{1,3}\.\d{2})(?!\d)")

#: "7 pieces of nigiri with tuna roll", once the count is taken off.
PART_OF = re.compile(r"^of\b.*\b(?:rolls?|sushi|nigiri|sashimi)\b")
#: "Sushi Appetizer (Tuna, Tai, Shrimp)" is one price for all of them together.
MIXED = re.compile(r"^(?:\d+ )?(?:sushi|sashimi) appetizers?\b")
#: What is left at the ends of a name when a menu breaks its lines.
#: Never on rice, whatever the heading offers.
SLICED = re.compile(r"\b(?:tatak[iy]|usuzukuri|carpaccio|crudo|jalape\w*|slice[sd]?)\b")
SUSHI_ONLY = re.compile(r"\bsushi only\b", re.I)
LOOSE_ENDS = re.compile(
    r"^of\s+|\s+only(?:/\s*sushi only)?$|(?:\s+(?:with|and|or|of|&|topped)|[\s,&])+$", re.I
)
#: What an ordering page adds to every heading and dish while the kitchen is closed.
NOTICE = re.compile(r"\s*\(?\bordering opens at \d{1,2}(?::\d{2})? ?[ap]m\b\)?", re.I)
DASH = re.compile(r"\s[–—-]\s")
ROLL = re.compile(r"\b(?:rolls?|maki|futomaki|hosomaki|temaki)\b")


@dataclass
class Doubt:
    text: str
    name: str
    why: str
    url: str
    #: What the reader took it for, so that a person only has to say yes.
    cut: str | None = None
    price: float | None = None
    pieces: int | None = None


@dataclass
class Extract:
    lines: list[PlaceLine] = field(default_factory=list)
    packages: list[PlacePackage] = field(default_factory=list)
    doubts: list[Doubt] = field(default_factory=list)
    #: Lines of text on all pages. Next to none means the page needs JavaScript.
    text_lines: int = 0


def page_lines(page: Page) -> list[SourceLine]:
    lines = [
        line._replace(text=text)
        for line in _raw_lines(page)
        for text in _price_first(ORDINAL.sub("", NOTICE.sub("", line.text)))
        if text.strip()
    ]
    if _numbered([line.text for line in lines]):
        lines = [line._replace(text=BARE_NUMBER.sub("", line.text)) for line in lines]
    if _counts_dishes([int(x.text) for x in lines if LONE_NUMBER.match(x.text)]):
        lines = [line for line in lines if not LONE_NUMBER.match(line.text)]
    marks = [m.group(1) for line in lines if (m := MARK.match(line.text))]
    if len(marks) >= 12 and len(set(marks)) >= 3:
        lines = [line._replace(text=MARK.sub("", line.text)) for line in lines]
    return lines


def _price_first(row: str) -> list[str]:
    """Dishes with their price behind them: "5.95 Tuna Roll7.95 Eel Roll" is a 5.95 tuna roll."""
    row = STUCK.sub(r" \1", row)
    start = re.sub(r"^\([^)]*\)\s*", "", row)
    parts = re.split(r"(?:^|\s)\$?(\d{1,3}\.\d{2})(?=\s+[A-Z])", start)
    if parts[0].strip() or len(parts) < 5 or re.search(r"\d\.\d{2}\W*$", start):
        return [row]
    return [
        f"{name.strip()}  {price}" for price, name in zip(parts[1::2], parts[2::2], strict=True)
    ]


def _numbered(texts: list[str]) -> bool:
    """Whether dishes carry menu numbers without a dot: "19 Salmon Roll", "20 Tuna Roll"."""
    found = [int(m.group(1)) for text in texts if (m := BARE_NUMBER.match(text))]
    # Numbers of dishes hardly repeat and leave few gaps. Counts of pieces do the opposite.
    several = len(set(found))
    return several >= 8 and several >= 0.8 * len(found) and max(found) <= 1.5 * several


def _counts_dishes(numbers: list[int]) -> bool:
    """Whether numbers on lines of their own count the dishes: 45, 46, 47. Prices go up and down."""
    steps = [after - before for before, after in pairwise(numbers)]
    return len(numbers) >= 12 and sum(1 <= step <= 3 for step in steps) >= 0.7 * len(steps)


def _raw_lines(page: Page) -> list[SourceLine]:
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
    return [SourceLine(part[:300]) for row in text.splitlines() for part in split_columns(row)]


def split_columns(row: str) -> list[str]:
    """A printed row can hold two columns: "Eel Roll   7   Spicy Salmon Roll   8"."""
    parts: list[str] = []
    for cell in re.split(r"\s{3,}", row.strip()):
        glued = GLUED.match(cell)
        pieces = [glued.group(1), cell[glued.end() :]] if glued else [cell]
        for piece in filter(None, (STUCK.sub(r" \1", p).strip() for p in pieces)):
            if PRICE_ONLY.match(piece) and parts:
                parts[-1] += f"  {piece}"
            else:
                parts.append(piece)
    return parts


def extract(place: Place, pages: list[Page], reader: MenuReader, today: str) -> Extract:
    result = Extract()
    seen: dict[tuple[str, str, str], PlaceLine] = {}
    offers: dict[str | None, PlacePackage] = {}
    read_pages = [(page, page_lines(page)) for page in pages]
    towns = sold_at([line.text for _, lines in read_pages for line in lines])
    for page, lines in read_pages:
        read_on = page.fetched_on or today
        result.text_lines += len(lines)
        draft = reader.read(lines)
        named = {item.cut for item in draft.items if item.cut}
        fish = Counter(source for source, _ in {(i.source, i.cut) for i in draft.items if i.cut})
        ways = [way for item in draft.items for way in _ways(item)]
        for item in ways:
            why = _refusal(item, len(named) >= MENU_NAMES)
            if fish[item.source] > 1 and _one_plate(item):
                why = "One price for several fish, which may be a plate"
            if why:
                if item.cut and why != "dish" and (item.price is not None or why == CRAB_CONFLICT):
                    pieces = item.pieces if item.pieces_stated else None
                    guess = (_tidy(item.name), why, page.url, item.cut, item.price, pieces)
                    result.doubts.append(Doubt(item.source[:200], *guess))
                continue
            item.name = _tidy(item.name)
            if item.style == "sashimi" and SUSHI_ONLY.search(item.source):
                item.style = "nigiri"
            line = _line(place.id, item, page.url, read_on)
            key = (line.cut, line.style, normalize(line.name))
            before = seen.get(key)
            # The same dish on a second page: keep the one that says more.
            if before is None or (before.price is None and line.price is not None):
                seen[key] = line
        read = read_offers([line.text for line in lines], place.name, place.city, towns)
        for offer in read.found:
            offers.setdefault(offer.meal, _package(place.id, offer, page.url, read_on, reader))
        result.doubts += [Doubt(text, "AYCE", why, page.url) for text, why in read.unsure[:2]]
    if len(offers) > 1:
        offers.pop(None, None)
    result.packages = list(offers.values())
    if offers:
        texts = [(page.url, [line.text for line in lines]) for page, lines in read_pages]
        weekdays, extra = _note(texts, weekday_lunch), _note(texts, sashimi_extra)
        for package in result.packages:
            package.sashimi_extra = extra
            package.weekdays_only = weekdays if package.meal == "lunch" else None
    result.lines = list(seen.values())
    return result


def _note(
    pages: list[tuple[str, list[str]]], find: Callable[[list[str]], str | None]
) -> PackageNote | None:
    """What the first page that says it says. Often another page than the one with the price."""
    found = ((find(lines), url) for url, lines in pages)
    return next((PackageNote(text=text, url=url) for text, url in found if text), None)


def _refusal(item: DraftItem, menu: bool) -> str | None:
    """Why a line is not published. "dish" means it is simply not sushi."""
    plain = normalize(item.name)
    if any(p.search(item.source) for p in (PLATE, CALORIES, NOT_IT, PITCH)):
        return "dish"
    if not item.cut or DISH.search(plain) or len(plain.split()) > 7:
        return "dish"
    if ALLERGENS.match(item.source):
        return "dish"
    if PART_OF.search(plain) or MIXED.search(normalize(item.source)):
        return "dish"
    raw = item.style in ("nigiri", "sashimi")
    if (
        raw
        and item.cut == "kani"
        and re.search(r"\b(?:imitation crab|surimi|kanikama)\b", normalize(item.source))
    ):
        return CRAB_CONFLICT
    if raw and (KITCHEN.search(plain) or FRIED.search(item.source)):
        return "dish"
    if raw and DASH.search(item.source) and not DASH.search(item.name) and DISH.search(item.source):
        return "dish"  # The part after the dash says it is one: "Unagi – eel over rice".
    if item.style in ("roll", "handroll") and not ROLL.search(plain):
        return "dish"
    if not item.style_stated:
        return "The menu does not say if it is nigiri, sashimi or a roll"
    serious = [i for i in item.issues if i not in (UNSURE_COUNT, NO_PRICE, MARKET)]
    if serious:
        return serious[0]
    if item.price is None:
        return None if menu and len(plain.split()) <= 5 else "dish"
    pieces = item.pieces if item.pieces_stated else None
    if item.price < LEAST or (pieces and item.price / pieces < 0.75):
        return "The price is unusually low"
    if item.price > (MOST if pieces else MOST_UNCOUNTED[item.style]):
        return "The price is unusually high"
    if "$" not in item.source and item.price > MOST_BARE and not item.price % 1:
        return "The number may not be a price"
    return None


def line_id(*parts: str) -> str:
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:12]


def _ways(item: DraftItem) -> list[DraftItem]:
    """One line for each way a dish is sold: "Salmon 6" under "Sushi or Sashimi" is two."""
    if item.also and DISH.search(normalize(item.name)) and not DISH.search(normalize(item.also)):
        item = item.model_copy(update={"name": item.also})  # "Egg" alone could be any dish.
    if item.either and SLICED.search(normalize(item.name)):
        return [item.model_copy(update={"style": "sashimi"})]
    others = [
        item.model_copy(
            update={"style": style, "pieces": pieces or 1, "pieces_stated": bool(pieces)}
        )
        for style, pieces in item.either
    ]
    return [item, *others]


def _one_plate(item: DraftItem) -> bool:
    """ "Tuna, Salmon, Shrimp, White Fish 18" is one plate unless the menu says "each"."""
    amounts = re.findall(r"\d{1,3}(?:\.\d{2})?(?!\d)", item.source)
    return (item.price or 0) >= 10 and len(amounts) == 1 and "each" not in item.source.lower()


def _tidy(name: str) -> str:
    name = re.sub(r"\s*\bmenu item$|^ssm\s+", "", name, flags=re.I)
    name = re.sub(r"\s+", " ", LOOSE_ENDS.sub("", name))
    return name[:1].upper() + name[1:]


def _line(place: str, item: DraftItem, url: str, today: str) -> PlaceLine:
    assert item.cut
    # "1 pc" of a roll is the whole roll, not a slice of it.
    whole = item.style == "roll" and item.pieces == 1
    return PlaceLine(
        id=line_id(place, item.cut, item.style, normalize(item.name)),
        place=place,
        cut=item.cut,
        name=item.name,
        style=item.style,
        price=item.price,
        pieces=(
            item.pieces
            if item.pieces_stated and not whole and not APPROX_COUNT.search(item.source)
            else None
        ),
        menu_text=item.source[:240],
        url=url,
        read_on=today,
        first_seen=today,
        seasonal=bool(SEASONAL.search(item.source)),
        preparation=item.preparation,
        ingredients=item.ingredients,
    )


def _package(place: str, offer: Offer, url: str, today: str, reader: MenuReader) -> PlacePackage:
    proof = reader.allowances(offer.text)
    return PlacePackage(
        id=line_id(place, "package", offer.meal or ""),
        place=place,
        name=f"{offer.meal.title()} AYCE" if offer.meal else "AYCE",
        price=offer.price,
        time_limit_minutes=offer.minutes,
        meal=offer.meal,
        includes=list(proof),
        allowances=proof,
        menu_text=offer.text,
        url=url,
        read_on=today,
        first_seen=today,
    )
