"""What the readers hand over: lines of text in, a reviewable draft out."""

from __future__ import annotations

from typing import NamedTuple

from pydantic import Field

from ..schemas import Model, Style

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


class Draft(Model):
    #: A guess at the name of the place. Often wrong, always editable.
    title: str | None = None
    items: list[DraftItem] = Field(default_factory=list)
    #: Text that was read but is not a dish.
    skipped: list[str] = Field(default_factory=list)
    #: All-you-can-eat packages that were noticed. They are not imported.
    packages: list[str] = Field(default_factory=list)
