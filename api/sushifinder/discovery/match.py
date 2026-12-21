"""Finds records that describe the same restaurant.

Two records are the same place when they are close together and share a name, a
phone number or a site. A near miss is not merged. It is reported, so a person
can decide.
"""

from __future__ import annotations

import difflib
import re
import unicodedata
from collections import defaultdict
from collections.abc import Iterator
from typing import NamedTuple

from ..geo import MILES_PER_DEGREE, haversine_miles
from .records import Record, site_of

#: Names have to agree within this distance. A mall can hold two counters of one chain.
SAME_MILES = 0.19
#: The same phone or street address may sit further apart when a source placed it badly.
FAR_MILES = 1.2
CELL = 0.02  # degrees, larger than FAR_MILES in both directions at this latitude

GENERIC = frozenset(
    """a and at bar bistro cafe carry co company cuisine express fusion grill hibachi house inc
    japanese japan kitchen llc lounge n of out restaurant roll ramen sashimi seafood steak
    steakhouse sushi teriyaki thai the to asian chinese korean corp dc md va""".split()
)
STREET_WORDS = {
    "street": "st", "avenue": "ave", "road": "rd", "drive": "dr", "boulevard": "blvd",
    "highway": "hwy", "parkway": "pkwy", "place": "pl", "court": "ct", "lane": "ln",
    "square": "sq", "circle": "cir", "pike": "pike", "turnpike": "tpke", "plaza": "plz",
    "terrace": "ter", "center": "ctr", "north": "n", "south": "s", "east": "e", "west": "w",
    "northwest": "nw", "northeast": "ne", "southwest": "sw", "southeast": "se",
}  # fmt: skip


class NearMiss(NamedTuple):
    a: Record
    b: Record
    reason: str


def words(name: str) -> list[str]:
    plain = unicodedata.normalize("NFD", name.lower())
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    plain = re.sub(r"['’`]s?\b", "", plain)
    return re.findall(r"[a-z0-9]+", plain)


def name_score(a: str, b: str) -> float:
    """1 for the same name. Words such as "sushi" and "restaurant" count for little."""
    wa, wb = words(a), words(b)
    if wa == wb:
        return 1.0
    ka, kb = [w for w in wa if w not in GENERIC], [w for w in wb if w not in GENERIC]
    if not ka or not kb:
        return difflib.SequenceMatcher(None, " ".join(wa), " ".join(wb)).ratio() * 0.9
    ja, jb = "".join(ka), "".join(kb)
    if ja == jb:
        return 0.97
    if set(ka) <= set(kb) or set(kb) <= set(ka):
        return 0.9
    return difflib.SequenceMatcher(None, ja, jb).ratio()


def street_key(street: str | None) -> str | None:
    """House number and street in one spelling: "1915 I Street NW, #2" is "1915 i st nw"."""
    if not street:
        return None
    text = re.split(r",|#|\b(?:suite|ste|unit|apt|floor|fl)\b", street.lower())[0]
    parts = [STREET_WORDS.get(w, w) for w in re.findall(r"[a-z0-9]+", text)]
    return " ".join(parts) if len(parts) >= 2 and parts[0][0].isdigit() else None


def compare(a: Record, b: Record) -> tuple[bool, str | None]:
    """Whether two records are one place, or else why they might be."""
    miles = haversine_miles(a.lat, a.lng, b.lat, b.lng)
    if miles > FAR_MILES:
        return False, None
    score = name_score(a.name, b.name)
    phone = bool(a.phone) and a.phone == b.phone
    street_a, street_b = street_key(a.street), street_key(b.street)
    street = street_a is not None and street_a == street_b
    site = site_of(a.website) is not None and site_of(a.website) == site_of(b.website)
    if score >= 0.82 and (miles <= SAME_MILES or street or phone):
        return True, None
    if phone and (street or miles <= SAME_MILES) and score >= 0.4:
        return True, None
    if street and site:
        return True, None
    if street and miles <= SAME_MILES and score < 0.82:
        return False, "Same address, different name"
    if phone:
        return False, "Same phone number, different name or place"
    if score >= 0.82 and miles <= 0.5:
        return False, "Same name less than half a mile apart"
    return False, None


def _pairs(records: list[Record]) -> Iterator[tuple[int, int]]:
    """Pairs close enough to compare, each once."""
    assert CELL * MILES_PER_DEGREE > FAR_MILES
    grid: dict[tuple[int, int], list[int]] = defaultdict(list)
    for index, record in enumerate(records):
        grid[int(record.lat // CELL), int(record.lng // (CELL * 1.4))].append(index)
    for (row, column), members in grid.items():
        around = [
            i
            for r in (row - 1, row, row + 1)
            for c in (column - 1, column, column + 1)
            for i in grid.get((r, c), [])
        ]
        for i in members:
            for j in around:
                if i < j:
                    yield i, j


def group(records: list[Record]) -> tuple[list[list[Record]], list[NearMiss]]:
    """Records by restaurant, and the pairs that came close."""
    parent = list(range(len(records)))

    def root(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    near: list[tuple[int, int, str]] = []
    for i, j in _pairs(records):
        same, reason = compare(records[i], records[j])
        if same:
            parent[root(j)] = root(i)
        elif reason:
            near.append((i, j, reason))
    groups: dict[int, list[Record]] = defaultdict(list)
    for index, record in enumerate(records):
        groups[root(index)].append(record)
    misses = [NearMiss(records[i], records[j], why) for i, j, why in near if root(i) != root(j)]
    return list(groups.values()), misses
