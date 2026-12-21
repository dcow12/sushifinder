"""Search by meaning over the cuts in the craving map."""

from __future__ import annotations

from dataclasses import dataclass, field

from .embeddings import Embedder, Vector
from .facets import Facets, read_facets
from .ontology import Ontology
from .schemas import Cut
from .store import Store
from .store.base import text_hash

#: A query that sits closer to one of these than to any cut is not about sushi.
OFF_TOPIC = [
    "Pizza, pasta and Italian food",
    "Burgers, fries and fast food",
    "Fried or grilled chicken",
    "Curry and Indian food",
    "Salad and vegetables",
    "Cake, chocolate and dessert",
    "Tacos and Mexican food",
    "Coffee, beer and drinks",
    "Shopping for electronics",
    "Computer programming and software",
    "Travel, cars and insurance",
    "Weather, news and sports",
    "Events, parties and venues",
    "Opening hours, time limits and reservations",
    "Random letters and typing",
]

#: Cuts this close to the best one are offered too.
SPREAD = 0.028
#: Added for each attribute the query names and the cut has, such as "creamy".
BOOST = 0.03
LIMIT = 5


@dataclass
class MeaningMatch:
    cuts: list[str] = field(default_factory=list)
    reasons: dict[str, str] = field(default_factory=dict)
    facets: Facets = field(default_factory=Facets)
    off_topic: bool = False
    #: Whether the cuts are in order of closeness. Plain constraints have no order.
    ranked: bool = False


class SemanticIndex:
    def __init__(self, store: Store, ontology: Ontology, embedder: Embedder) -> None:
        self._store = store
        self._ontology = ontology
        self._embedder = embedder
        self._off_topic: Vector = embedder.embed(OFF_TOPIC)

    def refresh(self) -> int:
        """Embed cuts whose description changed. Returns how many were written."""
        known = self._store.cut_hashes(self._embedder.name)
        texts = {c.id: self._ontology.describe(c) for c in self._ontology.cuts}
        stale = [cut for cut, text in texts.items() if known.get(cut) != text_hash(text)]
        vectors = self._embedder.embed([texts[cut] for cut in stale])
        for cut, vector in zip(stale, vectors, strict=True):
            self._store.save_cut_vector(self._embedder.name, cut, text_hash(texts[cut]), vector)
        return len(stale)

    def match(
        self, query: str, on_menus: set[str] | None = None, without: set[str] | None = None
    ) -> MeaningMatch:
        """The cuts that fit best, out of those some menu has and nobody ruled out."""
        facets = read_facets(query)
        allowed = {
            c.id
            for c in self._ontology.cuts
            if facets.allows(c)
            and (not on_menus or c.id in on_menus)
            and c.id not in (without or ())
        }
        match = MeaningMatch(facets=facets)
        text = facets.remainder
        if not text:
            # Only constraints, such as "nothing raw": every allowed cut is an answer.
            match.cuts = [c.id for c in self._ontology.cuts if c.id in allowed]
        else:
            vector = self._embedder.embed_query(text)
            ranked = [
                (cut, score)
                for cut, score in self._store.nearest_cuts(
                    self._embedder.name, vector, len(self._ontology.cuts)
                )
                if cut in self._ontology.by_id
            ]
            best = ranked[0][1] if ranked else 0.0
            if (
                not facets.active
                and not facets.mentioned
                and float((self._off_topic @ vector).max()) >= best
            ):
                match.off_topic = True
                return match
            ranked = sorted(
                (
                    (cut, score + BOOST * facets.liked(self._ontology.by_id[cut]))
                    for cut, score in ranked
                    if cut in allowed
                ),
                key=lambda pair: -pair[1],
            )
            if ranked:
                floor = ranked[0][1] - SPREAD
                match.cuts = [cut for cut, score in ranked[:LIMIT] if score >= floor]
                match.ranked = True
        match.reasons = {c: self._reason(self._ontology.by_id[c]) for c in match.cuts}
        return match

    @staticmethod
    def _reason(cut: Cut) -> str:
        texture = " and ".join(cut.texture)
        flavor = " and ".join(cut.flavor)
        return f"{texture.capitalize()}, {flavor}. {cut.look}"
