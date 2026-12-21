"""The HTTP application: uvicorn sushifinder.main:app"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from .config import Settings, get_settings
from .embeddings import Embedder
from .limits import LimitBody
from .routes import admin, alerts, catalog, contribute, imports, jobs, places, rare, watches
from .services import build_services


def create_app(settings: Settings | None = None, embedder: Embedder | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.services = build_services(settings or get_settings(), embedder)
        yield
        app.state.services.close()

    app = FastAPI(title="SushiFinder API", version="0.1.0", lifespan=lifespan)
    # The largest upload, plus room for the form around it.
    app.add_middleware(LimitBody, max_bytes=imports.MAX_UPLOAD + 100_000)
    for module in (catalog, alerts, imports, jobs, rare, places, watches, contribute, admin):
        app.include_router(module.router, prefix="/api")
    return app


app = create_app()
