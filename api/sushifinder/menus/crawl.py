"""Finds the menu pages of one restaurant's own site, within the site's rules.

A few pages per site, one at a time, with a pause between them. robots.txt and
its crawl delay are obeyed, and a site whose terms rule out automated reading is
left alone. Links to other sites, such as ordering platforms, are not followed.
"""

from __future__ import annotations

import hashlib
import json
import re
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from datetime import date
from pathlib import Path
from urllib.parse import urldefrag, urljoin, urlsplit

from bs4 import BeautifulSoup

from ..discovery.match import words
from ..discovery.records import NOT_OWN_SITES
from ..discovery.regions import LOCAL_CODES
from ..reader.fetch import FetchRefused, Page, PageFetcher
from ..real.models import MenuStatus, Place

USER_AGENT = "SushiFinder/0.1 (reads restaurants' own menus, a few pages at a time)"
MAX_PAGES = 7
PAUSE = 2.0
#: A site that asks for a longer pause than this is read more slowly than it is worth.
MAX_PAUSE = 20.0

MENU_LINK = re.compile(
    r"menu|sushi|sashimi|nigiri|\bmaki|\brolls?\b|dinner|lunch|omakase|ayce|all[- ]you[- ]can|"
    r"a[- ]la[- ]carte|happy[- ]hour",
    re.I,
)
#: Pages that never hold a dish.
OTHER_LINK = re.compile(
    r"gift|career|job|contact|reserv|login|account|cart|checkout|catering|privacy|blog|event|"
    r"facebook|instagram|\.(?:jpe?g|png|gif|webp|svg|mp4|docx?)(?:$|\?)|/feed|wp-json|tel:|mailto:",
    re.I,
)
TERMS_LINK = re.compile(r"\bterms\b|conditions of use", re.I)
#: What terms of use say when they rule this out.
FORBIDS = re.compile(
    r"(?:scrap(?:e|ing)|crawl(?:er|ing)?|spiders?|robots?|automated (?:means|device|system|process|"
    r"script)|data mining)",
    re.I,
)


@dataclass
class Site:
    """What a visit to one site found."""

    status: MenuStatus
    note: str | None = None
    pages: list[Page] = field(default_factory=list)


class Pace:
    """Keeps requests to one site apart, however many threads there are."""

    def __init__(self, pause: float = PAUSE, sleep: Callable[[float], None] = time.sleep) -> None:
        self._pause, self._sleep = pause, sleep
        self._next: dict[str, float] = {}
        self._lock = threading.Lock()

    def __call__(self, site: str, asked: float) -> None:
        if asked > MAX_PAUSE:
            raise FetchRefused("The site asks for long pauses between pages.")
        with self._lock:
            now = time.monotonic()
            start = max(now, self._next.get(site, now))
            self._next[site] = start + max(self._pause, asked)
        self._sleep(start - now)


GAMBLING = re.compile(r"\b(?:slot (?:gacor|online)|slot\s?88|casino|togel|judi|sportsbook)\b")
PHONE = re.compile(r"(?<!\d)\(?([2-9]\d{2})\)?[-. ]\s?[2-9]\d{2}[-. ]\d{4}(?!\d)")


#: Worth another visit. A 403 is an answer, and it is respected.
TEMPORARY = re.compile(r"status (?:429|5\d\d)|took too long|could not be reached")


class Cache:
    """Raw pages, outside git, so a better reader can go over them again without a new visit."""

    def __init__(self, folder: Path, max_age_days: float, ask_again: bool = False) -> None:
        self._folder, self._age = folder, max_age_days * 86_400
        self._ask_again = ask_again

    def fetched_on(self, url: str) -> str | None:
        """The day this page was fetched, which is what a price was true on."""
        about = self._folder / f"{hashlib.sha256(url.encode()).hexdigest()[:24]}.json"
        if not about.exists():
            return None
        known = json.loads(about.read_text(encoding="utf-8"))
        return known.get("fetchedOn") or date.fromtimestamp(about.stat().st_mtime).isoformat()

    def get(self, url: str, fetch: Callable[[str], Page]) -> Page:
        name = hashlib.sha256(url.encode()).hexdigest()[:24]
        about, body = self._folder / f"{name}.json", self._folder / f"{name}.body"
        if about.exists() and time.time() - about.stat().st_mtime < self._age:
            known = json.loads(about.read_text(encoding="utf-8"))
            refused = known.get("refused")
            if refused and not (self._ask_again and TEMPORARY.search(refused)):
                raise FetchRefused(refused)
            if not refused:
                return Page(known["url"], known["type"], body.read_bytes(), self.fetched_on(url))
        self._folder.mkdir(parents=True, exist_ok=True)
        try:
            page = fetch(url)
        except FetchRefused as error:
            about.write_text(json.dumps({"asked": url, "refused": str(error)}), encoding="utf-8")
            raise
        page = replace(page, fetched_on=date.today().isoformat())
        body.write_bytes(page.body)
        known = {
            "asked": url,
            "url": page.url,
            "type": page.content_type,
            "fetchedOn": page.fetched_on,
        }
        about.write_text(json.dumps(known), encoding="utf-8")
        return page


def taken_over(place: Place, site: Site) -> bool:
    """Whether the address now shows something that has nothing to do with the restaurant.

    Lapsed addresses get bought, often for gambling pages, and visitors must not be sent there.
    """
    html = [page for page in site.pages if "pdf" not in page.content_type]
    if not html:
        return False
    text = " ".join(_text(page) for page in html).lower()
    name = [word for word in words(place.name) if len(word) > 2]
    phone = re.sub(r"\D", "", place.phone or "")[-10:]
    if any(word in text for word in name) or (place.city and place.city.lower() in text):
        return False
    if phone and phone in re.sub(r"\D", "", text):
        return False
    moved = _host(html[0].url) != _host(place.website or "")
    return moved or GAMBLING.search(text) is not None


def elsewhere(place: Place, site: Site) -> bool:
    """Whether every phone number on a site is from outside the region, and nothing ties it here.

    Open data sometimes links a restaurant to another one of the same name.
    """
    text = " ".join(_text(page) for page in site.pages if "pdf" not in page.content_type)
    phone = re.sub(r"\D", "", place.phone or "")[-10:]
    if phone and phone in re.sub(r"\D", "", text):
        return False
    if place.postcode and place.postcode[:5] in text:
        return False
    if place.city and place.city.lower() in text.lower():
        return False
    codes = set(PHONE.findall(text))
    return bool(codes) and not codes & LOCAL_CODES


def visit(start: str, fetcher: PageFetcher, cache: Cache) -> Site:
    """Read the start page and the menu pages it links to."""
    try:
        home = cache.get(start, fetcher.fetch)
    except FetchRefused as error:
        return Site(_why(str(error)), str(error))
    site = _host(home.url)
    links = _links(home)
    for url, text in links:
        if TERMS_LINK.search(text) or re.search(r"/terms", url):
            try:
                terms = cache.get(url, fetcher.fetch)
            except FetchRefused:
                continue
            if FORBIDS.search(_text(terms)):
                return Site("blocked", "Its terms of use rule out automated reading.")
            break
    pages, seen = [home], {_same(home.url), _same(start)}
    queue = _menu_links(links, site)
    while queue and len(pages) < MAX_PAGES:
        url = queue.pop(0)
        if _same(url) in seen:
            continue
        seen.add(_same(url))
        try:
            page = cache.get(url, fetcher.fetch)
        except FetchRefused:
            continue
        if _host(page.url) != site and "pdf" not in page.content_type:
            continue
        seen.add(_same(page.url))
        pages.append(page)
        # A menu page often links to one page per section.
        queue += [u for u in _menu_links(_links(page), site) if _same(u) not in seen]
    return Site("read", None, pages)


def _why(message: str) -> MenuStatus:
    if "address does not exist" in message:
        return "gone"
    refused = ("robots.txt" in message and "asks" in message) or "long pauses" in message
    return "blocked" if refused else "unreachable"


def _host(url: str) -> str:
    return (urlsplit(url).hostname or "").removeprefix("www.")


def _same(url: str) -> str:
    parts = urlsplit(urldefrag(url)[0])
    return f"{_host(url)}{parts.path.rstrip('/')}?{parts.query}"


def _links(page: Page) -> list[tuple[str, str]]:
    if not page.content_type.startswith(("text/html", "application/xhtml")):
        return []
    soup = BeautifulSoup(page.text, "html.parser")
    base = soup.find("base", href=True)
    root = urljoin(page.url, str(base["href"])) if base else page.url
    found = []
    for tag in soup.find_all("a", href=True):
        try:
            url = urldefrag(urljoin(root, str(tag["href"]).strip()))[0]
        except ValueError:
            continue
        if url.startswith(("http://", "https://")):
            found.append((url, tag.get_text(" ", strip=True)[:80]))
    return found


def _own_file(url: str, text: str) -> bool:
    """A menu PDF that the site links to, kept on its builder's file server."""
    path, host = urlsplit(url).path, _host(url)
    if not path.lower().endswith(".pdf"):
        return False
    if any(host == other or host.endswith(f".{other}") for other in NOT_OWN_SITES):
        return False
    return MENU_LINK.search(f"{text} {path.rsplit('/', 1)[-1]}") is not None


def _menu_links(links: list[tuple[str, str]], site: str) -> list[str]:
    """Links to menu pages of the same site, the most telling first."""
    scored: dict[str, int] = {}
    for url, text in links:
        path = urlsplit(url).path
        if _host(url) != site and not _own_file(url, text):
            continue
        if OTHER_LINK.search(url) or OTHER_LINK.search(text):
            continue
        score = 2 * bool(MENU_LINK.search(text)) + bool(MENU_LINK.search(path))
        score += 2 * bool(re.search(r"sushi|sashimi|nigiri|a la carte", f"{text} {path}", re.I))
        if score:
            scored[url] = max(score, scored.get(url, 0))
    return sorted(scored, key=lambda u: -scored[u])


def _text(page: Page) -> str:
    return BeautifulSoup(page.text, "html.parser").get_text(" ", strip=True)
