"""Read the menus of the restaurants in data/real.

    pip install -e "api[menus]"
    python -m sushifinder.menus                  # sites not read in the last week
    python -m sushifinder.menus --offline        # go over the cached pages again

Eight sites at a time, one page at a time per site.
"""

from __future__ import annotations

import argparse
import logging
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

from ..config import API_DIR, REPO_DIR
from ..discovery.__main__ import read_places, write_json
from ..ontology import Ontology
from ..reader import MenuReader
from ..reader.fetch import FetchRefused, Page, PageFetcher
from ..real.models import Place, PlaceMenu, PricePoint
from .crawl import USER_AGENT, Cache, Pace, Site, visit
from .extract import Doubt, extract

log = logging.getLogger("menus")

#: More branches than this on one site, and its menu says little about any one of them.
MAX_BRANCHES = 8
SITES_AT_ONCE = 8
#: Fewer lines of text than this, and the page is filled in by JavaScript.
FEW_LINES = 12


def offline(url: str) -> Page:
    raise FetchRefused("Not in the cache.")


def by_site(places: list[Place]) -> dict[str, list[Place]]:
    """Places by the address of their site. Branches often share one."""
    found: dict[str, list[Place]] = defaultdict(list)
    for place in places:
        if place.website and place.status != "closed":
            found[place.menu_url or place.website].append(place)
    return found


def read_site(
    places: list[Place], site: Site, reader: MenuReader, today: str
) -> tuple[list[PlaceMenu], list[Doubt]]:
    if not site.pages:
        return [PlaceMenu(place=p.id, status=site.status, note=site.note) for p in places], []
    menus, doubts = [], []
    for place in places:
        found = extract(place.id, site.pages, reader, today)
        doubts = found.doubts
        note = None
        if found.lines or found.packages:
            status = "read"
            if len(places) > 1:
                note = f"One menu for {len(places)} branches. Prices can differ between them."
        elif found.text_lines < FEW_LINES:
            status, note = "scripts", "The menu only appears when a browser runs the page."
        else:
            status, note = "nothing", "No sushi was recognized on the pages of its site."
        urls = sorted({x.url for x in [*found.lines, *found.packages]})
        menus.append(
            PlaceMenu(
                place=place.id,
                status=status,
                note=note,
                urls=urls or [site.pages[0].url],
                read_on=today,
                lines=found.lines,
                packages=found.packages,
            )
        )
    return menus, doubts


def keep_history(menus: list[PlaceMenu], before: dict[str, PlaceMenu]) -> list[PlaceMenu]:
    """Carry first-seen dates over, and keep the last good menu when a site is down."""
    kept = []
    for menu in menus:
        old = before.get(menu.place)
        if old and old.lines and menu.status == "unreachable":
            kept.append(old)
            continue
        first = {x.id: x.first_seen for x in [*old.lines, *old.packages]} if old else {}
        for entry in [*menu.lines, *menu.packages]:
            entry.first_seen = min(first.get(entry.id, entry.first_seen), entry.first_seen)
        kept.append(menu)
    return kept


def add_prices(history: list[PricePoint], menus: list[PlaceMenu]) -> list[PricePoint]:
    """One entry for each line and day it was read, so a gap stays visible as a gap."""
    known = {(p.line, p.seen_on) for p in history}
    fresh = [
        PricePoint(line=x.id, place=x.place, seen_on=x.read_on, price=x.price, pieces=x.pieces)
        for menu in menus
        for x in menu.lines
        if x.price is not None and (x.id, x.read_on) not in known
    ]
    return sorted([*history, *fresh], key=lambda p: (p.place, p.line, p.seen_on))


def read_rows(path: Path, model):
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as rows:
        return [model.model_validate_json(row) for row in rows]


def write_rows(path: Path, rows) -> None:
    text = "".join(r.model_dump_json(by_alias=True, exclude_none=True) + "\n" for r in rows)
    path.write_text(text, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(prog="sushifinder.menus", description=__doc__)
    parser.add_argument("--cache", type=Path, default=API_DIR / ".cache" / "pages")
    parser.add_argument("--out", type=Path, default=REPO_DIR / "data" / "real")
    parser.add_argument("--offline", action="store_true", help="only pages already in the cache")
    parser.add_argument("--limit", type=int, help="read only this many sites")
    options = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    places = read_places(options.out / "places.jsonl")
    sites = by_site(places)
    chosen = [url for url, group in sites.items() if len(group) <= MAX_BRANCHES][: options.limit]
    cache = Cache(options.cache, max_age_days=3650 if options.offline else 7)
    fetcher = PageFetcher(user_agent=USER_AGENT, pdf=True, crawl_delay=Pace())
    if options.offline:
        fetcher.fetch = offline  # type: ignore[method-assign]
    reader = MenuReader(Ontology.load(REPO_DIR / "data"), settle=True)
    today = date.today().isoformat()

    def work(url: str) -> tuple[list[PlaceMenu], list[Doubt]]:
        try:
            return read_site(sites[url], visit(url, fetcher, cache), reader, today)
        except Exception as error:
            log.exception("%s failed", url)
            note = f"The reader stopped with {type(error).__name__}."
            return [PlaceMenu(place=p.id, status="unreachable", note=note) for p in sites[url]], []

    menus: list[PlaceMenu] = []
    doubts: list[dict] = []
    with ThreadPoolExecutor(SITES_AT_ONCE) as pool:
        for count, (url, (found, unsure)) in enumerate(
            zip(chosen, pool.map(work, chosen), strict=True), 1
        ):
            menus += found
            doubts += [{"place": sites[url][0].id, **vars(d)} for d in unsure]
            if count % 50 == 0:
                log.info("%d of %d sites", count, len(chosen))

    path = options.out / "menus.jsonl"
    before = {m.place: m for m in read_rows(path, PlaceMenu)}
    menus = keep_history(menus, before)
    visited = {m.place for m in menus}
    menus += [m for id, m in before.items() if id not in visited]
    menus.sort(key=lambda m: m.place)
    write_rows(path, menus)
    prices = options.out / "prices.jsonl"
    write_rows(prices, add_prices(read_rows(prices, PricePoint), menus))
    write_json(options.out / "menu-review.json", doubts)
    log.info("sites: %s", dict(Counter(m.status for m in menus)))
    log.info(
        "lines: %d, packages: %d",
        *(sum(len(getattr(m, k)) for m in menus) for k in ("lines", "packages")),
    )
    log.info("for review: %d", len(doubts))


if __name__ == "__main__":
    main()
