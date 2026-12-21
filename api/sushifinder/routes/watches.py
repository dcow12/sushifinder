"""Alerts on real menus. A visitor is a random id kept by the browser, not an account."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import Field, field_validator

from ..real.watch import KEYS, MOST_WATCHES, Finds, Watch
from ..schemas import Model
from ..services import ServicesDep
from .visitor import VisitorDep

router = APIRouter(prefix="/watches", tags=["watches"])


class WatchIn(Model):
    query: str = Field(min_length=1, max_length=200)
    params: dict[str, str] = Field(default_factory=dict)

    @field_validator("query")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Say what to watch for.")
        return value.strip()

    @field_validator("params")
    @classmethod
    def _known(cls, value: dict[str, str]) -> dict[str, str]:
        return {k: v.strip()[:80] for k, v in value.items() if k in KEYS and v.strip()}


@router.get("")
def list_watches(services: ServicesDep, visitor: VisitorDep) -> list[Watch]:
    return services.watches.of(visitor)


@router.post("", status_code=201)
def add_watch(services: ServicesDep, visitor: VisitorDep, body: WatchIn) -> Watch:
    if services.watches.count(visitor) >= MOST_WATCHES:
        raise HTTPException(409, f"You can keep up to {MOST_WATCHES} alerts. Remove one first.")
    known = services.watches.of(visitor)
    if any(w.query.lower() == body.query.lower() and w.params == body.params for w in known):
        raise HTTPException(409, "You already have this alert.")
    near = body.params.get("near")
    if near and not services.where.named(near):
        raise HTTPException(422, "That place is not one we know. Try a town, county or ZIP code.")
    found = services.watches.look(body.query, body.params)
    if not found.craving:
        raise HTTPException(422, "Name a fish or a cut, so there is something to watch for.")
    return services.watches.add(visitor, body.query, body.params)


@router.delete("/{watch}", status_code=204)
def remove_watch(services: ServicesDep, visitor: VisitorDep, watch: str) -> None:
    if not services.watches.remove(visitor, watch):
        raise HTTPException(404, "This alert no longer exists.")


@router.post("/{watch}/restore")
def restore_watch(services: ServicesDep, visitor: VisitorDep, watch: str) -> Watch:
    """Undo a removal, with everything the alert had found."""
    if not services.watches.restore(visitor, watch):
        raise HTTPException(404, "This alert can no longer be brought back.")
    return next(w for w in services.watches.of(visitor) if w.id == watch)


@router.get("/finds")
def finds(services: ServicesDep, visitor: VisitorDep) -> Finds:
    return services.watches.finds(visitor)


@router.post("/finds/read")
def read_finds(services: ServicesDep, visitor: VisitorDep) -> Finds:
    services.watches.mark_read(visitor)
    return services.watches.finds(visitor)
