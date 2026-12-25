"""Reads dishes out of lines of menu text.

Menus are messy but follow habits: a heading sets the style and piece count, a
price ends a dish, and a description sits under its dish. The rules below follow
those habits, and everything uncertain becomes an issue for the person who
reviews the draft.
"""

from __future__ import annotations

import difflib
import re
from collections.abc import Iterable
from dataclasses import dataclass, field, replace

from ..ontology import Ontology
from ..query import normalize
from ..schemas import Style
from .draft import Draft, DraftItem, SourceLine, extend
from .packages import (
    AYCE_WORDS,
    BUILDS_ON,
    TIERS,
    Block,
    PackageReader,
    has_price,
    is_about_package,
    is_only_tier,
    names_tier,
    rejoin,
    starts_tier,
)
from .vocabulary import (
    CLOCK,
    EXTRA,
    FOREIGN_MONEY,
    NOISE,
    NOT_SUSHI,
    OTHER_SECTIONS,
    PER_PERSON,
    SEASONAL,
    read_ingredients,
    read_preparation,
)

#: More than a person wants to check at once. A page that lists its lunch, dinner and take-out
#: menus one after the other is longer, and is read to the end when nobody has to.
MAX_ITEMS = 150
MAX_SETTLED = 600
#: How many lines further down "all you can eat" still explains a package name.
NEAR = 12
LOW_SCORE = 0.86

STYLE_WORDS: list[tuple[re.Pattern[str], Style]] = [
    (re.compile(r"\b(?:hand ?rolls?|temaki)\b"), "handroll"),
    (re.compile(r"\b(?:rolls?|maki|makimono|hosomaki|futomaki)\b"), "roll"),
    (re.compile(r"\bsashimi\b"), "sashimi"),
    (re.compile(r"\b(?:nigiri|gunkan|sushi by the piece|by the piece|a la carte)\b"), "nigiri"),
]
#: "Jalapeno Tuna" under "Tuna" is another dish.
FLAVORED = re.compile(r"\b(?:jalapenos?|garlic|truffle|yuzu|miso|ponzu|onions?|spicy|cheese)\b")
#: What a line with a vaguer name can describe.
VAGUER = {
    "bluefin-any": ("akami", "maguro", "chutoro", "otoro"),
    "toro-any": ("chutoro", "otoro"),
}
#: "108 pcs (Nigiri, Sashimi & 6 Rolls)" says nothing about the dishes after it.
PLATTER = re.compile(
    r"\b(?:comb(?:os?|inations?)?|platters?|boats?|party|assort\w*|sets?|entrees?|deluxe|dinners?|"
    r"lunch(?:es)?|bowls?|box(?:es)?|bed|over|\d{2,}\s?(?:pcs?|pieces?))\b"
)
#: "Available as nigiri or sashimi" describes the dish above it.
ABOUT_ONE = re.compile(r"\b(?:available|served?|form|choice|choose|between|comes?|atop|with)\b")
HEADING_WORDS = re.compile(
    r"\b(?:nigiri|gunkan|sashimi|sushi|hand ?rolls?|temaki|rolls?|maki|makimono|hosomaki|bar|menu|"
    r"and|our|the|classic|signature|specials?|chef s|today s|seasonal|winter|spring|summer|autumn|"
    r"a la carte|by the piece|per order|order|orders|selection|from|fish|raw|pieces?|pcs?|slices?|"
    r"each|of|per|in|items?|dish|names?|prices?|season|market|weekly|daily|limited|or|a|for|"
    r"\d+(?:pcs?)?)\b"
)

NUMBERS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "a pair of": 2}
COUNT_WORD = r"(?:pcs?|pc\.|pieces?|pz|slices?|kan|cuts?)"
PIECES = [
    re.compile(rf"\(?\s*(?<![\d.$])(\d{{1,2}})\s*-?\s*{COUNT_WORD}(?![a-z])\.?\s*\)?", re.I),
    re.compile(r"(?<![\d.$])\b(\d{1,2})\s+for(?=\s+\$?\s*\d)", re.I),
    re.compile(r"\(\s*x?\s*(\d{1,2})\s*x?\s*\)"),
    re.compile(r"(?<![\w.$])x\s?(\d{1,2})\b", re.I),
    re.compile(rf"\b({'|'.join(NUMBERS)})\s+{COUNT_WORD}\b", re.I),
]
AMOUNT = r"\$?\s?\d{1,3}(?:[.,]\d{1,2})?"
#: "1pc 12 / 2pc 22" and "$12 (1 pc) / $22 (2 pc)": one dish in several sizes.
SIZES = [
    re.compile(
        rf"(?<![\d.$])(?P<count>\d{{1,2}})\s*{COUNT_WORD}\s*[:–-]?\s*(?P<price>{AMOUNT})(?![\d.,])",
        re.I,
    ),
    re.compile(
        rf"(?<![\d.,])(?P<price>{AMOUNT})\s*[/(]?\s*(?P<count>\d{{1,2}})\s*{COUNT_WORD}(?![a-z])\)?",
        re.I,
    ),
]
#: A line with nothing but how many pieces come with one order.
COUNTED = re.compile(rf"\W*\d{{1,2}}\s*{COUNT_WORD}\s*(?:per|an|/)\s*order\W*", re.I)
EXCEPT = re.compile(r"\(\s*except\b[^)]{0,80}\)", re.I)
EACH = re.compile(r"(?:/\s*|\bper\s+|\ba\s+|\b)(?:each|ea|piece|pc)\b\.?", re.I)
PRICE = re.compile(
    r"(?<![\w.,/:-])(\$\s?)?(\d{1,3}(?:[.,]\d{1,2})?)(?![\w:%]|[.,]\d|\s*(?:min|%|oz))"
)
MARKET_PRICE = re.compile(r"\b(?:m\.?p\.?|market price|ask)\s*$", re.I)
PRICE_RANGE = (1.0, 400.0)
A_LA_CARTE = re.compile(r"(?:the )?(?:a la carte|by the piece)(?: menu| nigiri| sushi)?")


@dataclass
class _Price:
    value: float
    start: int
    end: int
    marked: bool


@dataclass
class _Section:
    style: Style | None = None
    pieces: int | None = None
    seasonal: bool = False
    #: False inside drinks, desserts and the like.
    sushi: bool = True
    #: One (style, pieces) per price column, when the heading names several.
    columns: list[tuple[Style, int | None]] = field(default_factory=list)
    #: Nigiri and sashimi with their piece counts, when one price stands for either.
    either: list[tuple[Style, int | None]] = field(default_factory=list)
    #: Fish the heading exempts from its count: "(except ikura)".
    apart: set[str] = field(default_factory=set)
    #: No dish has followed the last heading yet.
    fresh: bool = False
    #: The lines of the all-you-can-eat package that is being described.
    package: Block | None = None
    #: How many separate places on the menu described packages so far.
    packages: int = 0


def _either(text: str) -> list[tuple[Style, int | None]]:
    """The piece counts of "Sushi (1 pc) or Sashimi (2 pcs)", or nothing for one style."""
    kinds: list[tuple[Style, str]] = [
        ("nigiri", r"\b(?:sushi|nigiri)\b"),
        ("sashimi", r"\bsashimi\b"),
    ]
    places = [m.start() for _, word in kinds for m in re.finditer(word, text, re.I)]
    if not all(re.search(word, text, re.I) for _, word in kinds):
        return []
    parts = re.split(r"[/|&,]|\bor\b|\band\b", text, flags=re.I)
    counts = [next((p.search(text) for p in PIECES if p.search(text)), None)]
    found: list[tuple[Style, int | None]] = []
    for style, word in kinds:
        own = [_take_pieces(part)[1] for part in parts if re.search(word, part, re.I)]
        found.append((style, next(filter(None, own), None)))
    alone = [count for _, count in found if count]
    if len(alone) == 1 and counts[0]:
        at = counts[0].start()
        if at < min(places) or at > max(places):  # Said once, for both.
            found = [(style, alone[0]) for style, _ in found]
    return found


@dataclass
class _Dish:
    cut: str | None
    options: list[str]
    issues: list[str]
    known: bool


def _tidy(text: str) -> str:
    text = text.replace("，", ",").replace("．", ".").replace("＄", "$").replace("／", "/")
    text = text.replace("Λ", "A")
    # Text recognition often reads a dollar sign as S.
    text = re.sub(r"(?<!\w)[Ss§](?=\d{1,3}\.\d{2}\b)", "$", text)
    text = re.sub(r"[.·•…_‥-]{3,}|(?:\s[.·•_-]){2,}|…", "   ", text)
    # What is left of a dotted line can stick to the price: "Chutoro   .7.50".
    text = re.sub(r"(?<=\s)[.·•_‥-]+\s*(?=\$?\d{1,3}(?:\.\d{1,2})?$)", " ", text.rstrip())
    return text.strip()


def _strip_name(text: str) -> str:
    text = re.sub(r"\(\s*\)", " ", text)
    text = re.sub(r"^\s*\(?\d{1,2}[.)]\s+(?=[A-Za-z])", "", text)
    text = re.sub(r"\s+(?=[,;:])", "", re.sub(r"\s+", " ", text))
    text = text.strip(" ,;:|/-–—*•·.+$€£¥￥")
    if text.count("(") != text.count(")"):
        text = text.replace("(", " ").replace(")", " ").strip()
    if len(text) > 3 and text == text.upper():
        text = text.title().replace("'S", "'s")
    return text[:1].upper() + text[1:80]


def _take_pieces(text: str) -> tuple[str, int | None]:
    """Cut the piece count out of a line, so it is not mistaken for a price."""
    for pattern in PIECES:
        if match := pattern.search(text):
            raw = match[1].lower()
            count = NUMBERS.get(raw) or int(raw)
            if 1 <= count <= 24:
                return text[: match.start()] + "  " + text[match.end() :], count
    if match := EACH.search(text):
        return text[: match.start()] + "  " + text[match.end() :], 1
    return text, None


def _prices(text: str, columns: int = 0) -> list[_Price]:
    found = []
    side_by_side = False
    for match in PRICE.finditer(text):
        value = float(match[2].replace(",", "."))
        marked = bool(match[1]) or bool(re.search(r"[.,]\d", match[2]))
        # "King Salmon   13   Squid   16" is two dishes side by side, each with its price.
        if re.search(r"[A-Za-z]{2}.*\s{3}$", text[: match.start()]):
            if re.match(r"\s{3,}[A-Za-z]{3}", text[match.end() :]):
                marked = side_by_side = True
            elif side_by_side and not text[match.end() :].strip():
                marked = True
        rest = text[match.end() :].strip(" .|/-–—,)")
        # A bare number only counts when nothing but another dish or price follows it.
        followed_by_word = bool(re.match(r"[a-z]", rest))
        if PRICE_RANGE[0] <= value <= PRICE_RANGE[1] and (marked or not followed_by_word):
            found.append(_Price(value, match.start(), match.end(), marked))
    if any(p.marked for p in found) and not 1 < len(found) == columns:
        # "Table 4 ... $12": once real prices are written out, bare numbers are something else.
        bare_last = [p for p in found if p.marked or p is found[-1]]
        found = [p for p in bare_last if p.marked] or bare_last
    return found


class MenuReader:
    def __init__(self, ontology: Ontology, settle: bool = False) -> None:
        """With settle, "Toro" is filed as toro of an unknown cut. Otherwise a person is asked."""
        self._plain = {tuple(g.cuts): g.plain for g in ontology.groups if g.plain and settle}
        self._settle = settle
        names: dict[str, tuple[list[str], str | None]] = {}
        for absent in ontology.absent:
            for alias in absent.aliases:
                names[normalize(alias)] = ([], absent.label)
        for group in ontology.groups:
            for alias in group.aliases:
                names[normalize(alias)] = (group.cuts, None)
        for cut in ontology.cuts:
            if cut.unspecified and not settle:
                continue
            names[normalize(cut.label)] = ([cut.id], None)
            for alias in cut.aliases:
                names[normalize(alias)] = ([cut.id], None)
        self._names = dict(sorted(names.items(), key=lambda n: -len(n[0])))
        self._packages = PackageReader(self._find, self._names)
        self._fuzzy = [n for n, (cuts, _) in names.items() if len(n) >= 5 and cuts]

    def allowances(self, text: str):
        return self._packages.allowances(text)

    def read(self, lines: Iterable[SourceLine]) -> Draft:
        draft = Draft()
        section = _Section()
        blocks: list[Block] = []
        cleaned = [line._replace(text=_tidy(line.text)) for line in lines]
        cleaned = [line for line in cleaned if line.text]
        mentions = [i for i, line in enumerate(cleaned) if AYCE_WORDS.search(line.text)]
        for index, line in enumerate(cleaned):
            following = cleaned[index + 1] if index + 1 < len(cleaned) else None
            # "Regular menu 26" can stand above the words "all you can eat".
            announced = any(index < i <= index + NEAR for i in mentions)
            if following and normalize(line.text) == "sushi" and COUNTED.fullmatch(following.text):
                # "Sushi", and under it "2 pcs per order": one heading on two lines.
                line = line._replace(text=f"{line.text} {following.text}")
                following = cleaned[index + 1] = following._replace(text="")
            if not line.text:
                continue
            if section.package and following:
                text, rest = rejoin(line.text, following.text)
                line, following = line._replace(text=text), following._replace(text=rest)
                cleaned[index + 1] = following
            if not self._package_line(blocks, section, line, announced):
                self._line(draft, section, line, following, first=index == 0)
            if len(draft.items) >= (MAX_SETTLED if self._settle else MAX_ITEMS):
                break
        for index, item in enumerate(draft.items):
            item.id = str(index)
            _finish(item)
        draft.tiers, nothing = self._packages.read(blocks, draft.items)
        draft.skipped += nothing
        return draft

    def _package_line(
        self, blocks: list[Block], section: _Section, line: SourceLine, announced: bool
    ) -> bool:
        """Collect the lines that describe all-you-can-eat packages. False for any other line."""
        text, plain = line.text, normalize(line.text)
        prices = _prices(TIERS.sub(" ", _take_pieces(text)[0]))  # The 1 in "Tier 1" is none.
        current = section.package
        if current and text.startswith("("):
            current.lines.append(line)
            return True
        if current and has_price(text) and not re.search(r"[A-Za-z]", text):
            unpriced = not any(has_price(line.text) for line in current.lines)
            if unpriced:  # The price stands alone under the list.
                current.lines.append(line)
                return True
        opens = AYCE_WORDS.search(plain) and (has_price(text) or len(plain.split()) < 12)
        if current and not has_price(text):  # "Unlimited nigiri" goes on about the same one.
            opens = opens and names_tier(text) and not BUILDS_ON.search(AYCE_WORDS.sub(" ", text))
        if not current and announced and is_only_tier(text):
            opens = True
        if not opens and not current:
            return False
        if opens or (current and starts_tier(text)):
            if not current:
                section.packages += 1
            section.package = Block(section.packages, [line])
            blocks.append(section.package)
            return True
        if NOISE.search(plain) and not is_about_package(text):
            return False
        if A_LA_CARTE.fullmatch(plain):
            section.package = None
            return True
        styles = [style for pattern, style in STYLE_WORDS if pattern.search(plain)]
        if not prices and styles and not self._find(plain):
            kept = replace(section)
            if self._heading(section, text, plain):
                current.styles.append(section.style or styles[0])
                section.package = current
                return True
            section.style = kept.style
        # A person sees the fish in the package. Without one, a dish under "All you can eat" is
        # only known to be on the menu, so it is read like any other.
        named = not prices and self._find(plain) and not self._settle
        belongs = is_about_package(text) or (prices and PER_PERSON.search(plain)) or named
        if not belongs:
            # A dish with its price ends the package. Other words may stand in between.
            section.package = None if prices else current
            return False
        current.lines.append(line)
        return True

    def _line(
        self,
        draft: Draft,
        section: _Section,
        line: SourceLine,
        following: SourceLine | None,
        first: bool,
    ) -> None:
        plain = normalize(line.text)
        without_count, pieces = _take_pieces(line.text)
        prices = _prices(without_count, len(section.columns))
        noise = NOISE.search(plain) or CLOCK.search(line.text) or EXTRA.search(plain)
        if noise or "@" in line.text:
            draft.skipped.append(line.text)
            return

        if not prices:
            if self._heading(section, line.text, plain):
                return
            if first and not self._find(plain):
                draft.title = _strip_name(line.text)
                return
            waiting = bool(draft.items) and draft.items[-1].price is None
            if waiting and MARKET_PRICE.search(line.text) and not self._find(plain):
                last = draft.items[-1]
                last.issues = [i for i in last.issues if i != "No price found"] + ["Market price"]
                return
            if waiting and pieces is None and self._second_name(draft.items[-1], section, plain):
                self._describe(draft.items[-1], line)
                draft.items[-1].also = _strip_name(line.text)
                return
            if draft.items and self._is_description(line.text, plain, following, waiting):
                self._describe(draft.items[-1], line)
                return
            if self._find(plain) and not NOT_SUSHI.search(plain) and section.sushi:
                issue = "Market price" if MARKET_PRICE.search(line.text) else None
                name = MARKET_PRICE.sub("", without_count)
                self._add(draft, section, line, name, [], pieces, issue)
                return
            draft.skipped.append(line.text)
            return

        for pattern in SIZES:
            sizes = list(pattern.finditer(line.text))
            name = line.text[: sizes[0].start()] if len(sizes) > 1 else ""
            if re.search(r"[A-Za-z]{2}", name) and section.sushi:
                for size in sizes:
                    for price in _prices(size["price"]):
                        self._add(draft, section, line, name, [price], int(size["count"]), None)
                return

        # A price alone on its line belongs to the dish above it.
        letters = re.sub(r"[^a-z]", "", normalize(PRICE.sub(" ", without_count)))
        if len(letters) < 3 and draft.items and draft.items[-1].price is None:
            item = draft.items[-1]
            item.price = prices[0].value
            item.source = f"{item.source}  {line.text}"
            extend(item, line)
            if pieces and item.pieces == 0:
                item.pieces = pieces
            item.issues = [i for i in item.issues if i != "No price found"]
            return

        # Each price closes one dish. Two prices in a row are two columns of the same dish.
        start = 0
        groups: list[tuple[str, list[_Price]]] = []
        for price in prices:
            name = without_count[start : price.start]
            if re.search(r"[A-Za-z]{2}", name) or not groups:
                groups.append((name, [price]))
            else:
                groups[-1][1].append(price)
            start = price.end
        tail = without_count[start:]
        if re.search(r"[A-Za-z]{3}", tail):
            groups[-1] = (f"{groups[-1][0]} {tail}", groups[-1][1])
        for name, values in groups:
            if not section.sushi and not self._find(normalize(name)):
                draft.skipped.append(line.text)
                continue
            self._add(draft, section, line, name, values, pieces, None)

    def _heading(self, section: _Section, text: str, plain: str) -> bool:
        """A line with nothing but section words changes what the next lines mean."""
        apart: set[str] = set()
        if exempt := EXCEPT.search(text):
            apart = {c for _, n in self._find(normalize(exempt[0])) for c in self._names[n][0]}
            text = EXCEPT.sub(" ", text)
            plain = normalize(text)
        if self._find(plain):
            return False
        words = re.sub(r"[^a-z0-9 ]", " ", plain)
        styles = [(m.start(), s) for p, s in STYLE_WORDS for m in p.finditer(words)]
        # "Hand rolls" also contains "rolls".
        styles = sorted({start: s for start, s in sorted(styles, reverse=True)}.items())
        if any(s == "handroll" for _, s in styles):
            styles = [(at, s) for at, s in styles if s != "roll"] if "hand" in words else styles
        if OTHER_SECTIONS.search(words) and len(words.split()) <= 4:
            section.sushi, section.style, section.columns = False, None, []
            section.either = []
            return True
        left_over = HEADING_WORDS.sub(" ", words).split()
        if not styles and not left_over and _take_pieces(text)[1] and "sushi" in words.split():
            styles = [(0, "nigiri")]  # "Sushi (2 pieces per order)". A plain "Sushi" can be all.
        count = _take_pieces(text)[1]
        if section.fresh and section.style and not styles and not left_over and count:
            if section.either and section.pieces:
                # "Nigiri / Sashimi", then "2 pieces", then "3 pieces": in the same order.
                section.either[1] = (section.either[1][0], count)
                return True
            section.pieces = count  # "2 pieces per order" under the heading.
            section.either = [(style, count) for style, _ in section.either]
            return True
        either = _either(text)
        if either and ABOUT_ONE.search(words):
            return False
        with_rolls = any(style not in ("nigiri", "sashimi") for _, style in styles)
        if either and (with_rolls or PLATTER.search(words)):
            section.style, section.pieces, section.columns, section.either = None, None, [], []
            return True
        if len(left_over) > 1 or not (styles or SEASONAL.search(words)):
            return False
        before = (section.style, section.pieces) if section.fresh else None
        section.fresh = True
        section.apart = apart
        section.sushi = True
        section.seasonal = bool(SEASONAL.search(words))
        section.columns = []
        section.either = either
        if styles:
            section.style = styles[0][1]
            section.pieces = _take_pieces(text)[1]
            if section.either:
                section.style, section.pieces = section.either[0]
            elif (
                before
                and (before[0], section.style) == ("nigiri", "sashimi")
                and before[1] in (1, 2, 3)
                and section.pieces in (1, 2, 3, 4)
            ):
                # "Sushi: 2 pcs per order", and on the next line "Sashimi: 3 pcs per order".
                section.either = [("nigiri", before[1]), ("sashimi", section.pieces)]
                section.style, section.pieces = section.either[0]
            if len(styles) > 1:
                parts = re.split(r"[/|&]|\band\b|\s{3,}", text, flags=re.I)
                if sum(self._style(normalize(p)) is not None for p in parts) < len(styles):
                    # A table header without marks between its columns.
                    parts = re.split(
                        r"(?i)\s+(?=(?:nigiri|sashimi|rolls?|maki|hand ?rolls?)\b)", text
                    )
                for part in parts:
                    style = self._style(normalize(part))
                    if style:
                        section.columns.append((style, _take_pieces(part)[1]))
        return True

    @staticmethod
    def _style(plain: str) -> Style | None:
        return next((style for pattern, style in STYLE_WORDS if pattern.search(plain)), None)

    def _second_name(self, item: DraftItem, section: _Section, plain: str) -> bool:
        """ "Eel", and on the next line "Unagi": one dish, whose price comes after both."""
        alone = " / " not in item.source and item.style in ("nigiri", "sashimi")
        if not alone or not item.cut or not self._find(plain):
            return False
        if self._style(plain) or self._style(normalize(item.name)):
            return False
        if FLAVORED.search(plain) or read_preparation(plain) not in (None, item.preparation):
            return False
        cut = self._dish(plain, section).cut
        if cut == item.cut:
            return True
        # "Akami", and under it "Lean bluefin tuna".
        return item.cut in VAGUER.get(cut or "", ()) and len(plain.split()) > 2

    def _is_description(
        self, text: str, plain: str, following: SourceLine | None, waiting: bool
    ) -> bool:
        if waiting and not self._find(plain) and len(plain.split()) > 2:
            return True  # The dish above has no price yet, so this still belongs to it.
        if following and not re.search(r"[A-Za-z]{2}", following.text) and _prices(following.text):
            return False
        if text[:1].islower() or text[:1] in "(*" or re.match(r"(?i)(?:with|served)\b", text):
            return True
        describes = read_ingredients(plain) or read_preparation(plain)
        return bool(describes) and ("," in text or not self._find(plain))

    def _describe(self, item: DraftItem, line: SourceLine) -> None:
        plain = normalize(line.text)
        item.source = f"{item.source} / {line.text}"
        extend(item, line)
        item.preparation = item.preparation or read_preparation(plain)
        item.ingredients += [i for i in read_ingredients(plain) if i not in item.ingredients]
        item.seasonal = item.seasonal or bool(SEASONAL.search(plain))

    def _add(
        self,
        draft: Draft,
        section: _Section,
        line: SourceLine,
        name: str,
        prices: list[_Price],
        pieces: int | None,
        issue: str | None,
    ) -> None:
        if prices and (several := self._one_price_for_all(name)):
            for part in several:
                self._add(draft, section, line, part, prices, pieces, issue)
            return
        head, *rest = re.split(r"\s+[–—-]\s+", name, maxsplit=1)
        if rest and len(rest[0].split()) > 2 and self._find(normalize(head)):
            name = head  # "Tuna Sashimi – small portion of fresh tuna".
        plain = normalize(name)
        dish = self._dish(plain, section)
        columns = section.columns if len(prices) > 1 else []
        section.fresh = False
        exempt = dish.cut in section.apart
        either = (
            []
            if columns or self._style(plain)
            else [
                (style, pieces or (None if exempt else count))
                for style, count in section.either[1:]
            ]
        )
        for index, price in enumerate(prices or [None]):
            own = self._style(plain)
            style, default_pieces = own or section.style or "nigiri", section.pieces
            if exempt:
                default_pieces = None
            if own and own != section.style:  # A roll among nigiri has no count from there.
                default_pieces = dict(section.either).get(own)
            if index < len(columns) and not self._style(plain):
                style, default_pieces = columns[index]
            elif index > 0:
                continue
            issues = [*dish.issues]
            if not section.sushi:
                issues.append("Listed under another kind of food")
            if price is None:
                issues.append(issue or "No price found")
            if line.score < LOW_SCORE:
                issues.append("This line was hard to read")
            foreign = FOREIGN_MONEY.search(line.text) is not None
            if foreign:
                issues.append("The price is not in dollars")
            label = _strip_name(name) or _strip_name(line.text)
            if columns and not self._style(plain):
                label = f"{label} {style}"
            draft.items.append(
                DraftItem(
                    id="",
                    source=line.text,
                    box=line.box,
                    drop=line.drop,
                    name=label,
                    cut=dish.cut,
                    options=dish.options,
                    style=style,
                    style_stated=bool(self._style(plain) or section.style or columns),
                    either=either,
                    price=price.value if price else None,
                    pieces=pieces or default_pieces or 0,
                    preparation=read_preparation(plain),
                    ingredients=read_ingredients(plain),
                    seasonal=section.seasonal or bool(SEASONAL.search(normalize(line.text))),
                    issues=issues,
                    keep=dish.known and section.sushi and not foreign,
                )
            )

    def _one_price_for_all(self, name: str) -> list[str]:
        """The fish in "Tuna, salmon, yellowtail $4 each", when they really are different ones."""
        parts = [p for p in re.split(r",|/|\band\b|&", name) if re.search(r"[A-Za-z]{2}", p)]
        if "," not in name or len(parts) < 2 or any(len(p.split()) > 3 for p in parts):
            return []
        cuts = [{c for _, n in self._find(normalize(p)) for c in self._names[n][0]} for p in parts]
        apart = all(not a & b for i, a in enumerate(cuts) for b in cuts[i + 1 :])
        return parts if all(cuts) and apart else []

    def _find(self, plain: str) -> list[tuple[int, str]]:
        """Every known name in the text with its position, longest first and not overlapping."""
        text, found = f" {plain} ", []
        for name in self._names:
            at = text.find(f" {name} ")
            if at != -1:
                text = f"{text[: at + 1]}{'|' * len(name)}{text[at + 1 + len(name) :]}"
                found.append((at, name))
        return sorted(found)

    def _dish(self, plain: str, section: _Section) -> _Dish:
        if NOT_SUSHI.search(plain):
            return _Dish(None, [], ["Looks like a dish, not a piece of sushi"], False)
        found = self._find(plain)
        issues: list[str] = []
        if not found and re.search(r"\b(?:sake|syake)\b", plain):
            if section.style in ("nigiri", "sashimi") and section.sushi:
                return _Dish("salmon", ["salmon"], ["Sake can also be rice wine"], True)
            return _Dish(None, ["salmon"], ["Could be salmon or rice wine"], False)
        if not found and (close := self._closest(plain)):
            read, name = close
            found = [(0, name)]
            issues.append(f"“{read}” was read as {name}")
        elif found and (close := self._misread(plain, found[0][1])):
            read, name = close
            found[0] = (found[0][0], name)
            issues.append(f"“{read}” was read as {name}")
        if not found:
            return _Dish(None, [], ["Not a fish on the craving map"], False)

        cuts, missing = self._names[found[0][1]]
        if missing and len(found) > 1:
            cuts, missing = self._names[found[1][1]]
        if missing:
            return _Dish(None, [], [f"{missing} is not on the craving map"], False)
        # "Bluefin" narrows a group like "toro" instead of naming another fish.
        specific = [c for _, n in found if (c := self._names[n][0])]
        cuts = min(specific, key=len)
        overlap = [c for c in cuts if all(c in other for other in specific)]
        if not overlap and len({c for group in specific for c in group}) > 1:
            issues.append("Names more than one fish")
        options = overlap or cuts
        plain_cuts = [self._plain.get(tuple(c)) for c in sorted(specific, key=len)]
        if len(options) > 1 and (filed := next((p for p in plain_cuts if p in options), None)):
            options = [filed]
        if len(options) > 1:
            issues.append("Could be more than one cut")
        return _Dish(options[0], options, issues, True)

    def _misread(self, plain: str, name: str) -> tuple[str, str] | None:
        """A longer name with one letter wrong: "iorse mackerel" is not plain mackerel."""
        words, short = plain.split(), name.split()
        for longer in self._fuzzy:
            parts = longer.split()
            if len(parts) != len(short) + 1 or short not in (parts[1:], parts[:-1]):
                continue
            for at in range(len(words) - len(parts) + 1):
                read = words[at : at + len(parts)]
                if short not in (read[1:], read[:-1]) or read == parts:
                    continue
                wrong, right = (read[0], parts[0]) if read[1:] == short else (read[-1], parts[-1])
                if len(right) >= 5 and difflib.SequenceMatcher(None, wrong, right).ratio() >= 0.8:
                    return " ".join(read), longer
        return None

    def _closest(self, plain: str) -> tuple[str, str] | None:
        """A known name that differs by a letter or two, for recognition errors."""
        words = [w for w in plain.split() if not w.isdigit()]
        for word in words:
            # A capital I is often read as l, which short names cannot survive: "lka".
            name = word.translate(str.maketrans("l1", "ii"))
            if name != word and self._names.get(name, ([], None))[0]:
                return word, name
        for size in (2, 1):
            for start in range(len(words) - size + 1):
                read = " ".join(words[start : start + size])
                if len(read) < 5:
                    continue
                swapped = read.translate(str.maketrans("0158", "olsb"))
                for attempt in {swapped, read}:
                    if match := difflib.get_close_matches(attempt, self._fuzzy, 1, 0.84):
                        return read, match[0]
        return None


def _finish(item: DraftItem) -> None:
    if item.pieces == 0:
        item.pieces, item.pieces_stated = 1, False
        if item.keep:
            item.issues.append("The menu does not say how many pieces")
    if item.price is None:
        item.keep = False
