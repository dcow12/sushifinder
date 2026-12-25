"""Craving search over real restaurants.

A restaurant only matches when its own menu names the fish. Sushi places whose
menu nobody has read are counted and listed apart, never presented as a match.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

from ..ontology import Ontology
from ..query import normalize
from ..reader.vocabulary import read_preparation
from ..schemas import Match
from ..search import RANK, Craving, SearchService
from .models import (
    PlaceCard,
    PlaceFilters,
    PlaceLine,
    PlacePackage,
    PlaceResult,
    PlaceSearch,
    Point,
    Spread,
    Where,
)
from .store import RealData
from .where import NEARBY, Found, Places

#: Words that ask for a kind of place, not for a fish.
KINDS = {
    "Omakase": re.compile(r"\b(?:omakase|chef s choice)\b"),
    "Revolving sushi": re.compile(r"\b(?:revolving|conveyor(?: belt)?|kaiten|rotating)\b"),
    "Hibachi and steakhouse": re.compile(r"\b(?:hibachi|teppanyaki|steakhouse)\b"),
    "Counter in a store": re.compile(r"\b(?:grocery(?: store)?|supermarket)\b"),
}
PACKAGE_KIND = "All you can eat"
BOTH = re.compile(r"\b(?:both|as well as)\b")
PAGE = 30
UNREAD_PAGE = 12


@dataclass(frozen=True)
class Asked:
    q: str = ""
    #: A place name or ZIP from the location field. It wins over one in the sentence.
    near: str | None = None
    #: Where the visitor is, when they shared it. Wins over everything.
    spot: tuple[float, float] | None = None
    #: The visible part of the map: south, north, west, east.
    box: tuple[float, float, float, float] | None = None
    overrides: Mapping[str, str | None] | None = None
    kind: str | None = None
    offset: int = 0
    #: All results with all their lines, for checking alerts.
    everything: bool = False


class PlaceSearchService:
    def __init__(
        self, data: RealData, places: Places, search: SearchService, ontology: Ontology
    ) -> None:
        self._data = data
        self._places = places
        self._search = search
        self._ontology = ontology

    def search(self, asked: Asked) -> PlaceSearch:
        found = self._places.read(asked.q)
        text = found.rest if found else asked.q
        if asked.near:
            found = self._places.named(asked.near) or found
        if asked.spot:
            here = Where(label="your location", kind="point", lat=asked.spot[0], lng=asked.spot[1])
            found = Found(here, None, text)

        kind, text = self._kind(asked.kind, text)
        all_of = BOTH.search(normalize(text)) is not None
        craving = self._search.understand(
            BOTH.sub(" ", text.lower()), asked.overrides, self._data.cuts_on_menus()
        )
        filters = PlaceFilters(**craving.filters.model_dump(), kind=kind)
        if (asked.overrides or {}).get("mode") == "both":
            filters.mode = "both"
        point = found is not None and found.where.kind == "point"
        said_any = (asked.overrides or {}).get("mi") == "any"
        if point and filters.max_distance is None and not said_any and not asked.box:
            filters.max_distance = NEARBY

        center = (found.where.lat, found.where.lng) if found and point else None
        cards = self._data.cards(
            center=center,
            miles=filters.max_distance if center else None,
            box=asked.box,
            counties=None if asked.box or not found else found.counties,
        )
        if kind:
            cards = [c for c in cards if c.kind == kind]
        by_id = {c.id: c for c in cards}

        # "Aburi" is not a fish, so the reader reports it as unknown.
        unknown = craving.parsed.unknown
        style_of = {word: read_preparation(word) for word in unknown}
        preparation = next((p for p in style_of.values() if p), None)
        if preparation:
            unknown = [word for word in unknown if style_of[word] != preparation]

        def answer(limits: PlaceFilters) -> list[PlaceResult]:
            if craving.browsing:
                return self._browse(cards, limits)
            most = None if asked.everything else 6
            return self._answers(by_id, craving, limits, all_of, preparation, most)

        results = answer(filters)
        results.sort(key=_order(filters.sort))
        free = filters.model_copy(update={"max_piece_price": None, "max_ayce_price": None})
        spread = _spread(results if free == filters else answer(free))

        matched = {r.place.id for r in results}
        rest = [c for c in cards if c.id not in matched and c.level == "sushi"]
        answerable = craving.browsing or any(m != "related" for m in craving.matches.values())
        unread = (
            [c for c in rest if c.menu.status != "read"]
            if answerable and not craving.strict
            else []
        )
        if craving.browsing:
            # All-you-can-eat places whose price nobody has read may still fit, and so may
            # those that only go by the name. One that says it stopped does not.
            wants_package = filters.mode == "ayce" or filters.max_ayce_price is not None
            priced = self._packages(rest) if wants_package else {}
            unread = [c for c in rest if wants_package and _may_offer(c) and c.id not in priced]
        unread.sort(key=lambda c: (c.status != "open", _miles(c), -c.source_count, c.name.lower()))

        cuts = [c for c, m in craving.matches.items() if m != "related"]
        return PlaceSearch(
            query=asked.q,
            where=found.where if found else None,
            filters=filters,
            craving=cuts,
            all_of=all_of and len(self._parts(craving)) > 1,
            unknown=unknown,
            preparation=preparation,
            excluded=craving.parsed.excluded,
            absent=craving.parsed.absent,
            answerable=answerable,
            understood=craving.found.facets.labels() if craving.found else [],
            results=results if asked.everything else results[asked.offset : asked.offset + PAGE],
            total=len(results),
            unread=unread[:UNREAD_PAGE],
            unread_total=len(unread),
            unconfirmed=sum(not _settled(c, filters.mode) for c in rest),
            without=0 if craving.browsing else len(rest) - len(unread) if answerable else 0,
            points=[
                *(
                    Point(
                        id=r.place.id,
                        name=r.place.name,
                        lat=r.place.lat,
                        lng=r.place.lng,
                        kind="related" if r.match == "related" else "match",
                        per_piece=r.per_piece,
                        formats=r.place.formats,
                    )
                    for r in results
                ),
                *(
                    Point(
                        id=c.id, name=c.name, lat=c.lat, lng=c.lng, kind="unread", formats=c.formats
                    )
                    for c in unread
                ),
            ],
            spread=spread,
        )

    @staticmethod
    def _kind(chosen: str | None, text: str) -> tuple[str | None, str]:
        """A kind of place from the filter or the sentence, and the sentence without it."""
        plain = normalize(text)
        for kind, pattern in KINDS.items():
            if pattern.search(plain):
                return (None if chosen == "any" else chosen or kind), pattern.sub(" ", plain)
        return (None if chosen == "any" else chosen), text

    def _browse(self, cards: list[PlaceCard], filters: PlaceFilters) -> list[PlaceResult]:
        """No fish was named, so the places themselves are the answer."""
        packages = self._packages(cards)
        results = []
        for card in cards:
            offers = _affordable(packages.get(card.id, []), filters)
            if not _sold_as_asked(card, filters.mode, bool(packages.get(card.id))):
                continue
            if not offers and filters.max_ayce_price is not None:
                continue
            results.append(
                PlaceResult(
                    place=card,
                    match="browse",
                    packages=offers if filters.mode != "alacarte" else [],
                )
            )
        return results

    def _answers(
        self,
        cards: dict[str, PlaceCard],
        craving: Craving,
        filters: PlaceFilters,
        all_of: bool,
        preparation: str | None,
        most: int | None = 6,
    ) -> list[PlaceResult]:
        matches = craving.matches
        lines = self._data.lines(matches) if matches else {}
        package_only = craving.strict or filters.mode == "ayce"
        packages = self._packages(cards.values()) if filters.mode != "alacarte" else {}
        parts = self._parts(craving) if all_of else []
        results = []
        for card in cards.values():
            known = packages.get(card.id, [])
            if filters.mode == "both" and not _sold_as_asked(card, "both", bool(known)):
                continue
            fit = [
                line
                for line in lines.get(card.id, [])
                if _fits(line, filters)
                and (preparation is None or line.preparation == preparation)
                and craving.allows(self._ontology.by_id[line.cut], line.preparation)
                and not (filters.mode == "alacarte" and _only_in_package(card, line))
            ]
            named = {line.cut for line in fit}
            if not craving.strict and len(parts) > 1 and not all(named & part for part in parts):
                continue
            asked = {cut for cut, match in matches.items() if match in ("direct", "meaning")}
            affordable = _affordable(known, filters)
            if filters.mode == "both" and filters.max_ayce_price is not None and not affordable:
                continue
            offers = [p for p in affordable if asked.intersection(p.includes)]
            if craving.strict:
                # A line can substantiate a requested style, never a quantity.
                if filters.style or preparation or filters.max_piece_price is not None:
                    asked &= named
                else:
                    asked = {c for c in asked if craving.allows(self._ontology.by_id[c], None)}
                proven = []
                for offer in offers:
                    cuts = [
                        c
                        for c, proof in offer.allowances.items()
                        if c in asked and proof.state == "unlimited"
                    ]
                    if cuts and all(part.intersection(cuts) for part in parts):
                        proven.append(
                            offer.model_copy(
                                update={
                                    "includes": cuts,
                                    "allowances": {c: offer.allowances[c] for c in cuts},
                                }
                            )
                        )
                if not proven:
                    continue
                offers = proven
                fit = []
            inferred = False
            if not offers and named & asked:
                # The package names no fish, but the menu it is sold with does.
                offers = [p for p in affordable if not p.includes and not asked & set(p.excludes)]
                inferred = bool(offers)
            # It says it serves all you can eat, without a price that was read.
            unpriced = bool(
                package_only
                and filters.max_ayce_price is None
                and named & asked
                and not known
                and card.formats
                and card.formats.offers_ayce
            )
            inferred = inferred or unpriced
            if not offers and not unpriced and (package_only or not fit):
                continue
            ranks = [matches[line.cut] for line in fit]
            ranks += [matches[c] for p in offers for c in p.includes if c in matches]
            best: Match = min(ranks, key=lambda m: RANK[m])
            fit = [line for line in fit if (matches[line.cut] == "related") == (best == "related")]
            fit.sort(key=lambda x: (RANK[matches[x.cut]], x.style == "roll", _cost(x), x.name))
            reason = craving.reasons.get(fit[0].cut) if fit else None
            if craving.strict:
                first = next(c for p in offers for c in p.includes if matches[c] == best)
                reason = craving.reasons.get(first)
            counted = [] if package_only else fit
            prices = [p for line in counted if (p := line.per_piece) is not None]
            results.append(
                PlaceResult(
                    place=card,
                    match=best,
                    reason=reason,
                    lines=fit[:most],
                    packages=offers,
                    inferred=inferred,
                    per_piece=round(min(prices), 4) if prices else None,
                )
            )
        return results

    def _packages(self, cards: Iterable[PlaceCard]) -> dict[str, list[PlacePackage]]:
        """Set prices, without those of places that say they stopped for now."""
        return self._data.packages([c.id for c in cards if not _stopped(c)])

    @staticmethod
    def _parts(craving: Craving) -> list[set[str]]:
        """The cuts behind each fish that was named: yellowtail, and fatty tuna."""
        named = [t for t in craving.parsed.terms if t.cuts and not t.qualifier]
        return [set(t.cuts) for t in named]


def _spread(results: list[PlaceResult], most: int = 400) -> Spread:
    direct = [r for r in results if r.match != "related"][:most]
    return Spread(
        pieces=[r.per_piece for r in direct if r.per_piece is not None],
        packages=[r.packages[0].price for r in direct if r.packages],
        miles=[r.place.distance_mi for r in direct if r.place.distance_mi is not None],
    )


def _fits(line: PlaceLine, filters: PlaceFilters) -> bool:
    if filters.style and line.style != filters.style:
        return False
    if filters.max_piece_price is None:
        return True
    # Without a piece count the whole order is the most one piece can cost.
    cost = line.per_piece or line.price
    return cost is not None and cost <= filters.max_piece_price


def _stopped(card: PlaceCard) -> bool:
    found = card.formats
    return found is not None and found.ayce is not None and found.ayce.state != "yes"


def _sold_as_asked(card: PlaceCard, mode: str, has_package: bool) -> bool:
    """Whether this place is known to sell sushi the way that was asked for."""
    found = card.formats
    ayce = (found is not None and found.offers_ayce) or has_package
    # A price next to a fish may be for a roll or a starter, so only a confirmed claim counts.
    pieces = found is not None and found.offers_pieces
    if mode == "ayce":
        return ayce
    if mode == "alacarte":
        return pieces
    return ayce and pieces if mode == "both" else True


def _only_in_package(card: PlaceCard, line: PlaceLine) -> bool:
    """A dish without a price at a place that is only known for all you can eat."""
    found = card.formats
    return bool(found and found.offers_ayce and not found.offers_pieces and line.price is None)


def _may_offer(card: PlaceCard) -> bool:
    found = card.formats
    if found and found.ayce:
        return found.ayce.state == "yes"
    return card.kind == PACKAGE_KIND


def _settled(card: PlaceCard, mode: str) -> bool:
    """Whether research has an answer to what was asked, yes or no."""
    if mode == "any":
        return True
    found = card.formats
    claims = {
        "ayce": [found and found.ayce],
        "alacarte": [found and found.by_piece],
        "both": [found and found.ayce, found and found.by_piece],
    }[mode]
    return all(claims) or any(claim and claim.state != "yes" for claim in claims)


def _affordable(packages: list[PlacePackage], filters: PlaceFilters) -> list[PlacePackage]:
    cap = filters.max_ayce_price
    return sorted(
        (p for p in packages if cap is None or p.price <= cap), key=lambda p: (p.price, p.id)
    )


def _cost(line: PlaceLine) -> float:
    return line.per_piece or line.price or float("inf")


def _miles(card: PlaceCard) -> float:
    return card.distance_mi if card.distance_mi is not None else 0.0


def _order(sort: str):
    def key(r: PlaceResult) -> tuple:
        card = r.place
        far = float("inf")
        price = r.per_piece if r.per_piece is not None else far
        package = min((p.price for p in r.packages), default=far)
        known = (card.status != "open", card.level != "sushi", card.menu.status != "read")
        tail = (_miles(card), -card.source_count, card.name.lower(), card.id)
        related = r.match == "related"
        if sort == "price":
            return (related, price, package, *known, *tail)
        if sort == "distance":
            return (related, *tail)
        if sort == "verified":
            read = card.menu.read_on or ""
            return (related, *(-int(d) for d in (read or "0-0-0").split("-")), *tail)
        if r.match == "browse":
            return (*known, *tail)
        return (RANK[r.match], price, package, *known, *tail)

    return key
