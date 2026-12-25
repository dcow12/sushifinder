"""Craving search: names first, then meaning, then close cousins."""

from __future__ import annotations

import logging
from collections.abc import Mapping
from dataclasses import dataclass
from functools import cmp_to_key

from .ontology import Ontology
from .query import ParsedQuery, QueryReader
from .schemas import (
    AyceResult,
    Cut,
    Exclusion,
    Filters,
    Match,
    Meaning,
    PieceResult,
    ResultBase,
    SearchResponse,
)
from .semantic import MeaningMatch, SemanticIndex
from .store import Store

log = logging.getLogger(__name__)

RANK: dict[Match, int] = {"direct": 0, "browse": 0, "meaning": 1, "related": 2}


@dataclass(frozen=True)
class Craving:
    """A sentence, read."""

    parsed: ParsedQuery
    filters: Filters
    found: MeaningMatch | None
    #: How well each cut answers, for every cut that does.
    matches: dict[str, Match]
    reasons: dict[str, str]
    #: No fish was named, so everything answers.
    browsing: bool

    @property
    def strict(self) -> bool:
        return self.parsed.unlimited and not self.browsing and bool(self.matches)

    def allows(self, cut: Cut, preparation: str | None) -> bool:
        """Whether a menu line meets constraints such as "nothing raw"."""
        return self.found is None or self.found.facets.allows_line(cut, preparation)


class SearchService:
    def __init__(self, store: Store, ontology: Ontology, semantic: SemanticIndex | None) -> None:
        self._store = store
        self._ontology = ontology
        self._reader = QueryReader(ontology)
        self._semantic = semantic

    def search(
        self,
        query: str,
        overrides: Mapping[str, str | None] | None = None,
        only_items: set[str] | None = None,
        visitor: str | None = None,
    ) -> SearchResponse:
        """Search the menus. With only_items, consider just those lines and no packages."""
        craving = self.understand(query, overrides, self._store.cuts_on_menus())
        parsed, filters, found = craving.parsed, craving.filters, craving.found
        matches, reasons, browsing = craving.matches, craving.reasons, craving.browsing
        meaning = Meaning(
            used=found is not None,
            cuts=found.cuts if found else [],
            understood=found.facets.labels() if found else [],
            off_topic=found.off_topic if found else False,
        )
        response = SearchResponse(
            query=query,
            filters=filters,
            results=[],
            exclusions=[],
            unknown=parsed.unknown,
            excluded=parsed.excluded,
            absent=parsed.absent,
            meaning=meaning,
            answerable=browsing or any(match != "related" for match in matches.values()),
        )
        if not matches and not browsing:
            return response

        origin = self._store.origin()
        nearby = {
            r.id: r
            for r in self._store.restaurants_near(
                origin.lat, origin.lng, filters.max_distance, visitor
            )
        }
        allowed = [c.id for c in self._ontology.cuts if c.id not in parsed.excluded]
        wanted = allowed if browsing else list(matches)
        match_of = (lambda cut: "browse") if browsing else (lambda cut: matches[cut])

        if not craving.strict and filters.mode != "ayce":
            for item in self._store.items(
                cuts=wanted,
                restaurant_ids=list(nearby),
                style=filters.style,
                max_piece_price=filters.max_piece_price,
            ):
                if only_items is not None and item.id not in only_items:
                    continue
                if found and not found.facets.allows_line(
                    self._ontology.by_id[item.cut], item.preparation
                ):
                    continue
                response.results.append(
                    PieceResult(
                        id=item.id,
                        restaurant=nearby[item.restaurant_id],
                        cut=self._ontology.by_id[item.cut],
                        title=item.name,
                        match=match_of(item.cut),
                        reason=reasons.get(item.cut),
                        menu_text=item.menu_text,
                        last_verified=item.last_verified,
                        item=item,
                        per_piece=round(item.per_piece, 4),
                    )
                )
        if filters.mode != "alacarte" and only_items is None:
            # Packages list cuts without saying how they are made, so the usual way counts.
            usual = {
                cut: match
                for cut, match in matches.items()
                if not found or found.facets.allows(self._ontology.by_id[cut])
            }
            self._add_packages(response, filters, nearby, usual, reasons, browsing, craving.strict)

        closeness = {cut: n for n, cut in enumerate(found.cuts)} if found and found.ranked else {}
        response.results.sort(key=cmp_to_key(_comparator(filters, closeness)))
        response.exclusions.sort(key=lambda e: (e.restaurant.distance_mi, e.tier.price))
        return response

    def understand(
        self,
        query: str,
        overrides: Mapping[str, str | None] | None = None,
        on_menus: set[str] | None = None,
    ) -> Craving:
        """What a sentence asks for. Search by meaning picks from the cuts on these menus."""
        parsed, filters = self._reader.read(query, overrides or {})
        found = self._meaning(parsed, on_menus)
        matches, reasons = self._rank_cuts(parsed, found)
        # "AYCE with no time limit" still asks for packages, so those are listed.
        ruled = found is not None and found.facets.active
        packages = parsed.filters.get("mode") == "ayce" and not matches and not ruled
        browsing = not parsed.terms and (not parsed.unknown or packages)
        return Craving(parsed, filters, found, matches, reasons, browsing)

    def _meaning(self, parsed: ParsedQuery, on_menus: set[str] | None) -> MeaningMatch | None:
        # Names the map knows need no guessing. Anything left over does.
        # Words in a script the model cannot read leave nothing to look up.
        if self._semantic is None or not parsed.unknown or not parsed.positive:
            return None
        try:
            return self._semantic.match(parsed.positive, on_menus, set(parsed.excluded))
        except Exception:
            log.exception("semantic search failed, falling back to the craving map")
            return None

    def _rank_cuts(
        self, parsed: ParsedQuery, found: MeaningMatch | None
    ) -> tuple[dict[str, Match], dict[str, str]]:
        matches: dict[str, Match] = {}
        reasons: dict[str, str] = {}
        active = found is not None and found.facets.active
        allows = found.facets.allows if active else (lambda cut: True)
        # A menu can make a fish its own way, so single lines are checked one by one later.
        could_allow = found.facets.could_allow if active else (lambda cut: True)
        for cut in parsed.cuts:
            if could_allow(self._ontology.by_id[cut]):
                matches[cut] = "direct"
        if found and not found.off_topic and not parsed.terms:
            for cut in found.cuts:
                if cut in parsed.excluded:
                    continue
                matches.setdefault(cut, "meaning")
                reasons[cut] = found.reasons[cut]
        for cut in parsed.related:
            if allows(self._ontology.by_id[cut]):
                matches.setdefault(cut, "related")
        return matches, reasons

    def _add_packages(self, response, filters, nearby, matches, reasons, browsing, strict) -> None:
        excluded = set(response.excluded)
        wanted_cuts = {c for c, m in matches.items() if m != "related"}
        for tier in self._store.tiers(list(nearby)):
            if filters.style and filters.style not in tier.styles:
                continue
            if filters.max_ayce_price is not None and tier.price > filters.max_ayce_price:
                continue
            wanted = [
                i
                for i in tier.includes
                if (i.cut not in excluded if browsing else i.cut in matches)
                and (not strict or (i.limit is None and i.cut in wanted_cuts))
            ]
            answers = [i for i in wanted if browsing or i.cut in wanted_cuts]
            inclusions = sorted(answers or wanted, key=lambda i: i.limit is not None)
            restaurant = nearby[tier.restaurant_id]
            if inclusions:
                cuts = [self._ontology.by_id[i.cut] for i in inclusions]
                response.results.append(
                    AyceResult(
                        id=tier.id,
                        restaurant=restaurant,
                        cut=cuts[0],
                        title=tier.name if browsing else f"{_name_for(cuts)} AYCE",
                        match="browse" if browsing else matches[cuts[0].id],
                        reason=reasons.get(cuts[0].id),
                        menu_text=tier.menu_text,
                        last_verified=tier.last_verified,
                        tier=tier,
                        inclusions=inclusions,
                    )
                )
            missing = [c for c in tier.excludes if matches.get(c) in ("direct", "meaning")]
            if missing:
                response.exclusions.append(
                    Exclusion(
                        tier=tier,
                        restaurant=restaurant,
                        cuts=[self._ontology.by_id[c] for c in missing],
                    )
                )


def _name_for(cuts: list[Cut]) -> str:
    if len(cuts) == 1:
        return cuts[0].label
    species = {c.species for c in cuts}
    return cuts[0].species if len(species) == 1 else " and ".join(c.label for c in cuts[:2])


def _comparator(filters: Filters, closeness: Mapping[str, int]):
    """Order results. Closeness ranks cuts that were found by meaning, best first."""

    def price(r: ResultBase) -> tuple[int, float]:
        # A flat price cannot be ranked against one piece, so packages follow.
        return (0, r.per_piece) if isinstance(r, PieceResult) else (1, r.tier.price)

    def key(r: ResultBase) -> tuple:
        distance, rank = r.restaurant.distance_mi, RANK[r.match]
        kind, amount = price(r)
        near = closeness.get(r.cut.id, 0) if r.match == "meaning" else 0
        return {
            "match": (rank, kind, near, amount, distance, r.id),
            "price": (kind, amount, distance, rank, r.id),
            "distance": (distance, rank, kind, amount, r.id),
            "verified": (rank, kind, amount, r.id),
        }[filters.sort]

    def compare(a: ResultBase, b: ResultBase) -> int:
        # However the list is sorted, a close but different cut never comes
        # before the one that was asked for.
        if (a.match == "related") != (b.match == "related"):
            return 1 if a.match == "related" else -1
        if filters.sort == "verified" and a.last_verified != b.last_verified:
            return -1 if a.last_verified > b.last_verified else 1
        ka, kb = key(a), key(b)
        return (ka > kb) - (ka < kb)

    return compare
