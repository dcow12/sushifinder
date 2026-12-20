"""Plain-word constraints that vector search is bad at.

Embeddings place "not briny" right next to "briny", so anything negated, and
the difference between raw and cooked, is read with rules and applied to the
attributes in the craving map.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from .schemas import Cut

COOKED = {"grilled", "poached", "simmered"}
SEAFOOD_FREE = {"egg"}

#: Everyday words for the attributes used in the craving map.
WORDS: dict[str, tuple[str, str]] = {
    word: (kind, value)
    for (kind, value), words in {
        ("flavor", "briny"): "briny salty fishy ocean oceany",
        ("flavor", "sweet"): "sweet sugary",
        ("flavor", "smoky"): "smoky smokey torched charred",
        ("flavor", "tangy"): "tangy sour vinegary vinegar acidic",
        ("flavor", "rich"): "rich heavy",
        ("flavor", "mild"): "mild bland subtle",
        ("flavor", "buttery"): "buttery",
        ("texture", "chewy"): "chewy rubbery tough",
        ("texture", "creamy"): "creamy mushy slimy custardy",
        ("texture", "melting"): "melting",
        ("texture", "popping"): "popping bursting poppy",
        ("texture", "firm"): "firm",
        ("fat", "high"): "fatty greasy oily",
        ("preparation", "raw"): "raw uncooked",
        ("preparation", "cooked"): "cooked",
    }.items()
    for word in words.split()
}

NEGATION = re.compile(
    r"\b(?:not|no|without|nothing|isnt|isn't|hate|dislike|avoid|don't (?:eat|like|want)|"
    r"dont (?:eat|like|want)|less)\s+(?:too\s+|very\s+|so\s+|any\s+|anything\s+|really\s+)*"
    r"([a-z]+)(?:\s+(?:or|and|,)\s+([a-z]+))?"
)


@dataclass
class Facets:
    wanted: list[tuple[str, str]] = field(default_factory=list)
    avoided: list[tuple[str, str]] = field(default_factory=list)
    #: The query without its negated parts, which is what gets embedded.
    remainder: str = ""

    @property
    def active(self) -> bool:
        return bool(self.wanted or self.avoided)

    def allows(self, cut: Cut) -> bool:
        return all(_has(cut, *w) for w in self.wanted) and not any(
            _has(cut, *a) for a in self.avoided
        )

    def labels(self) -> list[str]:
        return [_label(v) for _, v in self.wanted] + [f"not {_label(v)}" for _, v in self.avoided]


def _label(value: str) -> str:
    return {"high": "fatty", "none": "no seafood"}.get(value, value)


def _has(cut: Cut, kind: str, value: str) -> bool:
    if kind == "flavor":
        return value in cut.flavor
    if kind == "texture":
        return value in cut.texture
    if kind == "fat":
        return cut.fat >= 3
    if kind == "seafood":
        return cut.family in SEAFOOD_FREE
    if value == "cooked":
        return cut.preparation in COOKED
    return cut.preparation not in COOKED


def read_facets(query: str) -> Facets:
    text = query.lower().replace("’", "'")
    facets = Facets()

    def drop(match: re.Match[str]) -> str:
        known = [WORDS[w] for w in match.groups() if w in WORDS]
        facets.avoided.extend(k for k in known if k not in facets.avoided)
        return " " if known else match.group(0)

    text = NEGATION.sub(drop, text)
    if re.search(r"\b(?:vegetarian|no seafood|no fish|seafood.free)\b", text):
        facets.wanted.append(("seafood", "none"))
    if re.search(r"\b(?:fully cooked|cooked)\b", text):
        facets.wanted.append(("preparation", "cooked"))
    facets.remainder = re.sub(r"\s+", " ", text).strip(" ,.")
    return facets
