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


def test_review_snapshot():
    report = audit(REPO_DIR / "data/real", date(2026, 12, 25), review=True)
    assert report["active"] == report["queued"] + report["clear"] == 1298
    assert len({row["id"] for row in report["restaurants"]}) == report["queued"]
    assert report["inputs"]["missing_active_formats"] == 1020
    assert report["places_by_reason"]["ayce_unknown"] == 1261
    assert report["places_by_reason"]["by_piece_unknown"] == 1175
    assert report["finding_counts"]["unnamed_coverage"] == 20
    assert report["inputs"]["packages"] == 21


@pytest.mark.parametrize(
    ("channel", "when", "conflict"),
    [("takeout", "lunch", False), ("dine-in", "dinner", False), ("dine-in", None, True)],
)
def test_opposing_claims(files, channel, when, conflict):
    day = "2026-12-21"
    claim = dict(
        state="yes",
        checked=day,
        url="https://example.test",
        quote="AYCE",
        channel="dine-in",
        when="lunch",
    )
    row = dict(place="test", checked=day, ayce=claim, byPiece=claim)
    path = files / "formats.jsonl"
    path.write_text(json.dumps(row))
    assert audit(files, review=True)["places_by_reason"]["format_conflict"] == 0
    denial = dict(claim, state="suspended", channel=channel, when=when)
    path.write_text(json.dumps(row) + "\n" + json.dumps(dict(row, ayce=denial)))
    result = audit(files, review=True)
    assert result["errors"]
    assert result["places_by_reason"]["format_conflict"] == conflict


def test_cli(files, monkeypatch, capsys):
    from sushifinder.real.audit import main

    def run(folder, expected):
        monkeypatch.setattr(
            "sys.argv", ["audit", "--review", "--folder", str(folder), "--as-of", "2026-12-25"]
        )
        with pytest.raises(SystemExit) as exit_info:
            main()
        assert exit_info.value.code == expected
        return capsys.readouterr().out

    assert json.loads(run(files, 0))["queued"] == 1
    change(files, "menus", lambda m: m.update(place="missing"))
    assert json.loads(run(files, 1))["errors"]
    assert not run(files / "missing", 2)


@pytest.mark.parametrize("limit", [0, -1, 1.5, True, None, "2"])
def test_invalid_allowances(files, limit):
    def add(menu):
        menu["packages"] = [
            dict(
                menu["lines"][0],
                id="tier",
                includes=["salmon"],
                allowances={"salmon": dict(state="capped", excerpt="limit", limit=limit)},
            )
        ]

    change(files, "menus", add)
    assert audit(files, review=True)["errors"]


def test_named_package_with_unclear_quota(files):
    def add(menu):
        menu["packages"] = [
            dict(
                menu["lines"][0],
                id="tier",
                includes=["salmon"],
                menuText="Salmon 2 pieces per round",
            )
        ]

    change(files, "menus", add)
    report = audit(files, review=True)
    assert not report["errors"]
    assert report["finding_counts"]["allowance_unknown"] == 1
    assert report["finding_counts"]["ambiguous_limit"] == 1
    change(files, "menus", lambda m: m["packages"][0].update(excludes=["salmon"]))
    assert audit(files, review=True)["errors"]
