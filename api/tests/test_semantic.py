"""Quality checks with the real embedding model."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path

import pytest

from sushifinder.config import REPO_DIR
from sushifinder.embeddings import OnnxEmbedder
from sushifinder.ontology import Ontology
from sushifinder.semantic import OFF_TOPIC, SemanticIndex
from sushifinder.store import open_store

CASES = json.loads((REPO_DIR / "data" / "semantic-cases.json").read_text())


@pytest.fixture(scope="module")
def index(
    tmp_path_factory: pytest.TempPathFactory, ontology: Ontology, embedder: OnnxEmbedder
) -> Iterator[SemanticIndex]:
    path: Path = tmp_path_factory.mktemp("semantic") / "test.db"
    with open_store(str(path)) as store:
        store.migrate()
        index = SemanticIndex(store, ontology, embedder)
        assert index.refresh() == len(ontology.cuts)
        assert index.refresh() == 0
        yield index


def hit_rate(index: SemanticIndex, split: str) -> float:
    cases = CASES[split]
    hits = [bool(set(index.match(c["query"]).cuts[:3]) & set(c["expect"])) for c in cases]
    return sum(hits) / len(cases)


def test_descriptions_find_the_right_cut(index: SemanticIndex) -> None:
    assert hit_rate(index, "tuning") >= 0.9
    assert hit_rate(index, "held_out") >= 0.9


def test_a_vector_does_not_depend_on_its_neighbors(embedder: OnnxEmbedder) -> None:
    texts = ["fatty tuna", "Marbled beef, seared on top, rich and smoky", "eel"]
    alone = [embedder.embed([text])[0] for text in texts]
    assert (embedder.embed(texts) == alone).all()


@pytest.mark.parametrize("query", CASES["off_topic"])
def test_off_topic_queries_find_nothing(index: SemanticIndex, query: str) -> None:
    match = index.match(query)
    assert match.off_topic
    assert match.cuts == []


@pytest.mark.parametrize(
    ("query", "first"),
    [("marinated silver fish", "saba"), ("bbq fish", "unagi"), ("smoked fish", "smoked-salmon")],
)
def test_everyday_words_for_how_it_is_made(index: SemanticIndex, query: str, first: str) -> None:
    assert first in index.match(query).cuts[:3]


def test_negation_is_applied_to_attributes(index: SemanticIndex, ontology: Ontology) -> None:
    match = index.match("creamy but not briny")
    assert match.cuts
    assert all("briny" not in ontology.by_id[c].flavor for c in match.cuts)
    assert match.cuts[0] in {"negitoro", "amaebi", "escolar"}


def test_nothing_raw(index: SemanticIndex) -> None:
    assert set(index.match("nothing raw").cuts) == {
        *("ebi", "unagi", "anago", "tako", "tamago"),
        *("kani", "kanikama", "hokkigai", "lobster", "ankimo"),
    }


@pytest.mark.parametrize("query", ["with no time limit", "no time limit", "open late"])
def test_house_rules_are_clearly_not_a_fish(
    ontology: Ontology, embedder: OnnxEmbedder, query: str
) -> None:
    """Scores move by about 0.003 between machines, so the lead has to be much larger."""
    vector = embedder.embed_query(query)
    cuts = embedder.embed([ontology.describe(c) for c in ontology.cuts])
    lead = float((embedder.embed(OFF_TOPIC) @ vector).max() - (cuts @ vector).max())
    assert lead > 0.03
