"""Reads the place out of a sentence: "uni in northern virginia", "toro near 22030".

Every name comes from Census files or from data/real/areas.json, so no geocoding
service sees what people look for.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from statistics import mean

from ..query import normalize
from .models import Where

STATES = {
    "VA": ("Virginia", ("virginia", "va")),
    "MD": ("Maryland", ("maryland", "md")),
    "DC": (
        "Washington, D.C.",
        ("washington dc", "washington d c", "district of columbia", "d c", "dc"),
    ),
}
#: Miles around a town or ZIP code when the sentence gives no distance.
NEARBY = 10.0
#: Town names that are also food, cuts or everyday words in a search.
NOT_TOWNS = frozenset({"rice", "best", "deal", "price", "both", "cheap", "fishing creek", "tuna"})
BEFORE = r"(?:in|near|around|at|by|to|of|outside|from)"
FORMS = (" county", " city")


@dataclass(frozen=True)
class Found:
    where: Where
    #: Limits the search to these counties. Null for a point.
    counties: frozenset[str] | None
    #: The sentence without the place.
    rest: str


class Places:
    """Every place name the search understands."""

    def __init__(self, folder: Path) -> None:
        centers = json.loads((folder / "centers.json").read_text(encoding="utf-8"))
        counties = json.loads((folder / "coverage.json").read_text(encoding="utf-8"))["counties"]
        areas = json.loads((folder / "areas.json").read_text(encoding="utf-8"))["areas"]
        self._zips: dict[str, tuple[float, float]] = {
            code: (lat, lng) for code, (lat, lng) in centers["zips"].items()
        }
        self._by_name = {f"{c['name']}, {c['state']}": c["geoid"] for c in counties}
        self._names: dict[str, tuple[Where, frozenset[str] | None]] = {}

        def add(name: str, where: Where, limits: frozenset[str] | None = None) -> None:
            self._names.setdefault(name, (where, limits))

        middles = {c["geoid"]: (c["lat"], c["lng"]) for c in counties}

        def middle(geoids: frozenset[str]) -> tuple[float, float]:
            spots = [middles[g] for g in geoids]
            return round(mean(s[0] for s in spots), 4), round(mean(s[1] for s in spots), 4)

        for area in areas:
            geoids = frozenset(self._by_name[name] for name in area["counties"])
            lat, lng = middle(geoids)
            for name in area["names"]:
                add(name, Where(label=area["label"], kind="area", lat=lat, lng=lng), geoids)
        for state, (label, names) in STATES.items():
            geoids = frozenset(c["geoid"] for c in counties if c["state"] == state)
            lat, lng = middle(geoids)
            for name in names:
                add(name, Where(label=label, kind="area", lat=lat, lng=lng), geoids)
        # A town goes before a county of the same name, and "Fairfax, VA" before "Fairfax".
        towns = sorted(centers["towns"], key=lambda t: (t[0], t[1] != "VA"))
        for town, state, lat, lng in towns:
            where = Where(label=f"{town}, {state}", kind="point", lat=lat, lng=lng)
            plain = normalize(town)
            add(f"{plain} {state.lower()}", where)
            add(f"{plain} {STATES[state][1][0]}", where)
            if plain not in NOT_TOWNS:
                add(plain, where)
        for county in counties:
            where = Where(
                label=f"{county['name']}, {county['state']}",
                kind="area",
                lat=county["lat"],
                lng=county["lng"],
            )
            plain, only = normalize(county["name"]), frozenset({county["geoid"]})
            add(f"{plain} {county['state'].lower()}", where, only)
            add(plain, where, only)
        self._longest = max(len(name.split()) for name in self._names)

    def named(self, name: str) -> Found | None:
        """A place given on its own, as from the location field."""
        plain = normalize(name)
        if re.fullmatch(r"\d{5}", plain) and plain in self._zips:
            return self._zip(plain, "")
        if plain in self._names:
            where, counties = self._names[plain]
            return Found(where, counties, "")
        return None

    def read(self, query: str) -> Found | None:
        """The first place in the sentence, and the sentence without it."""
        words = query.replace(",", " ").split()
        plain = [normalize(word) for word in words]
        for index, word in enumerate(plain):
            if re.fullmatch(r"\d{5}", word) and word in self._zips:
                start = self._from(plain, index)
                return self._zip(word, " ".join(words[:start] + words[index + 1 :]))
        best: tuple[int, int, str] | None = None
        for start in range(len(plain)):
            introduced = start > 0 and re.fullmatch(BEFORE, plain[start - 1]) is not None
            for size in range(min(self._longest, len(plain) - start), 0, -1):
                name = " ".join(plain[start : start + size])
                if name not in self._names:
                    continue
                # Without "in" or "near", a name only counts at the end: "otoro arlington".
                last = start + size == len(plain) and (start > 0 or size == len(plain))
                if (introduced or last) and (best is None or size > best[1]):
                    best = (start, size, name)
                break
        if best is None:
            return None
        start, size, name = best
        where, counties = self._names[name]
        kept = words[: self._from(plain, start)] + words[start + size :]
        return Found(where, counties, " ".join(kept))

    def suggest(self, text: str, limit: int = 6) -> list[str]:
        """Labels that start with what was typed."""
        plain = normalize(text)
        if re.fullmatch(r"\d{2,5}", plain):
            return [code for code in self._zips if code.startswith(plain)][:limit]
        labels = [w.label for name, (w, _) in self._names.items() if name.startswith(plain)]
        return list(dict.fromkeys(labels))[:limit] if len(plain) > 1 else []

    def _zip(self, code: str, rest: str) -> Found:
        lat, lng = self._zips[code]
        return Found(Where(label=f"ZIP {code}", kind="point", lat=lat, lng=lng), None, rest)

    @staticmethod
    def _from(plain: list[str], start: int) -> int:
        """Where the phrase begins, with the word that introduces it: "close to", "near"."""
        if start >= 2 and " ".join(plain[start - 2 : start]) in ("close to", "zip code"):
            return start - 2
        if start >= 1 and (re.fullmatch(BEFORE, plain[start - 1])):
            return start - 1
        return start
