"""Deterministic query reader, the Python twin of src/lib/parse-query.ts.

Both read data/ontology.json and both must pass data/query-cases.json.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Mapping
from dataclasses import dataclass, field
from math import floor
from typing import Any

from .ontology import Ontology
from .schemas import Filters

NUMBER = r"(\d+(?:\.\d+)?)"
CAP = r"(?:under|below|less than|up to|at most|max(?:imum)?|within|no more than|cheaper than)"

AYCE_WORDS = re.compile(r"\b(?:ayce|all you can eat|unlimited|bottomless|endless|buffet)\b")
ALACARTE_WORDS = re.compile(r"\b(?:a la carte|by the piece|per piece)\b")
DISTANCE = re.compile(
    rf"\b(?:{CAP}\s+)?(?:\d+(?:\.\d+)?\s+to\s+)?{NUMBER}\s*(?:mi|mile|miles)\b"
    r"(?:\s+(?:away|radius|or less))?"
)
#: "2 for $17" is a price for two, so one piece is half of it.
ORDER = re.compile(rf"\b{NUMBER}\s+(?:(?:pieces?|pcs?)\s+)?for\s+(?:{CAP}\s+)?\$\s*{NUMBER}")
PRICES = [
    re.compile(
        rf"(?:\b{CAP}\s+)?\$\s*\d+(?:\.\d+)?\s+to\s+{NUMBER}(?:\s*(?:dollars|bucks|usd)\b)?"
    ),
    re.compile(rf"\b(?:for\s+)?{CAP}\s+\$\s*{NUMBER}"),
    re.compile(rf"\$\s*{NUMBER}(?:\s+(?:or less|max|and under))?"),
    re.compile(rf"\b(?:for\s+)?(?:{CAP}\s+)?{NUMBER}\s*(?:dollars|bucks|usd)\b"),
    re.compile(rf"\b(?:for\s+)?{CAP}\s+{NUMBER}\b"),
]
STYLES = [
    (re.compile(r"\b(?:hand ?rolls?|temaki)\b"), "handroll"),
    (re.compile(r"\b(?:rolls?|maki|makimono)\b"), "roll"),
    (re.compile(r"\bsashimi\b"), "sashimi"),
    (re.compile(r"\b(?:nigiri|gunkan)\b"), "nigiri"),
]
SORTS = [
    (re.compile(r"\b(?:cheap(?:est)?|lowest price|best price|best value|affordable)\b"), "price"),
    (re.compile(r"\b(?:near(?:est|by)?|closest|close by|near me|around me)\b"), "distance"),
    (re.compile(r"\b(?:recently verified|most recent|freshest menu)\b"), "verified"),
]
#: Ends just before a name that should be left out.
NEGATION = re.compile(
    r"(?:^|\s)(?:no|not|without|except(?: for)?|minus|avoid(?:ing)?|hates?|dislikes?|nothing with|"
    r"anything but|allerg(?:ic|y) to|scared of|(?:i m )?not into|"
    r"(?:do not|don t|dont|can t|cant|cannot) (?:eat|like|want|have))"
    r"(?: any| the| raw| eating)? $"
)
FILLER = frozenset(
    """a allergy an and any are around at available best but can craving cravings do eat eating
    feel find for from fresh get give good great have i m in is it like looking me menu
    menus my near need of on one or per piece pieces place places please restaurant
    restaurants sell sells serve serves serving show some something spot spots sushi that
    the there thing to want we what where which who with would person pp each""".split()
)

ONES = (
    "one two three four five six seven eight nine ten eleven twelve thirteen fourteen "
    "fifteen sixteen seventeen eighteen nineteen"
).split()
TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split()
SPELLED = re.compile(
    rf"\b(?:({'|'.join(TENS)})(?:[\s-]+({'|'.join(ONES[:9])}))?|({'|'.join(ONES)}))"
    r"(?=\s+(?:mi|miles?|dollars|bucks)\b)"
)
#: Words close to a name but meant as themselves, and names that sit too close
#: to ordinary words to be guessed at.
NOT_TYPOS = frozenset(
    "flute founder founders madam saloon salon shake snapped squad swallows torso venerable".split()
)


@dataclass(frozen=True)
class Term:
    text: str
    label: str
    cuts: tuple[str, ...]
    related: tuple[str, ...]
    qualifier: bool


@dataclass
class ParsedQuery:
    terms: list[Term] = field(default_factory=list)
    cuts: list[str] = field(default_factory=list)
    related: list[str] = field(default_factory=list)
    #: Cuts named after "no", "without", "allergic to" and the like.
    excluded: list[str] = field(default_factory=list)
    #: Names the map knows but no menu lists, such as crab.
    absent: list[str] = field(default_factory=list)
    filters: dict[str, Any] = field(default_factory=dict)
    unknown: list[str] = field(default_factory=list)
    #: The normalized query without the parts that rule something out.
    positive: str = ""
    unlimited: bool = False


def _spelled(match: re.Match[str]) -> str:
    tens, unit, small = match.groups()
    if small:
        return str(ONES.index(small) + 1)
    return str((TENS.index(tens) + 2) * 10 + (ONES.index(unit) + 1 if unit else 0))


def edit_distance(a: str, b: str) -> int:
    """Letters added, dropped, changed or swapped to get from one word to the other."""
    rows = [list(range(len(b) + 1))]
    for i in range(1, len(a) + 1):
        row = [i]
        for j in range(1, len(b) + 1):
            change = int(a[i - 1] != b[j - 1])
            best = min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + change)
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                best = min(best, rows[i - 2][j - 2] + 1)
            row.append(best)
        rows.append(row)
    return rows[-1][-1]


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFD", text.lower())
    text = "".join(ch for ch in text if not "\u0300" <= ch <= "\u036f")
    text = text.replace("all-you-can-eat", "all you can eat")
    text = re.sub(r"[^a-z0-9$.\s-]", " ", text)
    text = re.sub(r"(?<!\d)\.|\.(?!\d)", " ", text)
    return re.sub(r"\s+", " ", text.replace("-", " ")).strip()


def read_numbers(text: str) -> str:
    """Write out numbers the way people type them into a search, not a menu."""
    text = text.lower()
    text = SPELLED.sub(_spelled, text)
    # "$4-6" and "between $4 and $6" both become "$4 to 6".
    text = re.sub(
        r"\bbetween\s+(\$?\s*\d+(?:\.\d+)?)\s+and\s+\$?\s*(?=\d)", r"\1 to ", text, flags=re.ASCII
    )
    text = re.sub(
        r"(\d)\s*(?:[-\u2013\u2014]|\bto\b)\s*\$?\s*(?=\d)", r"\1 to ", text, flags=re.ASCII
    )
    return text


def _unique(values: list[str]) -> list[str]:
    return list(dict.fromkeys(values))


class QueryReader:
    def __init__(self, ontology: Ontology) -> None:
        terms = [
            Term(normalize(a), g.label, tuple(g.cuts), tuple(g.related), g.qualifier)
            for g in ontology.groups
            for a in g.aliases
        ] + [
            Term(normalize(a), c.label, (c.id,), tuple(c.related), False)
            for c in ontology.cuts
            for a in c.aliases
        ]
        terms += [
            Term(normalize(a), n.label, (), tuple(n.related), False)
            for n in ontology.absent
            for a in n.aliases
        ]
        self._japanese = ontology.japanese
        self._terms = sorted(terms, key=lambda t: -len(t.text))
        names = {t.text for t in terms if re.fullmatch(r"[a-z]{5,}", t.text)} - NOT_TYPOS
        self._spellings = sorted(names | {"toro", "tuna", "nigiri", "sashimi", "temaki", "gunkan"})

    def _romanize(self, query: str) -> tuple[str, list[str]]:
        """Write Japanese names in Latin letters, and list the words that stay unreadable."""
        text = unicodedata.normalize("NFKC", query)
        for name, reading in self._japanese.items():
            text = text.replace(name, f" {reading} ")
        left = [w for w in re.findall(r"[^\W\d_]+", text) if not normalize(w)]
        # One or two hiragana are grammar, like the "no" in "toro no nigiri".
        return text, [w for w in left if not re.fullmatch(r"[\u3041-\u309f]{1,2}|以下|以内", w)]

    def _spelling_of(self, word: str) -> str | None:
        """The name a mistyped word stands for: same first letter and one slip, two if long."""
        if len(word) < 5 or word in FILLER or word in NOT_TYPOS or word in self._spellings:
            return None
        best, distance = None, 2 if len(word) >= 8 else 1
        for name in self._spellings:
            if name[0] != word[0] or abs(len(name) - len(word)) > distance:
                continue
            d = edit_distance(word, name)
            if d < distance or (d == distance and best is None):
                best, distance = name, d
        return best

    def parse(self, query: str) -> ParsedQuery:
        latin, unreadable = self._romanize(query)
        words = normalize(read_numbers(latin)).split(" ")
        text = f" {' '.join(self._spelling_of(word) or word for word in words)} "
        whole = text
        filters: dict[str, Any] = {}

        def take(pattern: re.Pattern[str]) -> re.Match[str] | None:
            nonlocal text
            match = pattern.search(text)
            if match:
                text = f"{text[: match.start()]} {text[match.end() :]}"
            return match

        if distance := take(DISTANCE):
            filters["max_distance"] = float(distance[1])

        unlimited = re.search(
            r"\b(?:unlimited|bottomless|endless)\b(?!\s+(?:time|minutes|hours)\b)", text
        )
        is_ayce = AYCE_WORDS.search(text) is not None
        if is_ayce:
            filters["mode"] = "ayce"
            text = AYCE_WORDS.sub(" ", text)
        elif take(ALACARTE_WORDS):
            filters["mode"] = "alacarte"

        order = None if is_ayce else take(ORDER)
        if order and float(order[1]) > 0:
            filters["max_piece_price"] = floor(float(order[2]) / float(order[1]) * 100 + 0.5) / 100
        for pattern in PRICES:
            if order:
                break
            if price := take(pattern):
                filters["max_ayce_price" if is_ayce else "max_piece_price"] = float(price[1])
                break
        for pattern, style in STYLES:
            if take(pattern):
                filters["style"] = style
                break
        for pattern, sort in SORTS:
            if take(pattern):
                filters["sort"] = sort
                break

        # Longest names first. Each one is blanked out in place, so positions hold.
        spans: list[tuple[int, int, Term]] = []
        for term in self._terms:
            at = text.find(f" {term.text} ")
            if at != -1:
                start, end = at + 1, at + 1 + len(term.text)
                text = text[:start] + "|" * len(term.text) + text[end:]
                spans.append((start, end, term))

        found: list[Term] = []
        excluded: list[str] = []
        previous_end, previous_negated = 0, False
        for start, end, term in sorted(spans, key=lambda s: s[0]):
            before = text[previous_end:start]
            negation = NEGATION.search(before)
            negated = negation is not None or (
                previous_negated and re.fullmatch(r"\s+(?:or|nor)\s+", before) is not None
            )
            if negated:
                excluded.extend(term.cuts)
                whole = whole.replace(f" {term.text} ", " ", 1)
                if negation:
                    phrase = negation[0]
                    whole = whole.replace(phrase.rstrip(), "", 1)
                    text = text[: start - len(phrase)] + " " * len(phrase) + text[start:]
            else:
                found.append(term)
            previous_end, previous_negated = end, negated

        plain = [t for t in found if not t.qualifier]
        qualifiers = [t for t in found if t.qualifier]
        direct = _unique([c for t in (plain or qualifiers) for c in t.cuts])
        if plain:
            for q in qualifiers:
                narrowed = [c for c in direct if c in q.cuts]
                direct = narrowed or _unique([*direct, *q.cuts])
        direct = [c for c in direct if c not in excluded]
        related = [
            c
            for c in _unique([c for t in found for c in t.related])
            if c not in direct and c not in excluded
        ]
        unknown = _unique(
            [
                word
                for word in re.split(r"[\s|]+", text)
                if word and word not in FILLER and not re.fullmatch(r"[$\d.]+", word)
            ]
            + unreadable
        )
        return ParsedQuery(
            unlimited=bool(unlimited),
            terms=found,
            cuts=direct,
            related=related,
            excluded=_unique(excluded),
            absent=[t.label for t in found if not t.cuts],
            filters=filters,
            unknown=unknown,
            positive=whole.strip(),
        )

    def read(self, query: str, overrides: Mapping[str, str | None]) -> tuple[ParsedQuery, Filters]:
        """Combine the sentence with explicit filters, using the site's URL rules."""
        parsed = self.parse(query)
        values: dict[str, Any] = dict(parsed.filters)
        numbers = {"mi": "max_distance", "pc": "max_piece_price", "pp": "max_ayce_price"}
        for key, name in numbers.items():
            raw = overrides.get(key)
            if raw == "any":
                values[name] = None
            elif raw:
                try:
                    number = float(raw)
                except ValueError:
                    continue
                if 0 < number < float("inf"):
                    values[name] = number
        allowed = {
            "mode": ("any", "alacarte", "ayce"),
            "sort": ("match", "price", "distance", "verified"),
            "style": ("nigiri", "sashimi", "roll", "handroll"),
        }
        for key, options in allowed.items():
            raw = overrides.get(key)
            if raw in options:
                values[key] = raw
            elif key == "style" and raw == "any":
                values[key] = None
        return parsed, Filters(**values)
