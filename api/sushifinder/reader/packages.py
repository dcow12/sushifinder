"""All-you-can-eat packages: what they cost, what they cover and what they leave out.

A package is a few lines of running text, so this reads clause by clause: "Salmon, uni (2 pc),
no otoro" covers salmon, covers two pieces of uni, and leaves otoro out.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal

from ..query import normalize
from ..real.models import Allowance
from ..schemas import Style, TierInclusion, TierRules
from .draft import DraftItem, DraftTier, SourceLine, extend

NUMBERS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "ten": 10}
COUNT = rf"(\d{{1,2}}|{'|'.join(NUMBERS)})"
PIECE = r"(?:pcs?|pieces?|slices?|orders?|servings?|kan)\b\.?"
AMOUNT = r"\$?\s?(\d{1,3}(?:\.\d{1,2})?)"

#: Photo text can lose its spaces: "ALL YOU CANEAT".
AYCE_WORDS = re.compile(
    r"\b(?:ayce|a\.y\.c\.e\.?|all[ -]*you[ -]*can[ -]*eat|tabehodai|unlimited|bottomless)\b", re.I
)
TIER_WORD = (
    r"classic|regular|standard|basic|house|signature|premium|deluxe|reserve|supreme|royal|"
    r"bronze|silver|gold|platinum|diamond|lunch|dinner|brunch|weekdays?|weekends?|"
    r"option [a-d1-4]|course [a-d1-4]|tier [1-4]|level [1-4]"
)
TIER_LINE = re.compile(rf"^\W*(?:the\s+)?({TIER_WORD})\b", re.I)
DAY = r"(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?"
#: "Fri-Sun & Holidays" can stand where others write "Dinner".
DAYS = re.compile(
    rf"\b{DAY}\s*(?:-|–|&|\+|/|to|and|thru|through)\s*{DAY}(?:\s*(?:&|\+|and)\s*holidays?)?", re.I
)
TIERS = re.compile(rf"\b({TIER_WORD})\b", re.I)
CHILD = re.compile(
    r"\b(?:kids?|child(?:ren)?|seniors?|students?|toddlers?|under|ages?|years?)\b", re.I
)

#: A word that says what the number before it counts.
UNIT = rf"(?:{PIECE}|min(?:ute)?s?|hours?|hrs?)\b"
#: Patterns that skip over text do so for a limited stretch. A page full of brackets would
#: otherwise be searched to its end from every one of them.
BRACKET = re.compile(r"\([^)]{0,80}\)")
MINUTES = re.compile(r"\b(\d{2,3})\s*-?\s*(?:minutes?|mins?)\b", re.I)
HOURS = re.compile(
    r"\b(\d(?:\.\d)?|one|two|three)\s*-?\s*(?:hours?|hrs?)\b(?:\s*(?:and\s+)?(\d{1,2})\s*min\w*)?",
    re.I,
)
NOT_EATEN = r"(?:left ?overs?|unfinished|uneaten|unconsumed|wasted)"
LEFTOVER = re.compile(
    rf"\b{NOT_EATEN}\b[^.\n;]{{0,80}}?{AMOUNT}|\$\s?(\d{{1,2}}(?:\.\d{{1,2}})?)[^.\n;]{{0,80}}?\b{NOT_EATEN}\b",
    re.I,
)
WHOLE_TABLE = re.compile(
    r"\b(?:whole|entire|full) (?:table|party)\b|\b(?:everyone|all guests) at the table\b", re.I
)
WEEKEND = re.compile(
    r"\bweekends?\b|\b(?:sat(?:urdays?)?|fri(?:days?)?)\b.{1,5}\bsun(?:days?)?\b", re.I
)
WEEKDAY = re.compile(
    r"\bweekdays?\b|\bmon(?:days?)?\b\s*(?:-|–|to|through|thru)\s*\b(?:thu|fri)\w*", re.I
)

SUSHI = r"(?:nigiri|sushi|fish|sashimi|rolls?)"
EVERYTHING = re.compile(
    r"\b(?:everything|anything|any item|all items|entire menu|whole menu|full menu|"
    rf"all (?:our |of our )?{SUSHI})\b",
    re.I,
)
#: Everything too, unless a list of fish follows: "Unlimited sushi: salmon, tuna".
UNLIMITED = re.compile(rf"\bunlimited {SUSHI}\b", re.I)
BUILDS_ON = re.compile(r"\b(?:everything|all|plus|and|items?|menu|includes?|adds?|with)\b|\+", re.I)
#: "Everything in A" means the package called "Option A".
IN_LETTER = re.compile(r"\b(?i:everything|all|items?)\s+(?i:in|from|of)\s+([A-D1-4])\b")
ADDS = re.compile(r"(?:^|:)\W*(?:adds?|also|plus|\+)\b", re.I)
#: What follows these words is left out.
WITHOUT = re.compile(
    r"\b(?:no|not|without|except(?:ing| for)?|excluding|excludes?|other than)\b:?", re.I
)
#: A clause or a bracket with these words is about fish the package does not pay for.
COSTS_EXTRA = re.compile(
    r"\b(?:extra|a la carte|à la carte|not included|not part of|not covered|additional|"
    r"up ?charge|supplement|surcharge|excluded|sold separately)\b|\+\s*\$?\s?\d",
    re.I,
)
MOST = rf"\b(?:max(?:imum)?|limit(?:ed)?(?: to| of)?|up to)\s*(?:of\s+)?{COUNT}\b"
LIMIT = re.compile(rf"{MOST}|\b{COUNT}\s*{PIECE}", re.I)
#: A count that is a limit. "Salmon sashimi 5 pcs" in a list of dishes is a serving.
SURE_LIMIT = re.compile(
    rf"{MOST}|\([^)]{{0,80}}\b\d{{1,2}}\s*{PIECE}|\b{COUNT}\s*{PIECE}\s*(?:max|each|of|per person)",
    re.I,
)
#: "One order each of otoro and uni", "limit 2: otoro, uni" and "otoro, uni 2 pc each".
FOR_ALL = re.compile(
    rf"^\W*{MOST}[^,:]{{0,60}}:|"
    rf"^\W*(?:max\w*\s*)?{COUNT}\s*(?:{PIECE})?\s*(?:each|of each)\b|"
    rf"\b{COUNT}\s*(?:{PIECE})?\s*each\W*$",
    re.I,
)
NO_LIMIT = re.compile(r"\b(?:no|without) (?:time )?limits?\b", re.I)
#: Numbers in a package that are not its price.
NOT_PRICE = [
    MINUTES,
    HOURS,
    LEFTOVER,
    LIMIT,
    re.compile(r"\+\s*\$?\s?\d+(?:\.\d+)?"),
    re.compile(
        r"\b(?:under|over|ages?|aged|part(?:y|ies) of|tables? of)\s*\d+(?:\s*(?:-|to)\s*\d+)?", re.I
    ),
    re.compile(r"(?<!\$)(?<!\$ )\b\d+\s*(?:years?|yrs?|\+|%|guests?|people)", re.I),
]
NOT_A_NAME = re.compile(
    r"\b(?:sushi|menu|adults?|per person|person|pp|price|for|the|only|just)\b|"
    r"(?<!tier )(?<!level )(?<!option )(?<!course )[$\d]+",
    re.I,
)
STYLES: list[tuple[Style, str]] = [
    ("nigiri", "nigiri|sushi(?! rolls?)"),
    ("sashimi", "sashimi"),
    ("roll", r"(?<!hand )rolls?|maki"),
    ("handroll", "hand ?rolls?|temaki"),
]
PRICE = re.compile(r"(?<![\w.,/:-])(\$\s?)?(\d{2,3}(?:\.\d{1,2})?)(?!\w|%|:\d|\.\d)")
PRICES = (12.0, 300.0)
LONGEST = 600

#: The names in a text: position and name, and the cuts behind a name.
Find = Callable[[str], list[tuple[int, str]]]


@dataclass
class Block:
    """The lines about one package. Blocks of one group stand together on the menu."""

    group: int
    lines: list[SourceLine] = field(default_factory=list)
    #: Section headings inside the package, such as "Nigiri" above a list of names.
    styles: list[Style] = field(default_factory=list)


@dataclass
class _Content:
    includes: dict[str, int | None] = field(default_factory=dict)
    excludes: list[str] = field(default_factory=list)
    everything: bool = False
    #: The packages it names, or an empty list for "also" and "adds".
    builds_on: list[str] | None = None
    also: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    @property
    def is_empty(self) -> bool:
        return not (self.includes or self.excludes or self.everything or self.builds_on is not None)


def has_price(text: str) -> bool:
    return bool(_prices(text))


def names_tier(text: str) -> bool:
    return bool(TIERS.search(text))


def starts_tier(text: str) -> bool:
    """Whether a line such as "Premium 65" opens another package under the same heading."""
    return bool(TIER_LINE.search(text) or DAYS.match(text)) and has_price(text)


def is_only_tier(text: str) -> bool:
    """Whether a line has a package name and its price, and nothing else: "Regular menu 26"."""
    rest = NOT_A_NAME.sub(" ", TIERS.sub(" ", DAYS.sub(" ", text)))
    return starts_tier(text) and not re.search(r"[A-Za-z]", rest)


def is_about_package(text: str) -> bool:
    """Whether a line can only belong to a package: its rules, limits or exceptions."""
    if MINUTES.search(text) or HOURS.search(text) or LEFTOVER.search(text):
        return True
    if WHOLE_TABLE.search(text) or ADDS.search(text) or EVERYTHING.search(text):
        return True
    if re.match(r"\W*(?:no|not|without|except|exclud\w+|includ\w+)\b", text, re.I):
        return True
    rest = LIMIT.sub(" ", text)
    return bool(COSTS_EXTRA.search(text) or rest != text) and not re.search(r"\d\s*$", rest)


def _blank(text: str) -> str:
    """Put spaces over every number that is not a price, so positions stay the same."""
    for pattern in NOT_PRICE:
        text = pattern.sub(lambda m: " " * len(m[0]), text)
    return text


def _prices(text: str) -> list[tuple[str, float, int]]:
    """The prices for one adult: the words that go with each, the amount and where it starts."""
    found = []
    for line in re.finditer(r"[^\n]+", text):
        clean, last = _blank(line[0]), 0
        matches = [m for m in PRICE.finditer(clean) if PRICES[0] <= float(m[2]) <= PRICES[1]]
        if any(m[1] or "." in m[2] for m in matches):
            matches = [m for m in matches if m[1] or "." in m[2]]
        for at, match in enumerate(matches):
            label = line[0][last : match.start()]
            if not re.search(r"[A-Za-z]{2}", label):  # "$24 lunch / $32 dinner"
                end = matches[at + 1].start() if at + 1 < len(matches) else len(clean)
                label = re.split(r"[.,;:]", line[0][match.end() : end])[0]
            last = match.end()
            if not CHILD.search(label):
                found.append((label, float(match[2]), line.start() + match.start()))
    return found


class PackageReader:
    def __init__(self, find: Find, names: dict[str, tuple[list[str], str | None]]) -> None:
        self._find = find
        #: The cuts behind a name, or what it is when the craving map leaves it out.
        self._names = names

    def allowances(self, text: str) -> dict[str, Allowance]:
        """Accept complete, individually scoped clauses on a single priced offer."""
        if (
            len(text) >= 300
            or "…" in text
            or text.count("$") > 1
            or re.search(
                r"\b(?:round|order|extra|except|excluding|excluded|surcharge|additional|not|no)\b|\+",
                text,
                re.I,
            )
        ):
            return {}
        result = {}
        for clause in re.split(r"[,;:\n]| / |(?<!\d)\.\s+", text):
            clause = clause.strip(" .")
            match = re.fullmatch(
                r"(?:unlimited (.+)|(.+?) unlimited|(.+?) (?:limit )?"
                r"([1-9]\d?) (?:pcs?|pieces?) per person)",
                clause,
                re.I,
            )
            if not match:
                if re.search(
                    r"\b(?:limit|maximum|shared|total|pcs?|pieces?|up to)\b", clause, re.I
                ):
                    return {}
                continue
            name = normalize(match[1] or match[2] or match[3])
            cuts, _ = self._names.get(name, ([], None))
            if len(cuts) != 1:
                continue
            if cuts[0] in result or len(re.findall(rf"\b{re.escape(name)}\b", normalize(text))) > 1:
                return {}
            result[cuts[0]] = Allowance(
                state="capped" if match[4] else "unlimited",
                limit=int(match[4]) if match[4] else None,
                excerpt=clause,
            )
        return result

    def read(
        self, blocks: list[Block], items: list[DraftItem]
    ) -> tuple[list[DraftTier], list[str]]:
        """Packages in the order of the menu, and the text that turned out to be none."""
        tiers: list[DraftTier] = []
        contents: list[_Content] = []
        groups: dict[int, tuple[list[DraftTier], list[str]]] = {}
        nothing: list[str] = []
        texts = [_join([line.text for line in block.lines]) for block in blocks]
        read = [self._content(text) for text in texts]
        for at in reversed(range(len(blocks) - 1)):
            # "Lunch $20", "Dinner $30" and then the list: it holds for both.
            together = blocks[at].group == blocks[at + 1].group
            if together and read[at].is_empty and _prices(texts[at]):
                read[at] = read[at + 1]
                blocks[at].styles = blocks[at].styles or blocks[at + 1].styles
        for block, text, content in zip(blocks, texts, read, strict=True):
            members, above = groups.setdefault(block.group, ([], []))
            named: list[tuple[str, float | None, str]] = [*self._named_prices(text)]
            if not named and not content.is_empty:
                named = [(self._name(text), None, text)]
            if not named:  # Only a heading, with the packages under it.
                above.append(text)
            apart = self._apart([line.text for line in block.lines], [name for name, *_ in named])
            for name, price, label in named:
                tier = _tier(f"p{len(tiers)}", name, price, text, block)
                tier.rules.days = _days(label)
                members.append(tier)
                tiers.append(tier)
                contents.append(apart.get(name, content))
        for group, (members, above) in groups.items():
            last = [b for b in blocks if b.group == group][-1]
            closing = [line.text for line in last.lines[1:] if not self._find(normalize(line.text))]
            _share_rules(members, above + closing)
            nothing += [] if members else above
        for at, tier in enumerate(tiers):
            self._settle(tier, contents[at], tiers[:at], items)
        return tiers, nothing

    def _apart(self, lines: list[str], names: list[str]) -> dict[str, _Content]:
        """What each name in "Silver 38, Gold 52" includes, when a line for each one follows."""
        if len(names) < 2:
            return {}
        shared = lines[:1]
        own: dict[str, list[str]] = {}
        current = shared
        for line in lines[1:]:
            start = TIER_LINE.search(line)
            if start and (name := f"{start[1].title()} AYCE") in names:
                current = own.setdefault(name, [])
                line = line[start.end() :].lstrip(" :–-")
            current.append(line)
        if not own:
            return {}
        return {n: self._content(f"{_join(shared)}\n{_join(own.get(n, []))}") for n in names}

    def _named_prices(self, text: str) -> list[tuple[str, float, str]]:
        """The name and price of each package, and the words that say when it is served."""
        prices = _prices(text)
        names = [TIERS.search(label) or DAYS.search(label) for label, _, _ in prices]
        if len(prices) > 1 and all(names) and len({m[0].lower() for m in names if m}) > 1:
            return [
                (f"{m[0].title()} AYCE", price, label)
                for m, (label, price, _) in zip(names, prices, strict=True)
                if m
            ]
        return [(self._name(text[: prices[0][2]] or text), prices[0][1], text)] if prices else []

    def _name(self, text: str) -> str:
        """What the menu calls it: "CLASSIC AYCE 38 pp" is the "Classic AYCE"."""
        first = AYCE_WORDS.sub(" ", re.split(r"[\n.:,(]", text)[0])
        if re.search(r"[A-Za-z]{3}", NOT_A_NAME.sub(" ", DAYS.sub(" ", first))):
            first = DAYS.sub(" ", first)
        words = re.sub(r"[^\w\s+&'-]", " ", NOT_A_NAME.sub(" ", _blank(first)))
        words = re.sub(r"^(?:[\s+&-]|and\b)+|(?:[\s+&-]|\band)+$", "", words, flags=re.I).split()
        if not words or len(words) > 4 or self._find(normalize(" ".join(words))):
            return "AYCE"
        name = " ".join(words)
        return f"{name.title() if name.isupper() else name[0].upper() + name[1:]} AYCE"

    def _content(self, text: str) -> _Content:
        content = _Content()
        for clause in re.split(r"[\n;•|]|\.(?!\d)", NO_LIMIT.sub(" ", text)):
            # These apply to the whole clause: "Chutoro and otoro are à la carte".
            if COSTS_EXTRA.search(BRACKET.sub(" ", clause)):
                self._leave_out(content, clause)
                continue
            split = WITHOUT.search(clause)
            covered = clause[: split.start()] if split else clause
            if split:
                self._leave_out(content, clause[split.end() :])
            named = IN_LETTER.findall(covered)
            if BUILDS_ON.search(covered) and not _prices(covered):
                named += TIERS.findall(covered)
            if named:
                content.builds_on = [*(content.builds_on or []), *named]
            elif ADDS.search(covered):
                content.builds_on = content.builds_on or []
            elif EVERYTHING.search(covered):
                content.everything = True
            self._cover(content, AYCE_WORDS.sub(" ", covered))
        listed = any(limit is None for limit in content.includes.values())
        if UNLIMITED.search(text) and not listed and content.builds_on is None:
            content.everything = True
        for cut in content.excludes:
            content.includes.pop(cut, None)
        return content

    def _cover(self, content: _Content, text: str) -> None:
        for_all = FOR_ALL.search(text)
        parts = _parts(text)
        for part in parts:
            if any(COSTS_EXTRA.search(b) for b in BRACKET.findall(part)):
                self._leave_out(content, part)
                continue
            limit = for_all or LIMIT.search(part)
            if len(parts) == 1 and not for_all and not SURE_LIMIT.search(part):
                limit = None
            count = next((g.lower() for g in limit.groups() if g), None) if limit else None
            most = (NUMBERS.get(count) or int(count)) if count else None
            content.also += [m for _, n in self._find(normalize(part)) if (m := self._names[n][1])]
            for name, cuts in self._fish(part):
                if len(cuts) > 1 and "akami" in cuts:
                    content.notes.append(f"“{name}” was read as lean tuna only")
                    cuts = ["akami"]
                for cut in cuts:
                    content.includes[cut] = most

    def _fish(self, text: str) -> list[tuple[str, list[str]]]:
        """The fish in a text. "Yellowtail (hamachi)" and "bluefin toro" are one each."""
        fish: list[tuple[str, list[str]]] = []
        for _, name in self._find(normalize(text)):
            cuts = self._names[name][0]
            for at, (other, known) in enumerate(fish):
                if both := [cut for cut in known if cut in cuts]:
                    fish[at] = (name if len(cuts) < len(known) else other, both)
                    break
            else:
                if cuts:
                    fish.append((name, cuts))
        return fish

    def _leave_out(self, content: _Content, text: str) -> None:
        for part in _parts(text):
            for _, cuts in self._fish(part):
                content.excludes += [cut for cut in cuts if cut not in content.excludes]

    def _settle(
        self, tier: DraftTier, content: _Content, earlier: list[DraftTier], items: list[DraftItem]
    ) -> None:
        base = None
        if content.builds_on:
            # A package can mention its own name. It does not build on itself.
            others = [n for n in content.builds_on if not _is_called(tier, n)]
            base = next((t for n in others for t in earlier if _is_called(t, n)), None)
        elif content.builds_on is not None and earlier:
            base = earlier[-1]
        includes = {i.cut: i.limit for i in base.includes} if base else {}
        if content.everything and not base:
            on_menu = [i.cut for i in items if i.cut and i.keep]
            includes |= dict.fromkeys(on_menu)
            if on_menu:
                tier.issues.append("“Everything” was read as every cut on this menu")
        includes |= content.includes
        left_out = [*content.excludes, *(base.excludes if base else [])]
        tier.includes = [
            TierInclusion(cut=cut, limit=limit)
            for cut, limit in includes.items()
            if cut not in content.excludes
        ]
        covered = {i.cut for i in tier.includes}
        tier.excludes = [cut for cut in dict.fromkeys(left_out) if cut not in covered]
        tier.also = list(dict.fromkeys([*(base.also if base else []), *content.also]))
        tier.issues += dict.fromkeys(content.notes)
        if tier.price is None:
            tier.issues.append("No price found")
        if not tier.includes:
            tier.issues.append("The menu does not say which fish are included")
        tier.keep = tier.price is not None and bool(tier.includes)


def rejoin(line: str, following: str) -> tuple[str, str]:
    """Move half a bracket or a count down to its other half: "uni (2" and "pc)"."""
    half = re.search(r"(?:\([^()]{0,80}|(?<![\d.,$])\d{1,3})$", line)
    if not half or not (")" in following if half[0][0] == "(" else re.match(UNIT, following, re.I)):
        return line, following
    return line[: half.start()].rstrip(), f"{half[0]} {following}"


def _join(lines: list[str]) -> str:
    """Put a sentence back together that goes on in the next line."""
    text = ""
    for line in lines:
        end = text.rsplit("\n", 1)[-1][-120:]
        goes_on = re.search(r"(?:[,&+(/]|\b(?:and|or|no|with|plus|except|of))\s*$", end, re.I)
        goes_on = goes_on or line.startswith("(")
        goes_on = goes_on or re.search(rf"{MOST}[^,:]{{0,60}}:$", end, re.I)  # "Limit 2 each:"
        goes_on = goes_on or (
            line[:1].islower() and not text.endswith((".", ":")) and not _prices(end)
        )
        text += f"{' ' if goes_on else chr(10)}{line}" if text else line
    return text


def _parts(text: str) -> list[str]:
    """The entries of a list. Commas inside brackets do not count."""
    return re.split(
        r",(?![^()]{0,80}\))|/|&|\s[-–—·]\s|\b(?:and|or|plus)\b|\+(?!\s*\$?\d)|"
        r"\s{2,}(?!max|limit|up to)(?=[A-Za-z])",  # Names side by side, with gaps between.
        text,
        flags=re.I,
    )


def _is_called(tier: DraftTier, name: str) -> bool:
    return re.search(rf"\b{re.escape(name)}\b", tier.name, re.I) is not None


def _days(text: str) -> Literal["weekend", "weekday"] | None:
    return "weekend" if WEEKEND.search(text) else "weekday" if WEEKDAY.search(text) else None


def _tier(key: str, name: str, price: float | None, text: str, block: Block) -> DraftTier:
    hours, minutes = HOURS.search(text), MINUTES.search(text)
    limit = None
    if hours:
        whole = hours[1].lower()
        limit = round((NUMBERS.get(whole) or float(whole)) * 60) + int(hours[2] or 0)
    elif minutes:
        limit = int(minutes[1])
    fee = LEFTOVER.search(text)
    styles = list(dict.fromkeys(block.styles))
    for style, word in STYLES:
        if style not in styles and re.search(rf"\b(?:{word})\b", text, re.I):
            styles.append(style)
    tier = DraftTier(
        id=key,
        source=" ".join(text.split())[:LONGEST],
        name=name,
        price=price,
        minutes=limit,
        styles=styles or ["nigiri"],
        rules=TierRules(
            leftover_fee=float(fee[1] or fee[2]) if fee else None,
            whole_table=True if WHOLE_TABLE.search(text) else None,
        ),
    )
    for line in block.lines:
        extend(tier, line)
    return tier


def _share_rules(tiers: list[DraftTier], house: list[str]) -> None:
    """Rules that stand apart from any one package hold for all of them."""
    rules = _tier("", "", None, "\n".join(house), Block(0))
    for tier in tiers:
        tier.minutes = tier.minutes or rules.minutes
        tier.rules.leftover_fee = tier.rules.leftover_fee or rules.rules.leftover_fee
        tier.rules.whole_table = tier.rules.whole_table or rules.rules.whole_table
