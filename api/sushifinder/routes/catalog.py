from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Query

from ..schemas import Catalog, Model, SearchResponse
from ..services import ServicesDep
from .visitor import MaybeVisitorDep

router = APIRouter(tags=["catalog"])


class Health(Model):
    status: str
    database: str
    #: Where background jobs run: "local" or "celery".
    jobs: str
    #: The embedding model in use, or null when search by meaning is off.
    model: str | None
    #: Who reads menu photos. "claude" means they are sent to Anthropic.
    photo_reader: Literal["local", "claude"]


@router.get("/health")
def health(services: ServicesDep) -> Health:
    return Health(
        status="ok",
        database=services.store.name,
        jobs=services.jobs.name,
        model=services.model_name,
        photo_reader="claude" if services.vision else "local",
    )


@router.get("/catalog")
def catalog(services: ServicesDep, visitor: MaybeVisitorDep) -> Catalog:
    """Everything in the database, with distances from the sample location."""
    store = services.store
    origin = store.origin()
    restaurants = store.restaurants_near(origin.lat, origin.lng, None, visitor)
    visible = [r.id for r in restaurants]
    return Catalog(
        as_of=store.as_of(),
        origin=origin,
        restaurants=restaurants,
        items=store.items(restaurant_ids=visible),
        ayce_tiers=store.tiers(visible),
    )


@router.get("/search")
def search(
    services: ServicesDep,
    visitor: MaybeVisitorDep,
    q: Annotated[str, Query(max_length=200)] = "",
    mi: Annotated[str | None, Query(description="Miles, or 'any'")] = None,
    pc: Annotated[str | None, Query(description="Most for one piece, or 'any'")] = None,
    pp: Annotated[str | None, Query(description="Most for an AYCE package, or 'any'")] = None,
    mode: str | None = None,
    style: str | None = None,
    sort: str | None = None,
) -> SearchResponse:
    """Takes the same parameters as the address of the search page.

    Filters in the sentence apply unless one of the parameters overrides them.
    """
    overrides = {"mi": mi, "pc": pc, "pp": pp, "mode": mode, "style": style, "sort": sort}
    return services.search.search(q, overrides, visitor=visitor)
