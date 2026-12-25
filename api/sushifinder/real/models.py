"""Real restaurants and what their menus say. Kept apart from the invented samples."""

from __future__ import annotations

from typing import Literal

from pydantic import Field, model_validator

from ..schemas import Match, Model, Style

SourceName = Literal["osm", "overture", "dc-bbl"]
Level = Literal["sushi", "japanese"]


class SourceRef(Model):
    source: SourceName
    record: str
    license: str
    #: When the source itself last touched the record.
    updated: str | None = None
    #: When this project last read it there.
    checked: str


class FormatClaim(Model):
    """One way of ordering, as a page states it."""

    #: "suspended" when the restaurant says it has stopped for now. "no" only when it says so.
    state: Literal["yes", "no", "suspended"]
    #: Set when the page limits it, such as all you can eat for guests who dine in.
    channel: Literal["dine-in", "takeout"] | None = None
    #: Any other limit, in a few words: "Sunday brunch".
    when: str | None = None
    #: The words that say so, short.
    quote: str
    url: str
    #: Whose page it is. "ordering" is the restaurant's online ordering page, linked from its
    #: own site. "social" is its own social media page, readable without signing in. "press" is a
    #: newspaper or guide, for a site that cannot be read: not the restaurant's own words.
    source: Literal["own-site", "ordering", "social", "press"] = "own-site"
    checked: str


class SiteFix(Model):
    """A web address that research corrected."""

    #: Null when the old address is no longer the restaurant's and no other was found.
    url: str | None = None
    was: str | None = None
    reason: str
    checked: str


class Formats(Model):
    """How one restaurant sells sushi. A claim that is absent is not known."""

    place: str
    ayce: FormatClaim | None = None
    by_piece: FormatClaim | None = None
    by_plate: FormatClaim | None = None
    #: What could not be confirmed, for visitors.
    note: str | None = None
    site: SiteFix | None = None
    #: Another entry that looks like the same restaurant, for the review queue.
    same_as: str | None = None
    #: Why a person should look at this entry, for the review queue.
    doubt: str | None = None
    checked: str

    @property
    def offers_ayce(self) -> bool:
        return self.ayce is not None and self.ayce.state == "yes"

    @property
    def offers_pieces(self) -> bool:
        return self.by_piece is not None and self.by_piece.state == "yes"


class Place(Model):
    id: str
    name: str
    lat: float
    lng: float
    state: str
    #: Census code of the county or independent city.
    county: str
    county_name: str
    #: The city in the postal address, which can differ from the city around it.
    city: str | None = None
    postcode: str | None = None
    street: str | None = None
    phone: str | None = None
    website: str | None = None
    menu_url: str | None = None
    #: As OpenStreetMap writes them.
    hours: str | None = None
    kind: str | None = None
    #: "sushi" when a source says so. "japanese" when none does.
    level: Level
    evidence: list[str]
    #: "unsure" when sources disagree, or the only one doubts itself.
    status: Literal["open", "unsure", "closed"]
    status_note: str | None = None
    dine_in: bool | None = None
    takeout: bool | None = None
    delivery: bool | None = None
    sources: list[SourceRef]
    #: Which source each fact came from.
    facts: dict[str, SourceName]
    first_seen: str
    last_checked: str
    #: Kept in formats.jsonl and joined when the data is loaded.
    formats: Formats | None = None


#: How a menu line came to be known. Nothing is "confirmed" until a person compared it.
Certainty = Literal["machine", "confirmed"]
MenuStatus = Literal[
    "read",  # At least one line was found.
    "nothing",  # Pages were read, and no sushi with a name on the craving map was on them.
    "scripts",  # The page is empty without JavaScript.
    "blocked",  # The site asks automated readers to stay out.
    "unreachable",  # The site did not answer.
    "elsewhere",  # Its site only names places outside the region.
    "gone",  # Its web address no longer exists, which can mean the place closed.
    "no-site",  # No site of its own is known.
    "unread",  # Not tried yet.
]


class PlaceLine(Model):
    """One dish on a restaurant's own menu."""

    id: str
    place: str
    cut: str
    name: str
    style: Style
    #: As printed. Null when the menu gives no price.
    price: float | None = None
    #: Null when the menu does not say how many pieces the price is for.
    pieces: int | None = None
    menu_text: str
    url: str
    #: The day this line was last seen on the menu.
    read_on: str
    first_seen: str
    certainty: Certainty = "machine"
    seasonal: bool = False
    preparation: str | None = None
    ingredients: list[str] = Field(default_factory=list)

    @property
    def per_piece(self) -> float | None:
        """The price of one piece of fish. A slice of a roll is not one, so a roll has none."""
        if self.style == "roll":
            return None
        return self.price / self.pieces if self.price and self.pieces else None


class PackageNote(Model):
    """A limit on a set price, in the menu's own words."""

    text: str
    url: str


def unique_object(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate JSON key")
    return result


class Allowance(Model, extra="forbid"):
    state: Literal["capped", "unlimited"]
    excerpt: str = Field(pattern=r"\S")
    limit: int | None = Field(default=None, strict=True, gt=0)

    @model_validator(mode="after")
    def consistent(self):
        if (self.state == "capped") != (self.limit is not None):
            raise ValueError("Only capped fish require a total per person")
        return self


class PlacePackage(Model):
    """An all-you-can-eat offer on a restaurant's own menu."""

    id: str
    place: str
    name: str
    price: float
    time_limit_minutes: int | None = None
    #: "lunch", "dinner" or null when the menu does not say.
    meal: str | None = None
    #: Cuts the menu names as part of it, and those it rules out.
    includes: list[str] = Field(default_factory=list)
    excludes: list[str] = Field(default_factory=list)
    allowances: dict[str, Allowance] = Field(default_factory=dict)

    #: Set when the menu keeps this price to weekdays. Null when it does not say.
    weekdays_only: PackageNote | None = None
    #: Set when sashimi costs more on top. Null when the menu does not say.
    sashimi_extra: PackageNote | None = None
    menu_text: str
    url: str
    read_on: str
    first_seen: str
    certainty: Certainty = "machine"

    @model_validator(mode="after")
    def coverage(self):
        cuts = self.includes + self.excludes
        if len(set(cuts)) != len(cuts) or set(self.allowances).difference(self.includes):
            raise ValueError("Each allowance needs one unambiguous inclusion")
        if self.allowances and not all(
            s.strip() for s in (self.url, self.menu_text, self.read_on, self.first_seen)
        ):
            raise ValueError("Missing package provenance")
        return self


class PlaceMenu(Model):
    """The latest attempt to read a restaurant's own menu."""

    place: str
    status: MenuStatus
    #: In words, for the page and the admin.
    note: str | None = None
    urls: list[str] = Field(default_factory=list)
    read_on: str | None = None
    lines: list[PlaceLine] = Field(default_factory=list)
    packages: list[PlacePackage] = Field(default_factory=list)


class PricePoint(Model):
    """What one line cost on the day it was read."""

    line: str
    place: str
    seen_on: str
    price: float
    pieces: int | None = None


class MenuSummary(Model):
    status: MenuStatus
    read_on: str | None = None
    lines: int = 0
    note: str | None = None


class PlaceCard(Model):
    """A restaurant in a list."""

    id: str
    name: str
    lat: float
    lng: float
    state: str
    county_name: str
    city: str | None = None
    street: str | None = None
    postcode: str | None = None
    phone: str | None = None
    website: str | None = None
    hours: str | None = None
    kind: str | None = None
    level: Level
    status: Literal["open", "unsure", "closed"]
    status_note: str | None = None
    evidence: list[str]
    #: How many sources list it.
    source_count: int
    last_checked: str
    #: Null until there is a point to measure from.
    distance_mi: float | None = None
    formats: Formats | None = None
    menu: MenuSummary


class PlaceResult(Model):
    place: PlaceCard
    match: Match
    reason: str | None = None
    #: The menu lines that answer the craving, best first.
    lines: list[PlaceLine] = Field(default_factory=list)
    packages: list[PlacePackage] = Field(default_factory=list)
    #: The package does not name its fish. The place matches because its menu lists it.
    inferred: bool = False
    #: The lowest price for one piece among those lines.
    per_piece: float | None = None


class Point(Model):
    """A restaurant on the map."""

    id: str
    name: str
    lat: float
    lng: float
    #: "match" when its menu answers, "unread" when nobody knows yet.
    kind: Literal["match", "related", "unread"]
    per_piece: float | None = None
    formats: Formats | None = None


class Where(Model):
    """The place a search is about."""

    label: str
    kind: Literal["point", "area"]
    #: Where distances are measured from, or the middle of the area.
    lat: float
    lng: float


class PlaceFilters(Model):
    max_distance: float | None = None
    max_piece_price: float | None = None
    max_ayce_price: float | None = None
    #: "both" asks for places that sell sushi either way.
    mode: Literal["any", "both", "alacarte", "ayce"] = "any"
    style: Style | None = None
    sort: Literal["match", "price", "distance", "verified"] = "match"
    kind: str | None = None


class Spread(Model):
    """Where the answers lie before any price limit, for the grains above the sliders."""

    pieces: list[float] = Field(default_factory=list)
    packages: list[float] = Field(default_factory=list)
    miles: list[float] = Field(default_factory=list)


class PlaceSearch(Model):
    query: str
    where: Where | None = None
    filters: PlaceFilters
    #: What the words were read as.
    craving: list[str]
    #: Whether every named fish has to be on the same menu.
    all_of: bool = False
    unknown: list[str]
    excluded: list[str]
    #: "torched" for "aburi salmon": only lines that say so count.
    preparation: str | None = None
    #: Names the craving map knows but cannot look up on a menu.
    absent: list[str]
    #: Whether a menu line could ever answer this.
    answerable: bool
    understood: list[str] = Field(default_factory=list)
    results: list[PlaceResult]
    total: int
    #: Sushi places in reach whose menu nobody has read, nearest first.
    unread: list[PlaceCard]
    unread_total: int
    #: Places in reach whose menu was read and does not list it.
    without: int
    #: Sushi places in reach whose way of ordering, when one was asked for, is not confirmed.
    unconfirmed: int = 0
    points: list[Point]
    spread: Spread
