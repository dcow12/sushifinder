"""An import that lost too much is refused, and an ordinary week is not."""

from __future__ import annotations

import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

import pytest
from test_formats import formats
from test_places import DC, place

from sushifinder.menus.check import compare, main, plain, summary
from sushifinder.real.models import PlaceLine, PlaceMenu, PlacePackage

DAY, LATER = "2026-12-21", "2027-01-04"


def menu(place: str, prices: list[float | None], offer: float | None = None, day: str = DAY):
    dates = {"place": place, "url": "https://a.example/", "read_on": day, "first_seen": DAY}
    lines = [
        PlaceLine(id=f"{place}{n}", cut="salmon", name=f"Dish {n}", style="nigiri", price=price,
                  menu_text=f"Dish {n}", **dates)
        for n, price in enumerate(prices)
    ]  # fmt: skip
    offers = [
        PlacePackage(id=f"{place}-ayce", name="AYCE", price=price, menu_text="AYCE", **dates)
        for price in ([offer] if offer else [])
    ]
    return PlaceMenu(place=place, status="read", read_on=day, lines=lines, packages=offers)


def week(places: int, prices: list[float | None], day: str = LATER, **given) -> list[PlaceMenu]:
    return [menu(f"p{n}", prices, day=day, **given) for n in range(places)]


BEFORE = week(40, [5, 6, 7, 8], day=DAY, offer=20)


def test_an_ordinary_week_passes() -> None:
    after = week(40, [5, 6, 7, 8], offer=20)
    after[0] = menu("p0", [5.5, 6, 7], 22, LATER)
    after[1] = PlaceMenu(place="p1", status="nothing", read_on=LATER)
    report = compare(BEFORE, [*after, menu("new", [4])])
    assert report.problems == []
    assert (report.lost, report.found) == (["p1"], ["new"])
    assert report.prices == [("p0", "Dish 0", 5, 5.5)]
    assert report.offers == [("p0", "AYCE", 20, 22), ("p1", "AYCE", 20, None)]


def test_menus_that_vanish_are_refused_also_when_others_appear() -> None:
    after = [PlaceMenu(place=f"p{n}", status="nothing", read_on=LATER) for n in range(6)]
    report = compare(BEFORE, [*after, *week(40, [5, 6, 7, 8], offer=20)[6:]])
    assert "6 of 40 menus" in report.problems[0]
    more = [menu(f"new{n}", [5] * 9, 20) for n in range(20)]
    assert compare(BEFORE, [*after, *BEFORE[6:], *more]).problems
    # Dropped from the file altogether is the same loss.
    assert compare(BEFORE, BEFORE[6:]).problems


@pytest.mark.parametrize(
    ("after", "problem"),
    [
        (week(40, [5, 6], offer=20), "80 of 160 dishes"),
        (week(40, [None, None, 7, 8], offer=20), "80 of 160 prices"),
        (week(40, [5, 6, 7, 8]), "40 of 40 set prices"),
        (week(40, [50, 6, 7, 8], offer=20), "40 of 160 prices more than doubled"),
    ],
)
def test_dishes_prices_or_set_prices_gone_at_once_are_refused(after, problem: str) -> None:
    assert any(problem in found for found in compare(BEFORE, after).problems)


def test_only_restaurants_that_were_read_again_count() -> None:
    # Five of forty were read. All of them lost their menu, which is no small share of five.
    after = [PlaceMenu(place=f"p{n}", status="nothing", read_on=LATER) for n in range(5)]
    assert "5 of 5 menus" in compare(BEFORE, [*after, *BEFORE[5:]]).problems[0]


def test_a_run_without_answers_is_refused_and_another_try_is_not() -> None:
    results = {"read": 5, "unreachable": 60}
    assert compare([], [], [{"kind": "old menus", "results": results}]).problems
    assert not compare([], [], [{"kind": "another try", "results": results}]).problems
    assert not compare([], [], [{"kind": "old menus", "results": {"unreachable": 3}}]).problems


def test_words_from_a_site_stay_words() -> None:
    assert (
        plain("@owner [x](https://a.example) <b>#12</b> `Uni`")
        == "owner x (https a. example) b 12 b Uni"
    )
    after = [menu("p0", [9], day=LATER)]
    text = summary(compare([menu("p0", [5])], after), {"p0": "Sushi | @team"})
    assert "- Sushi team, Dish 0: $5.00 to $9.00" in text
    assert text.startswith("1 restaurant has")


def test_the_command_compares_with_the_last_commit(tmp_path: Path, monkeypatch, capsys) -> None:
    def write(menus: list[PlaceMenu]) -> None:
        rows = [m.model_dump_json(by_alias=True, exclude_none=True) + "\n" for m in menus]
        (tmp_path / "menus.jsonl").write_text("".join(rows), encoding="utf-8")

    def run() -> int:
        monkeypatch.setattr(sys, "argv", ["check", "--folder", str(tmp_path)])
        with pytest.raises(SystemExit) as stopped:
            main()
        return int(stopped.value.code or 0)

    git = ["git", "-C", str(tmp_path), "-c", "user.name=t", "-c", "user.email=t@example.com"]
    write(BEFORE)
    first = place("p0", DC, "11001", name="First", city="Norfolk")
    (tmp_path / "places.jsonl").write_text(first.model_dump_json(by_alias=True) + "\n")
    for command in (["init", "-q"], ["add", "."], ["commit", "-qm", "menus"]):
        subprocess.run([*git, *command], check=True)
    assert run() == 0
    write(BEFORE[20:])
    assert run() == 1
    assert "- First Norfolk" in capsys.readouterr().out
    (tmp_path / "menus.jsonl").write_text('{"place": 1}\n')
    assert run() == 1


def test_a_menu_read_at_a_corrected_address_is_no_loss() -> None:
    from sushifinder.menus.run import current

    site = {"url": "https://right.example/", "reason": "Moved", "checked": DAY}
    known = formats("p0", site=site)
    old = menu("p0", [5, 6]).model_copy(update={"urls": ["https://a.example/"]})
    assert current([old, menu("p1", [5])], [place("p0", DC, "11001")], {"p0": known}) == [
        menu("p1", [5])
    ]


def test_a_site_that_is_down_is_not_noted_as_read(tmp_path: Path) -> None:
    from sushifinder.menus.run import note_run

    note_run(tmp_path / "runs.json", "old menus", 2, 0.0, Counter({"unreachable": 2}))
    assert json.loads((tmp_path / "runs.json").read_text())[0]["results"] == {"unreachable": 2}
