"""Types shared by the store, the search code and the HTTP responses.

Field names are sent in camelCase so the browser sees the same shapes as the
bundled sample data.
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

Style = Literal["nigiri", "sashimi", "roll", "handroll"]
Mode = Literal["any", "alacarte", "ayce"]
Sort = Literal["match", "price", "distance", "verified"]
Match = Literal["direct", "meaning", "related", "browse"]


class Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class Season(Model):
    months: list[int]
    note: str


class Cut(Model):
    id: str
    label: str
    species: str
    family: str
    neta: str
    aliases: list[str]
    fat: int
    texture: list[str]
    flavor: list[str]
    preparation: str
    ingredients: list[str]
    note: str
    look: str
    season: Season | None = None
    rare: bool = False
    #: Stands for menus that name the fish but not the cut or kind, such as plain "Tuna".
    unspecified: bool = False
    related: list[str] = Field(default_factory=list)


class CutGroup(Model):
    id: str
    label: str
    aliases: list[str]
    cuts: list[str]
    related: list[str]
    note: str
    qualifier: bool = False
    #: What a menu line that uses only this word is filed under.
    plain: str | None = None


class AbsentName(Model):
    id: str
    label: str
    aliases: list[str]
    related: list[str]


class Source(Model):
    """Where an imported menu came from."""

    kind: Literal["photo", "page", "text"]
    label: str
    url: str | None = None


class Restaurant(Model):
    id: str
    name: str
    kind: str
    lat: float
    lng: float
    distance_mi: float = 0.0
    #: Null for the bundled samples.
    source: Source | None = None


class MenuItem(Model):
    id: str
    restaurant_id: str
    cut: str
    name: str
    style: Style
    price: float = Field(gt=0)
    pieces: int = Field(gt=0)
    menu_text: str
    last_verified: str
    seasonal: bool = False
    #: Only when the menu says so. Otherwise the cut's usual preparation applies.
    preparation: str | None = None
    #: What comes on top of the fish itself.
    ingredients: list[str] = Field(default_factory=list)

    @property
    def per_piece(self) -> float:
        return self.price / self.pieces


class TierInclusion(Model):
    cut: str
    limit: int | None = None


class TierRules(Model):
    """House rules that change whether a package is worth it."""

    days: Literal["weekend", "weekday"] | None = None
    #: Charged for every piece left on the plate.
    leftover_fee: float | None = None
    #: Everyone at the table has to order it.
    whole_table: bool | None = None


class AyceTier(Model):
    id: str
    restaurant_id: str
    name: str
    price: float
    #: Null when the menu gives no time limit.
    time_limit_minutes: int | None
    includes: list[TierInclusion]
    excludes: list[str]
    rules: TierRules
    styles: list[Style]
    menu_text: str
    last_verified: str


class Filters(Model):
    max_distance: float | None = None
    max_piece_price: float | None = None
    max_ayce_price: float | None = None
    mode: Mode = "any"
    style: Style | None = None
    sort: Sort = "match"


class ResultBase(Model):
    id: str
    restaurant: Restaurant
    cut: Cut
    title: str
    match: Match
    #: Why a match by meaning was made, in words.
    reason: str | None = None
    menu_text: str
    last_verified: str


class PieceResult(ResultBase):
    kind: Literal["piece"] = "piece"
    item: MenuItem
    per_piece: float


class AyceResult(ResultBase):
    kind: Literal["ayce"] = "ayce"
    tier: AyceTier
    inclusions: list[TierInclusion]


SearchResult = Annotated[PieceResult | AyceResult, Field(discriminator="kind")]


class Exclusion(Model):
    tier: AyceTier
    restaurant: Restaurant
    cuts: list[Cut]


class Meaning(Model):
    """What the semantic part of a search did."""

    used: bool
    #: Cuts found by meaning, best first.
    cuts: list[str] = []
    #: Attributes that were asked for or ruled out, such as "cooked" or "not briny".
    understood: list[str] = []
    #: The words did not resemble any sushi.
    off_topic: bool = False


class SearchResponse(Model):
    query: str
    filters: Filters
    results: list[SearchResult]
    exclusions: list[Exclusion]
    unknown: list[str]
    excluded: list[str]
    absent: list[str]
    meaning: Meaning
    #: Whether any menu line, now or later, could be what was asked for.
    answerable: bool


class Origin(Model):
    label: str
    lat: float
    lng: float


class Catalog(Model):
    as_of: str
    origin: Origin
    restaurants: list[Restaurant]
    items: list[MenuItem]
    ayce_tiers: list[AyceTier]
