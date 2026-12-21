"""Decides whether a record is a sushi place, and says on what grounds.

Nothing is inferred. A place counts as serving sushi when its name or a source
says so. Japanese restaurants without such a word are kept, but marked as
unconfirmed. Everything else is left out and counted.
"""

from __future__ import annotations

import re
from typing import NamedTuple

from ..real.models import Level
from .records import Record

SUSHI_NAME = re.compile(r"\b(?:sushi|omakase|sashimi|nigiri|temaki)|sushi\b|寿司|鮨", re.I)
#: Words that make a name about something else than a place to eat.
OTHER_BUSINESS = re.compile(
    r"\b(?:locker|cycles?|agency|tattoo|academy|class(?:es)?|suppl(?:y|ies)|wholesale|"
    r"distribut\w+|catering|equipment|school|spa|massage|nails?|salon|matsuri|festival|"
    r"cooler|consult\w+|plumbing|realty)\b",
    re.I,
)
#: Left over from a listing that was closed or never real.
LEFTOVER = re.compile(r"\b(?:failed|closed|test|deleted|duplicate|do not use)\b", re.I)
JAPANESE = {"japanese", "japanese_restaurant", "hibachi", "teppanyaki", "izakaya", "sake_bar"}
#: Common in the same searches, but not evidence of sushi, even when the name says "sushi bowl".
BOWLS = {"poke", "poke_restaurant", "ramen", "ramen_restaurant"}
FOOD = re.compile(
    r"restaurant|food|cafe|bar|buffet|deli|grocery|supermarket|cater|steak|sushi|japanese|asian|"
    r"poke|eatery|seafood|kitchen"
)

KINDS: list[tuple[str, re.Pattern[str]]] = [
    ("Omakase", re.compile(r"\bomakase\b", re.I)),
    ("Revolving sushi", re.compile(r"\b(?:revolving|conveyor|kaiten|kura)\b", re.I)),
    ("All you can eat", re.compile(r"\b(?:all you can eat|ayce|buffet)\b|buffet", re.I)),
]
#: Chains that run counters inside supermarkets.
COUNTERS = re.compile(
    r"\b(?:snowfox|zenshi|bento sushi|genji|hissho|ace sushi|sushi avenue|kikka)\b", re.I
)
GROCERS = {"asian_grocery_store", "grocery_store", "supermarket", "grocery", "convenience_store"}


class Verdict(NamedTuple):
    level: Level | None
    #: In words, for the page that shows the place.
    evidence: str
    #: Set when a person should look before the place is listed.
    doubt: str | None = None


def classify(record: Record) -> Verdict:
    named = SUSHI_NAME.search(record.name) is not None
    categories = set(record.categories)
    if OTHER_BUSINESS.search(record.name):
        return Verdict(None, "The name points to another kind of business")
    if LEFTOVER.search(record.name):
        doubt = "The name says it is closed or not real"
        return Verdict(None, "The name says it is closed or not real", doubt)
    if categories and not any(FOOD.search(c) for c in categories):
        doubt = "The name says sushi, the category does not" if named else None
        return Verdict(None, "Not listed as a place to eat", doubt)
    if "sushi" in categories:
        return Verdict("sushi", "OpenStreetMap lists sushi")
    if "sushi_restaurant" in categories:
        return Verdict("sushi", "Overture Maps lists it as a sushi restaurant")
    if named and not categories & BOWLS:
        return Verdict("sushi", "Its name says so")
    if named or categories & JAPANESE:
        return Verdict("japanese", "Listed as Japanese")
    return Verdict(None, "No source mentions sushi")


def kind_of(names: list[str], categories: set[str]) -> str | None:
    """What sort of place it is, only when a name or category says it."""
    text = " ".join(names)
    if COUNTERS.search(text) or categories & GROCERS:
        return "Counter in a store"
    for kind, pattern in KINDS:
        if pattern.search(text):
            return kind
    if "buffet_restaurant" in categories:
        return "All you can eat"
    if categories & {"hibachi", "teppanyaki"} or re.search(r"hibachi|steak ?house", text, re.I):
        return "Hibachi and steakhouse"
    if any(re.search(r"thai|chinese|korean|asian|fusion|vietnamese", c) for c in categories):
        return "Asian fusion"
    return None
