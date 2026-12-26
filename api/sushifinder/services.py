"""Builds the pieces once at start-up and hands them to the routes."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request

from . import alerts, imports  # noqa: F401 - they register their jobs
from .config import Settings
from .embeddings import Embedder, ModelMissing, OnnxEmbedder
from .jobs import JobRunner, open_runner
from .ontology import Ontology
from .reader import MenuReader
from .reader.fetch import PageFetcher
from .reader.vision import VisionReader
from .real.desk import Desk
from .real.pricing import PricingService
from .real.search import PlaceSearchService
from .real.store import RealData
from .real.watch import Watches
from .real.where import Places
from .search import SearchService
from .semantic import SemanticIndex
from .store import Store, open_store

log = logging.getLogger(__name__)


@dataclass
class Services:
    store: Store
    ontology: Ontology
    search: SearchService
    semantic: SemanticIndex | None
    model_name: str | None
    jobs: JobRunner
    reader: MenuReader
    fetcher: PageFetcher
    vision: VisionReader | None
    settings: Settings
    #: Real restaurants. Everything above that says "store" also holds the samples.
    real: RealData
    where: Places
    places: PlaceSearchService
    desk: Desk
    watches: Watches
    pricing: PricingService | None

    def close(self) -> None:
        self.jobs.close()
        self.store.close()


def build_services(settings: Settings, embedder: Embedder | None = None) -> Services:
    store = open_store(settings.database_url)
    store.migrate()
    store.seed(settings.data_dir)
    ontology = Ontology.load(settings.data_dir)
    semantic = None
    if embedder is None:
        try:
            embedder = OnnxEmbedder(settings.model_dir, name="gte-small")
        except ModelMissing as error:
            log.warning("Search by meaning is off. %s", error)
    if embedder is not None:
        semantic = SemanticIndex(store, ontology, embedder)
        semantic.refresh()
    folder = settings.data_dir / "real"
    real, where = RealData(store), Places(folder)
    changed = real.load(folder)
    desk = Desk(store, folder)
    search = SearchService(store, ontology, semantic)
    places = PlaceSearchService(real, where, search, ontology)
    watches = Watches(store, real, places)
    if changed:
        # The menus were read again since the service last ran.
        log.info("%d finds for saved alerts", watches.check())
    return Services(
        store=store,
        ontology=ontology,
        search=search,
        semantic=semantic,
        model_name=embedder.name if embedder else None,
        jobs=open_runner(settings.redis_url),
        reader=MenuReader(ontology),
        fetcher=PageFetcher(),
        vision=VisionReader(
            key.get_secret_value(),
            on_call=lambda failed, cost: desk.count_call(
                "Claude (menu photos)", failed=failed, cost_usd=cost
            ),
        )
        if (key := settings.vision_key)
        else None,
        settings=settings,
        desk=desk,
        watches=watches,
        pricing=PricingService(settings.pricing_url) if settings.pricing_url else None,
        real=real,
        where=where,
        places=places,
    )


def get_services(request: Request) -> Services:
    return request.app.state.services


ServicesDep = Annotated[Services, Depends(get_services)]
