"""Where the rare cuts are, where they were, and when somebody last looked."""

from __future__ import annotations

from itertools import groupby

from fastapi import APIRouter

from ..schemas import Model, Restaurant
from ..services import ServicesDep
from .visitor import MaybeVisitorDep

router = APIRouter(tags=["rare"])


class Check(Model):
    """One look at one menu."""

    date: str
    on_menu: bool
    per_piece: float | None


class RarePlace(Model):
    restaurant: Restaurant
    #: Whether the latest check found it.
    on_menu: bool
    last_checked: str
    #: The latest check that found it, with what the menu said then.
    last_seen: str
    per_piece: float
    menu_text: str
    #: Every check, oldest first.
    checks: list[Check]


class RareCut(Model):
    cut: str
    #: On the menu first, then by the latest sighting, then by distance.
    places: list[RarePlace]


@router.get("/rare")
def rare(services: ServicesDep, visitor: MaybeVisitorDep) -> list[RareCut]:
    store = services.store
    origin = store.origin()
    restaurants = {r.id: r for r in store.restaurants_near(origin.lat, origin.lng, None, visitor)}
    cuts = [c.id for c in services.ontology.cuts if c.rare]
    found: dict[str, list[RarePlace]] = {cut: [] for cut in cuts}
    sightings = store.sightings(cuts, list(restaurants))
    for (cut, place), group in groupby(sightings, key=lambda s: (s.cut, s.restaurant_id)):
        checks = list(group)
        seen = [s for s in checks if s.on_menu]
        if not seen:
            continue
        found[cut].append(
            RarePlace(
                restaurant=restaurants[place],
                on_menu=checks[-1].on_menu,
                last_checked=checks[-1].seen_on,
                last_seen=seen[-1].seen_on,
                per_piece=seen[-1].per_piece or 0,
                menu_text=seen[-1].menu_text or "",
                checks=[
                    Check(date=s.seen_on, on_menu=s.on_menu, per_piece=s.per_piece) for s in checks
                ],
            )
        )
    for places in found.values():
        places.sort(key=lambda p: p.restaurant.distance_mi)
        places.sort(key=lambda p: (p.on_menu, p.last_seen), reverse=True)
    return [RareCut(cut=cut, places=places) for cut, places in found.items()]
