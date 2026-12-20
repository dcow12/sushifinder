"""Background work behind one small interface.

By default jobs run on threads in this process. With SUSHI_REDIS_URL set they go
to Celery, and a worker picks them up:

    celery -A sushifinder.worker worker

Either way the status is kept in the database, so the caller only needs the id.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import TYPE_CHECKING, Any, Protocol

from .store import Store

if TYPE_CHECKING:
    from .services import Services

log = logging.getLogger(__name__)

Job = Callable[["Services", dict[str, Any]], Any]
_JOBS: dict[str, Job] = {}


class JobFailed(Exception):
    """A failure whose message is meant for the person who started the job."""


def job(name: str) -> Callable[[Job], Job]:
    def register(function: Job) -> Job:
        _JOBS[name] = function
        return function

    return register


def run(services: Services, job_id: str, name: str, payload: dict[str, Any]) -> None:
    store = services.store
    store.set_job(job_id, "running")
    try:
        result = _JOBS[name](services, payload)
    except JobFailed as error:
        store.set_job(job_id, "failed", error=str(error))
    except Exception:
        log.exception("job %s (%s) failed", job_id, name)
        store.set_job(job_id, "failed", error="Something went wrong while working on this.")
    else:
        store.set_job(job_id, "done", result=result)


class JobRunner(Protocol):
    name: str

    def submit(self, services: Services, name: str, payload: dict[str, Any]) -> str:
        """Queue a job and return its id."""
        ...

    def close(self) -> None: ...


class LocalRunner:
    name = "local"

    def __init__(self, workers: int = 2) -> None:
        self._pool = ThreadPoolExecutor(workers, thread_name_prefix="job")

    def submit(self, services: Services, name: str, payload: dict[str, Any]) -> str:
        job_id = services.store.create_job(name)
        self._pool.submit(run, services, job_id, name, payload)
        return job_id

    def close(self) -> None:
        self._pool.shutdown(wait=True)


class CeleryRunner:
    name = "celery"

    def __init__(self, redis_url: str) -> None:
        from .worker import make_celery

        self._celery = make_celery(redis_url)

    def submit(self, services: Services, name: str, payload: dict[str, Any]) -> str:
        job_id = services.store.create_job(name)
        self._celery.send_task("sushifinder.run", args=[job_id, name, payload])
        return job_id

    def close(self) -> None:
        self._celery.close()


def open_runner(redis_url: str | None) -> JobRunner:
    return CeleryRunner(redis_url) if redis_url else LocalRunner()


def wait_for(store: Store, job_id: str, timeout: float = 10.0) -> Any:
    """Block until a job ends. For tests and scripts."""
    import time

    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        found = store.job(job_id)
        if found and found.status == "done":
            return found.result
        if found and found.status == "failed":
            raise JobFailed(found.error or "failed")
        time.sleep(0.02)
    raise TimeoutError(job_id)
