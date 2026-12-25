"""Real all-you-can-eat restaurants for one plate, by what their own pages say.

That a place sells all you can eat, what is on its menu and what the set price is
are three separate facts. A fish on the menu does not prove that the set price
covers it, so every pick says how far it is known and nothing is filled in.
"""

from __future__ import annotations

from typing import Literal

from ..schemas import Model
from .models import PlaceCard, PlaceLine, PlacePackage, Where
from .order import ALSO
from .store import RealData
from .where import NEARBY, Found

#: Places past the usual distance, for when there are few or none in reach.
MOST_BEYOND = 5

PickState = Literal[
    "included",  # The set menu names it.
    "listed",  # The menu has it on rice or on its own. The set price may leave it out.
    "roll",  # The menu names it, but only inside a roll.
    "unlisted",  # The lines that were read do not name it.
    "unread",  # No line of the menu could be read.
    "excluded",  # The set menu rules it out.
]
#: What the best known pick says about the place, in the order places are shown.
Answer = Literal["named", "roll", "unknown"]
ANSWERS: tuple[Answer, ...] = ("named", "roll", "unknown")


class AycePick(Model):
    cut: str
    state: PickState
    #: The line that names it, for "listed" and "roll".
    line: PlaceLine | None = None


class AycePlace(Model):
    place: PlaceCard
    answer: Answer
    picks: list[AycePick]
    #: Every set price that was read, lowest first. Empty when no page gave one.
    packages: list[PlacePackage]


class AyceAnswer(Model):
    where: Where | None = None
    #: Every open place in reach that sells all you can eat, best known first.
    places: list[AycePlace]
    #: The nearest ones farther away. Empty without a point to measure from.
    beyond: list[AycePlace]


def ayce_for(data: RealData, cuts: list[str], found: Found | None) -> AyceAnswer:
    where = found.where if found else None
    point = where is not None and where.kind == "point"
    cards = [
        card
        for card in data.cards(
            center=(where.lat, where.lng) if where and point else None,
            counties=found.counties if found else None,
        )
        if card.status == "open"
    ]
    packages = data.packages(card.id for card in cards)
    cards = [card for card in cards if sells_ayce(card, bool(packages.get(card.id)))]
    lines = data.lines(places=[card.id for card in cards])
    places = [
        _place(
            card,
            cuts,
            lines.get(card.id, []),
            sorted(packages.get(card.id, []), key=lambda p: (p.price, p.id)),
        )
        for card in cards
    ]
    far = [p for p in places if (p.place.distance_mi or 0.0) > NEARBY]
    return AyceAnswer(
        where=where,
        places=sorted((p for p in places if p not in far), key=_rank),
        beyond=sorted(far, key=lambda p: (p.place.distance_mi, p.place.id))[:MOST_BEYOND],
    )


def sells_ayce(card: PlaceCard, has_package: bool) -> bool:
    """A page that settles it wins, also when it says no or not for now."""
    claim = card.formats.ayce if card.formats else None
    return claim.state == "yes" if claim else has_package


def _place(
    card: PlaceCard, cuts: list[str], lines: list[PlaceLine], packages: list[PlacePackage]
) -> AycePlace:
    picks = [pick_for(cut, lines, packages) for cut in cuts]
    states = {pick.state for pick in picks}
    answer: Answer = "unknown"
    if states & {"included", "listed"}:
        answer = "named"
    elif "roll" in states:
        answer = "roll"
    return AycePlace(place=card, answer=answer, picks=picks, packages=packages)


def pick_for(cut: str, lines: list[PlaceLine], packages: list[PlacePackage]) -> AycePick:
    wanted = {cut, *ALSO.get(cut, ())}
    if any(wanted & set(package.includes) for package in packages):
        return AycePick(cut=cut, state="included")
    # "No tuna" rules out lean bluefin too, but "no lean bluefin" leaves other tuna.
    wider = {cut, *(word for word, also in ALSO.items() if cut in also)}
    if packages and all(wider & set(package.excludes) for package in packages):
        return AycePick(cut=cut, state="excluded")
    named = sorted((x for x in lines if x.cut in wanted), key=lambda x: (x.style != "nigiri", x.id))
    for line in named:
        if line.style in ("nigiri", "sashimi"):
            return AycePick(cut=cut, state="listed", line=line)
    if named:
        return AycePick(cut=cut, state="roll", line=named[0])
    return AycePick(cut=cut, state="unlisted" if lines else "unread")


def _rank(found: AycePlace) -> tuple:
    """How many picks are known to be there first, then the nearest, then a known price."""
    states = [pick.state for pick in found.picks]
    return (
        ANSWERS.index(found.answer),
        -states.count("included") - states.count("listed"),
        -states.count("included"),
        -states.count("roll"),
        states.count("excluded"),
        found.place.distance_mi or 0.0,
        not found.packages,
        found.place.name.lower(),
        found.place.id,
    )
