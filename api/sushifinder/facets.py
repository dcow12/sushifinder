"""Plain-word constraints that vector search is bad at.

Embeddings place "not briny" right next to "briny", so anything negated, and
the difference between raw and cooked, is read with rules and applied to the
attributes in the craving map.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from .query import normalize
from .schemas import Cut

COOKED = {"grilled", "poached", "simmered"}
SEAFOOD_FREE = {"egg"}
#: Ways a menu line can say its fish is made, besides plain.
PREPARATIONS = ("raw", "cured", "torched", "grilled", "simmered", "poached")

#: Everyday words for the attributes used in the craving map.
WORDS: dict[str, tuple[str, str]] = {
    word: (kind, value)
    for (kind, value), words in {
        ("flavor", "briny"): "briny salty fishy ocean oceany",
        ("flavor", "sweet"): "sweet sugary",
        ("flavor", "smoky"): "smoky smokey charred",
        ("flavor", "tangy"): "tangy sour vinegary vinegar acidic",
        ("flavor", "rich"): "rich heavy",
        ("flavor", "mild"): "mild bland subtle",
        ("flavor", "buttery"): "buttery butter",
        ("flavor", "clean"): "clean light refreshing delicate",
        ("texture", "chewy"): "chewy rubbery tough",
        ("texture", "creamy"): "creamy mushy slimy custardy",
        ("texture", "melting"): "melting",
        ("texture", "popping"): "popping bursting poppy",
        ("texture", "firm"): "firm",
        ("texture", "crisp"): "crisp crunchy",
        ("fat", "high"): "fatty greasy oily",
        ("preparation", "raw"): "raw uncooked",
        ("preparation", "cooked"): "cooked",
        ("preparation", "torched"): "torched aburi seared flamed",
        ("preparation", "cured"): "cured pickled marinated",
        ("preparation", "grilled"): "grilled broiled barbecue barbecued bbq",
        ("preparation", "smoked"): "smoked",
    }.items()
    for word in words.split()
}

NEGATION = re.compile(
    r"\b(?:not|no|without|nothing|isnt|isn t|hates?|dislikes?|avoid|scared of|afraid of|"
    r"(?:do not|don t|dont|can t|cant|cannot) (?:eat|like|want)|less)\s+"
    r"(?:too\s+|very\s+|so\s+|any\s+|anything\s+|really\s+|eating\s+)*"
    r"([a-z]+)(?:\s+(?:or|and|,)\s+([a-z]+))?"
)


@dataclass
class Facets:
    wanted: list[tuple[str, str]] = field(default_factory=list)
    avoided: list[tuple[str, str]] = field(default_factory=list)
    #: Attributes named in passing. They raise a cut without ruling others out.
    mentioned: list[tuple[str, str]] = field(default_factory=list)
    #: The query without its negated parts, which is what gets embedded.
    remainder: str = ""

    @property
    def active(self) -> bool:
        return bool(self.wanted or self.avoided)

    def allows(self, cut: Cut) -> bool:
        return all(_has(cut, *w) for w in self.wanted) and not any(
            _has(cut, *a) for a in self.avoided
        )

    def could_allow(self, cut: Cut) -> bool:
        """Whether some menu could make this cut in a way that fits."""
        return self.allows(cut) or any(self.allows_line(cut, p) for p in PREPARATIONS)

    def allows_line(self, cut: Cut, preparation: str | None) -> bool:
        """Whether a menu line fits, going by how that menu says it is made."""
        return self.allows(
            cut.model_copy(update={"preparation": preparation}) if preparation else cut
        )

    def liked(self, cut: Cut) -> int:
        """How many of the mentioned attributes a cut has."""
        return sum(_has(cut, *m) for m in self.mentioned)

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
    if kind == "diet":
        return False  # Nothing on the craving map is vegan.
    if kind == "seafood":
        return cut.family in SEAFOOD_FREE
    if value == "cooked":
        return cut.preparation in COOKED
    if value == "raw":
        return cut.preparation not in COOKED
    return cut.preparation == value


def read_facets(query: str) -> Facets:
    text = normalize(query)
    facets = Facets()

    def drop(match: re.Match[str]) -> str:
        known = [WORDS[w] for w in match.groups() if w in WORDS]
        facets.avoided.extend(k for k in known if k not in facets.avoided)
        return " " if known else match.group(0)

    text = NEGATION.sub(drop, text)
    if re.search(r"\b(?:low fat|lean|not fatty)\b", text):
        facets.avoided.append(("fat", "high"))
        text = re.sub(r"\b(?:low fat|lean)\b", " ", text)
    if re.search(r"\bvegan\b", text):
        facets.wanted.append(("diet", "vegan"))
    if re.search(r"\b(?:vegetarian|no seafood|no fish|seafood free)\b", text):
        facets.wanted.append(("seafood", "none"))
    if re.search(r"\b(?:fully cooked|cooked)\b", text):
        facets.wanted.append(("preparation", "cooked"))
    for word in re.findall(r"[a-z]+", text):
        if word in WORDS and WORDS[word] not in facets.wanted + facets.mentioned:
            facets.mentioned.append(WORDS[word])
    # The embedding model does not know the Japanese word.
    text = re.sub(r"\baburi\b", "torched", text)
    facets.remainder = re.sub(r"\s+", " ", text).strip(" ,.")
    return facets
