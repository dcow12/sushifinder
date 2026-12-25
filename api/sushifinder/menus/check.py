"""Compare menus that were just read with the committed ones, before anyone relies on them.

    python -m sushifinder.menus.check                       # against the last commit
    python -m sushifinder.menus.check --summary changes.md  # and write the changes down

Restaurants change a few dishes and prices at a time. When many menus, dishes or prices
go at once, the reader or the connection broke and not the restaurants, so this ends with
an error and says what looks wrong. It changes no file but the summary.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ..config import REPO_DIR
from ..discovery.__main__ import read_places
from ..real.formats import corrected, read_formats
from ..real.models import PlaceMenu
from .run import current

#: Up to this many losses can happen in any week. Above it, the share decides.
FEW = {"menus": 3, "dishes": 40, "prices": 40, "set prices": 2}
SHARE = {"menus": 0.1, "dishes": 0.2, "prices": 0.2, "set prices": 0.25}
#: A price that more than doubled or halved is odd. Many of them are a reading error.
JUMP, FEW_JUMPS, SHARE_JUMPS = 2.0, 10, 0.1
#: More sites than this without an answer, and the connection is the problem.
FAILED, MIN_SITES = 0.5, 20
LISTED = 25


@dataclass
class Report:
    #: Restaurants whose entry is new, gone or different, also when only the day changed.
    touched: int = 0
    #: What the touched restaurants had before and have now.
    before: dict[str, int] = field(default_factory=dict)
    after: dict[str, int] = field(default_factory=dict)
    lost: list[str] = field(default_factory=list)
    found: list[str] = field(default_factory=list)
    prices: list[tuple[str, str, float, float]] = field(default_factory=list)
    offers: list[tuple[str, str, float | None, float | None]] = field(default_factory=list)
    #: Why this must not be proposed. Empty when nothing looks broken.
    problems: list[str] = field(default_factory=list)


def compare(
    before: Iterable[PlaceMenu], after: Iterable[PlaceMenu], runs: Iterable[dict[str, Any]] = ()
) -> Report:
    old, new = ({menu.place: menu for menu in menus} for menus in (before, after))
    touched = sorted(place for place in {*old, *new} if old.get(place) != new.get(place))
    report = Report(len(touched))
    empty = PlaceMenu(place="", status="unread")
    pairs = [(place, old.get(place, empty), new.get(place, empty)) for place in touched]
    report.before = _count(was for _, was, _ in pairs)
    # A restaurant that is new to the list cannot make up for one that was lost.
    report.after = _count(now for _, was, now in pairs if _has(was))
    matched = 0
    for place, was, now in pairs:
        if _has(was) and not _has(now):
            report.lost.append(place)
        if _has(now) and not _has(was):
            report.found.append(place)
        prices = {line.id: line.price for line in was.lines if line.price is not None}
        for line in now.lines:
            if line.price is not None and line.id in prices:
                matched += 1
                if line.price != prices[line.id]:
                    report.prices.append((place, line.name, prices[line.id], line.price))
        offers = {offer.id: offer for offer in was.packages}
        current = {offer.id: offer for offer in now.packages}
        for id in sorted({*offers, *current}):
            then, today = offers.get(id), current.get(id)
            if (then and then.price) != (today and today.price):
                name = (today or then).name  # type: ignore[union-attr]
                report.offers.append((place, name, then and then.price, today and today.price))
    report.problems = [*_losses(report), *_jumps(report, matched), *_silence(runs)]
    return report


def _has(menu: PlaceMenu) -> bool:
    return bool(menu.lines or menu.packages)


def _count(menus: Iterable[PlaceMenu]) -> dict[str, int]:
    menus = list(menus)
    return {
        "menus": sum(map(_has, menus)),
        "dishes": sum(len(menu.lines) for menu in menus),
        "prices": sum(line.price is not None for menu in menus for line in menu.lines),
        "set prices": sum(len(menu.packages) for menu in menus),
    }


def _losses(report: Report) -> list[str]:
    problems = []
    for what, had in report.before.items():
        gone = had - report.after[what]
        if gone > max(FEW[what], had * SHARE[what]):
            problems.append(f"{gone} of {had} {what} are gone from the restaurants read again.")
    return problems


def _jumps(report: Report, matched: int) -> list[str]:
    wild = sum(max(was, now) > JUMP * min(was, now) for _, _, was, now in report.prices)
    if wild > max(FEW_JUMPS, matched * SHARE_JUMPS):
        return [f"{wild} of {matched} prices more than doubled or halved."]
    return []


def _silence(runs: Iterable[dict[str, Any]]) -> list[str]:
    problems = []
    for run in runs:
        asked = sum(run["results"].values())
        failed = run["results"].get("unreachable", 0)
        # Another try only asks sites that had failed, so most of them fail again.
        if run["kind"] != "another try" and asked >= MIN_SITES and failed > asked * FAILED:
            problems.append(f"{failed} of {asked} restaurants could not be reached.")
    return problems


def plain(text: str, most: int = 80) -> str:
    """Words from a restaurant's site, without anything GitHub would turn into markup or a link."""
    text = re.sub(r"[^\w\s.,&'’()+$%-]|_", " ", text)
    return re.sub(r"\.(?=[^\W\d])", ". ", " ".join(text.split()))[:most].strip()


def summary(report: Report, names: dict[str, str]) -> str:
    """The changes in Markdown, for the pull request that proposes them."""

    def name(place: str) -> str:
        return plain(names.get(place, place))

    def money(price: float | None) -> str:
        return "none" if price is None else f"${price:.2f}"

    def part(title: str, rows: list[str]) -> list[str]:
        if not rows:
            return []
        more = [f"- and {len(rows) - LISTED} more"] if len(rows) > LISTED else []
        return ["", f"### {title} ({len(rows)})", "", *(f"- {x}" for x in rows[:LISTED]), *more]

    prices = sorted(report.prices, key=lambda p: (-abs(p[3] - p[2]) / p[2], p[0], p[1]))
    return "\n".join(
        [
            f"{report.touched} restaurant{'s have' if report.touched != 1 else ' has'} a new entry "
            "or a newer reading day.",
            "",
            "| Of those that had a menu | Before | Now |",
            "| --- | --- | --- |",
            *(f"| {k.capitalize()} | {n} | {report.after[k]} |" for k, n in report.before.items()),
            *part("Looks broken", report.problems),
            *part(
                "Set prices that changed",
                [
                    f"{name(p)}, {plain(n)}: {money(a)} to {money(b)}"
                    for p, n, a, b in report.offers
                ],
            ),
            *part("Menus that are gone", [name(p) for p in report.lost]),
            *part("Menus found", [name(p) for p in report.found]),
            *part(
                "Prices that changed, largest change first",
                [f"{name(p)}, {plain(n)}: {money(a)} to {money(b)}" for p, n, a, b in prices],
            ),
            "",
        ]
    )


def committed(folder: Path, name: str, ref: str) -> str:
    """The file as it is in Git. Empty when it was not there yet."""
    git = ["git", "-C", str(folder)]
    listed = subprocess.run(
        [*git, "ls-tree", "--name-only", ref, name], capture_output=True, text=True, check=True
    )
    if not listed.stdout.strip():
        return ""
    shown = subprocess.run(
        [*git, "show", f"{ref}:./{name}"], capture_output=True, text=True, check=True
    )
    return shown.stdout


def main() -> None:
    parser = argparse.ArgumentParser(prog="sushifinder.menus.check", description=__doc__)
    parser.add_argument("--folder", type=Path, default=REPO_DIR / "data" / "real")
    parser.add_argument("--against", default="HEAD", help="the commit to compare with")
    parser.add_argument("--summary", type=Path, help="write the changes to this Markdown file")
    options = parser.parse_args()

    def menus(text: str) -> list[PlaceMenu]:
        rows = [PlaceMenu.model_validate_json(row) for row in text.splitlines()]
        # The site hides the others already, so dropping them is no loss.
        return current(rows, places, researched)

    def now(name: str) -> str:
        path = options.folder / name
        return path.read_text(encoding="utf-8") if path.exists() else ""

    researched = {f.place: f for f in read_formats(options.folder)}
    places = [
        corrected(p, researched.get(p.id)) for p in read_places(options.folder / "places.jsonl")
    ]
    past_runs = json.loads(committed(options.folder, "runs.json", options.against) or "[]")
    runs = [run for run in json.loads(now("runs.json") or "[]") if run not in past_runs]
    before = menus(committed(options.folder, "menus.jsonl", options.against))
    try:
        report = compare(before, menus(now("menus.jsonl")), runs)
    except ValueError as error:
        parser.exit(1, f"menus.jsonl cannot be read: {type(error).__name__}\n")
    # Branches of a chain share a name, so the town goes with it.
    names = {p.id: f"{p.name} {p.city or p.state}" for p in places}
    text = summary(report, names)
    if options.summary:
        options.summary.write_text(text, encoding="utf-8")
    print(text)
    raise SystemExit(bool(report.problems))


if __name__ == "__main__":
    main()
