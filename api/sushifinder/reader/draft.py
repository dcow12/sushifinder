"""What the readers hand over: lines of text in, a reviewable draft out."""

from __future__ import annotations

from typing import NamedTuple

from pydantic import Field

from ..schemas import Model, Style, TierInclusion, TierRules

#: left, top, width and height of the area around a line, as shares of the image.
Box = tuple[float, float, float, float]


class SourceLine(NamedTuple):
    text: str
    #: How sure the text recognition was, from 0 to 1.
    score: float = 1.0
    box: Box | None = None
    #: How much lower the right end is than the left one, as a share of the image's height.
    drop: float = 0.0


class DraftItem(Model):
    id: str
    #: The menu text this was read from, word for word.
    source: str
    box: Box | None = None
    #: How much lower the right end of the line is, in a photo taken at an angle.
    drop: float = 0.0
    name: str
    #: A cut from the craving map, or null when the fish was not recognized.
    cut: str | None
    #: Other cuts the name could mean, for the review step.
    options: list[str] = Field(default_factory=list)
    style: Style
    #: Whether the dish or its heading names the style. Otherwise it is an assumption.
    style_stated: bool = Field(default=True, exclude=True)
    #: The same fish named again on the next line: "Egg", then "Tamago".
    also: str | None = Field(default=None, exclude=True)
    #: Other ways the same line is sold, under a heading such as "Sushi or Sashimi".
    either: list[tuple[Style, int | None]] = Field(default_factory=list, exclude=True)
    #: Whether the menu gives the piece count.
    pieces_stated: bool = Field(default=True, exclude=True)
    price: float | None
    pieces: int
    #: Only what the menu says. The review step shows the usual one next to it.
    preparation: str | None = None
    ingredients: list[str] = Field(default_factory=list)
    seasonal: bool = False
    #: Things a person should look at before saving.
    issues: list[str] = Field(default_factory=list)
    #: Whether the reader suggests saving this line.
    keep: bool = True


class DraftTier(Model):
    """An all-you-can-eat package as the menu describes it."""

    id: str
    source: str
    box: Box | None = None
    drop: float = 0.0
    name: str
    price: float | None
    #: Null when the menu gives no time limit.
    minutes: int | None
    includes: list[TierInclusion] = Field(default_factory=list)
    #: Cuts the menu says are extra or left out.
    excludes: list[str] = Field(default_factory=list)
    #: Included too, but not on the craving map: "Escolar".
    also: list[str] = Field(default_factory=list)
    styles: list[Style]
    rules: TierRules = Field(default_factory=TierRules)
    issues: list[str] = Field(default_factory=list)
    keep: bool = True


class Draft(Model):
    #: A guess at the name of the place. Often wrong, always editable.
    title: str | None = None
    items: list[DraftItem] = Field(default_factory=list)
    #: Text that was read but is not a dish.
    skipped: list[str] = Field(default_factory=list)
    tiers: list[DraftTier] = Field(default_factory=list)


def extend(item: DraftItem | DraftTier, line: SourceLine) -> None:
    """Let the mark on the photo cover one more line, along the slope of the text."""
    if item.box is None or line.box is None:
        item.box, item.drop = (item.box, item.drop) if item.box else (line.box, line.drop)
        return
    areas = [(item.box, item.drop), (line.box, line.drop)]
    widest, drop = max(areas, key=lambda area: area[0][2])
    slope = drop / widest[2] if widest[2] else 0.0
    left = min(box[0] for box, _ in areas)
    right = max(box[0] + box[2] for box, _ in areas)
    # Where the upper and lower edges would cross the left side of the photo.
    upper = min(box[1] + max(0.0, -d) - slope * box[0] for box, d in areas)
    lower = max(box[1] + box[3] - max(0.0, d) - slope * box[0] for box, d in areas)
    top = upper + min(slope * left, slope * right)
    bottom = lower + max(slope * left, slope * right)
    item.box = (left, top, right - left, bottom - top)
    item.drop = slope * (right - left)
