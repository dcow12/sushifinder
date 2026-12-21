"""One restaurant as one source describes it, before sources are compared."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Literal
from urllib.parse import urlsplit

from ..real.models import SourceName

Status = Literal["open", "closed", "unknown"]

#: Listing, ordering and social sites. A link to one of them is not the restaurant's own site.
NOT_OWN_SITES = (
    "visitmontgomery.com", "runinout.com", "getluckyaf.com", "kwickmenu.com",
    "yelp.com", "facebook.com", "fb.com", "instagram.com", "tiktok.com", "twitter.com", "x.com",
    "linktr.ee", "google.com", "goo.gl", "g.page", "business.site", "tripadvisor.com",
    "foursquare.com", "doordash.com", "ubereats.com", "grubhub.com", "seamless.com",
    "postmates.com", "toasttab.com", "clover.com", "mealkeyway.com", "chownow.com", "slicelife.com",
    "beyondmenu.com", "menufy.com", "opentable.com", "resy.com", "exploretock.com", "tock.com",
    "allmenus.com", "menupix.com", "zmenu.com", "restaurantji.com", "yellowpages.com",
    "mapquest.com", "order.online", "ezcater.com", "app.adoluna.com", "square.site",
)  # fmt: skip


TRACKING = re.compile(r"(?i)utm_|y_source|fbclid|gclid")


@dataclass(frozen=True)
class SourceInfo:
    label: str
    url: str
    license: str
    license_url: str


SOURCES: dict[SourceName, SourceInfo] = {
    "osm": SourceInfo(
        "OpenStreetMap contributors",
        "https://www.openstreetmap.org/copyright",
        "ODbL-1.0",
        "https://opendatacommons.org/licenses/odbl/1-0/",
    ),
    "overture": SourceInfo(
        "Overture Maps Foundation",
        "https://docs.overturemaps.org/attribution/",
        "CDLA-Permissive-2.0",
        "https://cdla.dev/permissive-2-0/",
    ),
    "dc-bbl": SourceInfo(
        "DC Department of Licensing and Consumer Protection",
        "https://opendata.dc.gov/datasets/basic-business-licenses",
        "CC-BY-4.0",
        "https://creativecommons.org/licenses/by/4.0/",
    ),
}


@dataclass
class Record:
    source: SourceName
    #: The id inside the source, such as "node/123".
    id: str
    name: str
    lat: float
    lng: float
    #: When the source last changed or checked it. An ISO date.
    updated: str | None = None
    license: str = ""
    street: str | None = None
    city: str | None = None
    postcode: str | None = None
    phone: str | None = None
    website: str | None = None
    menu_url: str | None = None
    hours: str | None = None
    #: Lower-case words the source uses for the kind of place.
    categories: list[str] = field(default_factory=list)
    status: Status = "unknown"
    #: The source's own confidence that the place exists, from 0 to 1.
    confidence: float | None = None
    dine_in: bool | None = None
    takeout: bool | None = None
    delivery: bool | None = None

    @property
    def key(self) -> str:
        return f"{self.source}:{self.id}"


def clean_phone(raw: str | None) -> str | None:
    """A US number as +1XXXXXXXXXX. Anything else is dropped."""
    digits = re.sub(r"\D", "", (raw or "").split(";")[0])
    digits = digits[1:] if len(digits) == 11 and digits[0] == "1" else digits
    return f"+1{digits}" if len(digits) == 10 and digits[0] not in "01" else None


def clean_website(raw: str | None) -> str | None:
    """The restaurant's own site. Listing, delivery and social pages do not count."""
    text = (raw or "").split(";")[0].strip()
    if not text or " " in text:
        return None
    if "//" not in text:
        text = f"https://{text}"
    try:
        parts = urlsplit(text)
        host = (parts.hostname or "").lower()
    except ValueError:
        return None
    if parts.scheme not in ("http", "https") or "." not in host:
        return None
    if any(host == site or host.endswith(f".{site}") for site in NOT_OWN_SITES):
        return None
    # Tracking parameters say nothing about the restaurant.
    query = "&".join(p for p in parts.query.split("&") if p and not TRACKING.match(p))
    return f"{parts.scheme}://{parts.netloc.lower()}{parts.path or '/'}" + (
        f"?{query}" if query else ""
    )


def site_of(website: str | None) -> str | None:
    host = urlsplit(website).hostname if website else None
    return host.removeprefix("www.") if host else None


def clean_street(raw: str | None) -> str | None:
    """The street line alone: some sources repeat the city, state and ZIP code in it."""
    text = re.sub(r"\s+", " ", raw or "").strip(" ,")
    text = re.sub(r"(?i),\s*(?:USA|United States)$", "", text)
    text = re.sub(r"(?:,\s*[^,\d]+)?,\s*(?:VA|MD|DC)\.?(?:,?\s*\d{5}(?:-\d{4})?)?$", "", text)
    return text if re.search(r"[A-Za-z]{2}", text) else None


def clean_postcode(raw: str | None) -> str | None:
    match = re.match(r"\s*(\d{5})(?:-\d{4})?\s*$", raw or "")
    return match[1] if match else None


SMALL = {"of", "the", "and"}


def clean_city(raw: str | None) -> str | None:
    text = re.sub(r"\s+", " ", (raw or "").split(",")[0]).strip()
    if not re.search(r"[A-Za-z]{2}", text):
        return None
    if text.isupper() or text.islower():
        words = text.lower().split()
        text = " ".join(w if w in SMALL and i else w.capitalize() for i, w in enumerate(words))
    return text[:60]
