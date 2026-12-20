from __future__ import annotations

import json

import pytest

from sushifinder.config import REPO_DIR
from sushifinder.facets import read_facets
from sushifinder.ontology import Ontology
from sushifinder.query import QueryReader

CASES = json.loads((REPO_DIR / "data" / "query-cases.json").read_text())["cases"]
NAMES = {
    "maxDistance": "max_distance",
    "maxPiecePrice": "max_piece_price",
    "maxAycePrice": "max_ayce_price",
}


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["query"] or "empty")
def test_shared_cases(case: dict, ontology: Ontology) -> None:
    parsed = QueryReader(ontology).parse(case["query"])
    assert sorted(parsed.cuts) == case["cuts"]
    assert sorted(parsed.excluded) == case.get("excluded", [])
    if "related" in case:
        assert sorted(parsed.related) == case["related"]
    assert parsed.filters == {NAMES.get(k, k): v for k, v in case["filters"].items()}
    assert parsed.unknown == case["unknown"]


def test_explicit_filters_override_the_sentence(ontology: Ontology) -> None:
    _, filters = QueryReader(ontology).read(
        "otoro under $10 within 5 miles", {"pc": "any", "mi": "15", "style": "nonsense"}
    )
    assert filters.max_piece_price is None
    assert filters.max_distance == 15
    assert filters.style is None


@pytest.mark.parametrize(
    ("query", "wanted", "avoided", "remainder"),
    [
        ("creamy but not briny", [], [("flavor", "briny")], "creamy but"),
        ("nothing raw", [], [("preparation", "raw")], ""),
        ("I don't eat raw fish", [], [("preparation", "raw")], "i fish"),
        ("scared of raw fish", [], [("preparation", "raw")], "fish"),
        ("low fat", [], [("fat", "high")], ""),
        ("not too fatty or chewy", [], [("fat", "high"), ("texture", "chewy")], ""),
        ("fully cooked and sweet", [("preparation", "cooked")], [], "fully cooked and sweet"),
        ("no rush", [], [], "no rush"),
    ],
)
def test_facets(query: str, wanted: list, avoided: list, remainder: str) -> None:
    facets = read_facets(query)
    assert (facets.wanted, facets.avoided, facets.remainder) == (wanted, avoided, remainder)
