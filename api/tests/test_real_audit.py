"""Cross-file consistency and honest counts for the real data import."""

import json
from datetime import date
from pathlib import Path

import pytest

from sushifinder.config import REPO_DIR
from sushifinder.real.audit import audit


@pytest.fixture
def files(tmp_path: Path) -> Path:
    place = {
        "id": "test", "name": "Test", "lat": 38, "lng": -77, "state": "VA",
        "county": "51059", "countyName": "Fairfax County", "level": "sushi",
        "evidence": [], "status": "open", "facts": {"name": "osm"},
        "sources": [{"source": "osm", "record": "node/1", "license": "ODbL-1.0",
                     "checked": "2026-12-21"}],
        "firstSeen": "2026-12-21", "lastChecked": "2026-12-21",
    }  # fmt: skip
    line = {
        "id": "line", "place": "test", "cut": "salmon", "name": "Salmon",
        "style": "nigiri", "price": 6, "pieces": 2, "menuText": "Salmon $6 (2 pcs)",
        "url": "https://example.test/menu", "readOn": "2026-12-21", "firstSeen": "2026-12-21",
    }  # fmt: skip
    menu = {"place": "test", "status": "read", "lines": [line]}
    price = {"place": "test", "line": "line", "seenOn": "2026-12-21", "price": 6, "pieces": 2}
    for name, row in (("places", place), ("menus", menu), ("prices", price)):
        (tmp_path / f"{name}.jsonl").write_text(json.dumps(row) + "\n")
    return tmp_path


def change(folder: Path, name: str, mutate) -> None:
    path = folder / f"{name}.jsonl"
    row = json.loads(path.read_text())
    mutate(row)
    path.write_text(json.dumps(row) + "\n")


def test_counts_serving_variants_separately_from_source_lines(files: Path) -> None:
    def another(menu):
        menu["lines"].append({**menu["lines"][0], "id": "sashimi", "style": "sashimi"})

    change(files, "menus", another)
    result = audit(files, date(2026, 12, 21))
    assert result["errors"] == []
    assert result["menus"]["menu_entries"] == 2
    assert result["menus"]["source_lines"] == 1
    assert result["menus"]["confirmed_lines"] == 0
    assert result["places"]["open_sushi_by_state"] == {"VA": 1}


def test_orphan_and_duplicate_records_fail(files: Path) -> None:
    change(files, "menus", lambda row: row.update(place="unknown"))
    path = files / "prices.jsonl"
    path.write_text(path.read_text() * 2)
    errors = audit(files, date(2026, 12, 21))["errors"]
    assert "Menu refers to absent restaurant: unknown" in errors
    assert any("belongs to another restaurant" in e for e in errors)
    assert any("Duplicate price observation" in e for e in errors)


def test_invalid_prices_and_future_dates_fail(files: Path) -> None:
    change(files, "prices", lambda row: row.update(price=-1, seenOn="2030-01-01"))
    errors = audit(files, date(2026, 12, 21))["errors"]
    assert any("Invalid price observation" in e for e in errors)
    assert any("Future date" in e for e in errors)


def test_source_attribution_and_evidence_are_required(files: Path) -> None:
    change(files, "places", lambda row: row.update(sources=[]))
    change(files, "menus", lambda row: row["lines"][0].update(url=""))
    errors = audit(files, date(2026, 12, 21))["errors"]
    assert any("Missing source or license" in e for e in errors)
    assert any("Fact refers to absent source" in e for e in errors)
    assert any("Missing menu evidence" in e for e in errors)


def test_malformed_record_is_reported_without_its_contents(files: Path) -> None:
    (files / "prices.jsonl").write_text('{"private": "do not echo"}\n')
    errors = audit(files, date(2026, 12, 21))["errors"]
    assert errors == ["prices.jsonl:1: invalid PricePoint record"]


def test_committed_import_is_consistent() -> None:
    assert audit(REPO_DIR / "data" / "real")["errors"] == []


def test_same_day_snapshot_matches_menu_but_old_prices_can_differ(files: Path) -> None:
    change(files, "prices", lambda row: row.update(price=5))
    assert any("disagrees with menu" in e for e in audit(files)["errors"])
    change(files, "prices", lambda row: row.update(seenOn="2026-12-20"))
    assert audit(files, date(2026, 12, 21))["errors"] == []
