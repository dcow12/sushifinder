"""Celery worker: celery -A sushifinder.worker worker"""

from __future__ import annotations

from functools import lru_cache
from typing import Any

from celery import Celery

from . import jobs
from .config import get_settings
from .services import Services, build_services


def make_celery(redis_url: str) -> Celery:
    app = Celery("sushifinder", broker=redis_url)
    app.conf.update(
        task_ignore_result=True,  # Results are kept in the database.
        task_acks_late=True,
        worker_prefetch_multiplier=1,
        broker_connection_retry_on_startup=True,
    )
    return app


app = make_celery(get_settings().redis_url or "redis://127.0.0.1:6379/0")


@lru_cache
def _services() -> Services:
    return build_services(get_settings())


@app.task(name="sushifinder.run")
def run(job_id: str, name: str, payload: dict[str, Any]) -> None:
    jobs.run(_services(), job_id, name, payload)
