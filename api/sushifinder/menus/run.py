"""Read the menus of the restaurants in data/real.

    pip install -e "api[menus]"
    python -m sushifinder.menus                  # sites not read in the last week
    python -m sushifinder.menus --retry          # only sites that failed for now
    python -m sushifinder.menus --stale 30       # only menus read over 30 days ago
    python -m sushifinder.menus --stale 14 --part 2/5  # a fixed fifth of those sites
    python -m sushifinder.menus --render         # load the empty ones in a browser
    python -m sushifinder.menus --offline        # go over the cached pages again

Eight sites at a time, one page at a time per site. Every page goes to a cache
first, and the lines are then read from there.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import time
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import date, timedelta
from functools import cache
from pathlib import Path

from ..config import API_DIR, REPO_DIR, get_settings
from ..discovery.__main__ import read_places, write_json
from ..ontology import Ontology
from ..reader import MenuReader
from ..reader.fetch import FetchRefused, Page, PageFetcher
from ..real.formats import corrected, read_formats, still_its_menu
from ..real.models import Formats, Place, PlaceMenu, PricePoint
from ..store import open_store
from . import decisions
from .crawl import TEMPORARY, USER_AGENT, Cache, Pace, Site, elsewhere, taken_over, visit
from .extract import Doubt, extract, page_lines
from .render import Renderer, find_browser

log = logging.getLogger("menus")

#: More branches than this on one site, and its menu says little about any one of them.
MAX_BRANCHES = 8
SITES_AT_ONCE = 8
READERS = 4
CACHE_DAYS = 7
#: Fewer lines of text than this, and the page is filled in by JavaScript.
FEW_LINES = 12


@cache
def the_reader() -> MenuReader:
    return MenuReader(Ontology.load(REPO_DIR / "data"), settle=True)


def fetch_all(
    sites: list[str], folder: Path, browser: str | None = None, ask_again: bool = False
) -> None:
    """Fill the cache. Slow on purpose: see crawl.py for the pauses."""
    fetcher = PageFetcher(user_agent=USER_AGENT, pdf=True, crawl_delay=Pace())
    cached = Cache(folder, max_age_days=CACHE_DAYS, ask_again=ask_again)
    if ask_again:
        # Many small sites share one host, which counts all requests together.
        pace = Pace()
        fetcher = PageFetcher(
            user_agent=USER_AGENT, pdf=True, crawl_delay=lambda _, asked: pace("all", asked)
        )
    if browser:
        # What is in the cache is the empty page, so it is asked for again.
        cached = Cache(folder, max_age_days=0)
        empty = lambda page: len(page_lines(page)) < FEW_LINES  # noqa: E731
        fetcher.fetch = Renderer(browser, USER_AGENT, fetcher.fetch, empty)  # type: ignore[method-assign]

    def work(url: str) -> None:
        try:
            visit(url, fetcher, cached)
        except Exception:
            log.exception("%s failed", url)

    with ThreadPoolExecutor(1 if ask_again else SITES_AT_ONCE) as pool:
        for count, _ in enumerate(pool.map(work, sites), 1):
            if count % 50 == 0:
                log.info("fetched %d of %d sites", count, len(sites))


def read_cached(job: tuple[str, list[Place], Path, str]) -> tuple[list[PlaceMenu], list[dict]]:
    url, places, folder, today = job
    fetcher = PageFetcher(user_agent=USER_AGENT, pdf=True)
    fetcher.fetch = offline  # type: ignore[method-assign]
    try:
        cached = Cache(folder, max_age_days=36500)
        site = visit(url, fetcher, cached)
        day = cached.fetched_on(url) or today
        menus, doubts = read_site(places, site, the_reader(), day)
    except Exception as error:
        note = f"The reader stopped with {type(error).__name__}."
        return [PlaceMenu(place=p.id, status="unreachable", note=note) for p in places], []
    return menus, [{"place": places[0].id, **vars(d)} for d in doubts]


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
        if taken_over(place, site):
            note = "Its web address now leads to a site that does not mention it."
            menus.append(PlaceMenu(place=place.id, status="gone", note=note, read_on=today))
            continue
        if elsewhere(place, site):
            note = "The site linked to it only gives numbers from somewhere else."
            urls = [site.pages[0].url]
            menus.append(
                PlaceMenu(place=place.id, status="elsewhere", note=note, urls=urls, read_on=today)
            )
            continue
        found = extract(place, site.pages, reader, today)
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
                read_on=max((x.read_on for x in [*found.lines, *found.packages]), default=today),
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
        had = old and (old.lines or old.packages)
        if had and menu.status in ("unreachable", "scripts", "gone"):
            kept.append(old)
            continue
        first = {x.id: x.first_seen for x in [*old.lines, *old.packages]} if old else {}
        for entry in [*menu.lines, *menu.packages]:
            entry.first_seen = min(first.get(entry.id, entry.first_seen), entry.first_seen)
        kept.append(menu)
    return kept


def current(
    menus: list[PlaceMenu], places: list[Place], researched: dict[str, Formats]
) -> list[PlaceMenu]:
    """Without menus read at an address that research has since corrected."""
    by_id = {p.id: p for p in places}
    return [
        m
        for m in menus
        if m.place not in by_id or still_its_menu(by_id[m.place], researched.get(m.place), m)
    ]


def own_sites_only(menus: list[PlaceMenu], places: list[Place]) -> list[PlaceMenu]:
    """Drop menus of places without a site of their own, such as one on an ordering platform."""
    with_site = {p.id for p in places if p.website}
    return [m for m in menus if m.place in with_site]


def add_prices(history: list[PricePoint], menus: list[PlaceMenu]) -> list[PricePoint]:
    """One entry for each line and day it was read, so a gap stays visible as a gap.

    Going over the same day's page again replaces what was read from it before.
    """
    again = {(x.place, x.read_on) for menu in menus for x in menu.lines}
    kept = [p for p in history if (p.place, p.seen_on) not in again]
    fresh = [
        PricePoint(line=x.id, place=x.place, seen_on=x.read_on, price=x.price, pieces=x.pieces)
        for menu in menus
        for x in menu.lines
        if x.price is not None
    ]
    return sorted([*kept, *fresh], key=lambda p: (p.place, p.line, p.seen_on))


def in_place(before: list[dict], now: list[dict]) -> list[dict]:
    """In the order the restaurants had, so a review shows what changed and not what moved."""
    order: dict[str, int] = {}
    for doubt in before:
        order.setdefault(doubt["place"], len(order))
    return sorted(now, key=lambda doubt: order.get(doubt["place"], len(order)))


def read_rows(path: Path, model):
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as rows:
        return [model.model_validate_json(row) for row in rows]


def write_rows(path: Path, rows) -> None:
    text = "".join(r.model_dump_json(by_alias=True, exclude_none=True) + "\n" for r in rows)
    path.write_text(text, encoding="utf-8")


def stale(places: list[Place], before: dict[str, PlaceMenu], days: int) -> set[str]:
    """Places never visited, and menus that were read longer ago than this."""
    limit = (date.today() - timedelta(days=days)).isoformat()
    return {
        p.id
        for p in places
        if not (menu := before.get(p.id)) or (menu.read_on is not None and menu.read_on < limit)
    }


def part_of(text: str) -> tuple[int, int]:
    """Reads "2/5", the second of five parts."""
    part, _, parts = text.partition("/")
    if not (part.isdecimal() and parts.isdecimal() and 1 <= int(part) <= int(parts)):
        raise argparse.ArgumentTypeError(f"{text!r} is not a part, such as 2/5")
    return int(part), int(parts)


def in_part(url: str, part: int, parts: int) -> bool:
    """The same part every time, so taking turns reaches each site once and none twice.

    Taking the oldest menus first would not: a site that is down keeps its old date and
    would be asked every time, in the place of others.
    """
    return int(hashlib.sha256(url.encode()).hexdigest(), 16) % parts == part - 1


def note_run(path: Path, kind: str, sites: int, started: float, results: Counter[str]) -> None:
    """Keep the last runs, so the admin page can show when menus were read and how it went."""
    runs = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
    runs.append(
        {
            "on": date.today().isoformat(),
            "kind": kind,
            "sites": sites,
            "minutes": round((time.monotonic() - started) / 60, 1),
            "results": dict(sorted(results.items())),
        }
    )
    write_json(path, runs[-50:])


def main() -> None:
    started = time.monotonic()
    parser = argparse.ArgumentParser(prog="sushifinder.menus", description=__doc__)
    parser.add_argument("--cache", type=Path, default=API_DIR / ".cache" / "pages")
    parser.add_argument("--out", type=Path, default=REPO_DIR / "data" / "real")
    parser.add_argument("--offline", action="store_true", help="only pages already in the cache")
    parser.add_argument(
        "--render", action="store_true", help="only sites that were empty without a browser"
    )
    parser.add_argument("--retry", action="store_true", help="only sites that failed for now")
    parser.add_argument("--stale", type=int, metavar="DAYS", help="only menus older than this")
    parser.add_argument(
        "--part", type=part_of, metavar="N/OF", help="only this share of the sites, such as 2/5"
    )
    parser.add_argument("--limit", type=int, help="read only this many sites")
    options = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    researched = {f.place: f for f in read_formats(options.out)}
    places = [corrected(p, researched.get(p.id)) for p in read_places(options.out / "places.jsonl")]
    sites = by_site(places)
    chosen = [url for url, group in sites.items() if len(group) <= MAX_BRANCHES]
    path = options.out / "menus.jsonl"
    before = {m.place: m for m in current(read_rows(path, PlaceMenu), places, researched)}
    browser, kind, wanted = None, "all sites", None
    if options.render:
        browser, kind = find_browser(), "with a browser"
        if not browser:
            parser.error("No Chrome or Chromium found. Set CHROME_PATH.")
        wanted = {m.place for m in before.values() if m.status == "scripts"}
    elif options.retry:
        kind, wanted = (
            "another try",
            {
                p
                for p, m in before.items()
                if m.status == "unreachable" and TEMPORARY.search(m.note or "")
            },
        )
    elif options.stale is not None:
        kind, wanted = "old menus", stale(places, before, options.stale)
    if wanted is not None:
        chosen = [url for url in chosen if any(p.id in wanted for p in sites[url])]
    if options.part:
        chosen = [url for url in chosen if in_part(url, *options.part)]
    chosen = chosen[: options.limit]
    if not options.offline:
        fetch_all(chosen, options.cache, browser, options.retry)
    today = date.today().isoformat()
    jobs = [(url, sites[url], options.cache, today) for url in chosen]
    menus: list[PlaceMenu] = []
    doubts: list[dict] = []
    with ProcessPoolExecutor(READERS) as pool:
        for found, unsure in pool.map(read_cached, jobs, chunksize=8):
            menus += found
            doubts += unsure

    with open_store(get_settings().database_url) as store:
        store.migrate()
        decided = decisions.collect(options.out, store)
    write_json(
        options.out / "menu-decisions.json",
        [d.model_dump(by_alias=True, exclude_none=True) for d in decided.values()],
    )
    branches = {p.id: [q.id for q in sites[url]] for url in chosen for p in sites[url]}
    doubts = decisions.apply(menus, doubts, decided, branches)
    # Counted before older menus are put back, or a site that is down would count as read.
    results = Counter(m.status for m in menus)
    menus = keep_history(menus, before)
    visited = {m.place for m in menus}
    menus += [m for id, m in before.items() if id not in visited]
    menus = own_sites_only(menus, places)
    menus.sort(key=lambda m: m.place)
    write_rows(path, menus)
    prices = options.out / "prices.jsonl"
    listed = {m.place for m in menus if m.status != "elsewhere"}
    history = [p for p in read_rows(prices, PricePoint) if p.place in listed]
    write_rows(prices, add_prices(history, menus))
    review = options.out / "menu-review.json"
    kept = json.loads(review.read_text(encoding="utf-8")) if review.exists() else []
    write_json(review, in_place(kept, [d for d in kept if d["place"] in listed - visited] + doubts))
    log.info("sites: %s", dict(Counter(m.status for m in menus)))
    log.info(
        "lines: %d, packages: %d",
        *(sum(len(getattr(m, k)) for m in menus) for k in ("lines", "packages")),
    )
    log.info("for review: %d", len(doubts))
    if not options.offline:
        note_run(options.out / "runs.json", kind, len(chosen), started, results)
