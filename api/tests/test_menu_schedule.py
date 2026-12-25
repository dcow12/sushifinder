"""The scheduled menu run keeps its promises: rare, bounded, and only ever a proposal."""

from __future__ import annotations

import re

import pytest

from sushifinder.config import REPO_DIR
from sushifinder.menus.run import part_of

yaml = pytest.importorskip("yaml")
FILE = REPO_DIR / ".github" / "workflows" / "menus.yml"


@pytest.fixture(scope="module")
def flow() -> dict:
    return yaml.safe_load(FILE.read_text(encoding="utf-8"))


def commands(job: dict) -> str:
    return "\n".join(step.get("run", "") for step in job["steps"])


def test_it_runs_once_a_week_and_never_twice_at_once(flow: dict) -> None:
    # YAML reads the key "on" as true.
    (entry,) = flow[True]["schedule"]
    minute, hour, day, month, weekday = entry["cron"].split()
    assert minute.isdecimal() and hour.isdecimal() and weekday.isdecimal()
    assert (day, month) == ("*", "*")
    assert flow["concurrency"] == {"group": "menus", "cancel-in-progress": False}
    # The event of a scheduled run names no repository, so it must not depend on one.
    assert flow["jobs"]["read"]["if"].startswith("github.event_name == 'schedule' ||")
    assert "github.event.repository" not in str(flow["jobs"]["propose"])
    assert all(job["timeout-minutes"] <= 45 for job in flow["jobs"].values())


def test_the_job_that_reads_sites_cannot_write(flow: dict) -> None:
    assert flow["permissions"] == {}
    read = flow["jobs"]["read"]
    assert set(read["permissions"].values()) == {"read"}
    (checkout,) = (s for s in read["steps"] if s.get("uses", "").startswith("actions/checkout"))
    assert checkout["with"]["persist-credentials"] is False
    assert "sushifinder" not in commands(flow["jobs"]["propose"])


def test_an_import_is_checked_before_it_is_proposed_on_a_branch(flow: dict) -> None:
    read, propose = (commands(flow["jobs"][name]) for name in ("read", "propose"))
    order = [
        read.index(f"sushifinder.{x}")
        for x in ("menus --stale", "menus --retry", "menus.check", "real.audit")
    ]
    assert order == sorted(order)
    assert re.findall(r"git push (.*)", propose) == ['origin "$branch"']
    assert "gh pr merge" not in propose
    assert propose.index("git push") < propose.index("gh pr create")


def test_every_part_that_can_be_asked_for_exists(flow: dict) -> None:
    options = flow[True]["workflow_dispatch"]["inputs"]["part"]["options"]
    assert [part_of(f"{part}/5")[0] for part in options[1:]] == [1, 2, 3, 4, 5]
