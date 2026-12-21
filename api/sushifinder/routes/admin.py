"""Numbers and queues for whoever runs the site.

Closed unless SUSHI_ADMIN_SECRET is set. Without it every address here answers
404, as if it did not exist.
"""

from __future__ import annotations

import json
import secrets
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query

from ..real.desk import STYLES, LineDecision, QueueItem, Submission, Usage
from ..schemas import Model
from ..services import ServicesDep


def allowed(
    services: ServicesDep, x_admin_secret: Annotated[str | None, Header(max_length=200)] = None
) -> None:
    secret = services.settings.admin_secret
    if not secret or not secret.get_secret_value():
        raise HTTPException(404, "Not Found")
    given = (x_admin_secret or "").encode()
    if not secrets.compare_digest(given, secret.get_secret_value().encode()):
        raise HTTPException(401, "That is not the admin secret.")


router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(allowed)])


class FailedJob(Model):
    id: str
    name: str
    error: str
    finished_at: str | None = None


class Failure(Model):
    id: str
    name: str
    status: str
    note: str | None = None


class Run(Model):
    """One run of the menu reader."""

    on: str
    kind: str
    sites: int
    minutes: float
    results: dict[str, int]


class Waiting(Model):
    submissions: int
    duplicates: int
    #: Places whose name or status the sources do not agree on.
    doubts: int
    lines: int


class Dashboard(Model):
    #: Places that are not known to be closed, sushi or not.
    places: int
    #: Places by how reading their menu went.
    menus: dict[str, int]
    items: int
    priced: int
    packages: int
    #: Prices with a date. One line read on two days counts twice.
    readings: int
    #: Places without this fact.
    missing: dict[str, int]
    #: Menus that were read, by how long ago.
    ages: dict[str, int]
    waiting: Waiting
    failed_jobs: list[FailedJob]
    failures: list[Failure]
    runs: list[Run]
    usage: list[Usage]
    coverage: dict[str, Any]


class Verdict(Model):
    decision: Literal["approved", "rejected", "pending"]


class ItemVerdict(Model):
    decision: LineDecision | Literal["pending"]


@router.get("/dashboard")
def dashboard(services: ServicesDep) -> Dashboard:
    desk = services.desk
    open_items = [i for i in desk.queue() if not i.decision]
    path = services.settings.data_dir / "real" / "coverage.json"
    return Dashboard(
        **desk.health(),
        waiting=Waiting(
            submissions=len(desk.submissions("pending")),
            duplicates=sum(i.kind == "duplicate" for i in open_items),
            doubts=sum(i.kind in ("doubt", "status") for i in open_items),
            lines=sum(i.source == "menu" for i in open_items),
        ),
        failures=[Failure(**f) for f in desk.failures()],
        runs=[Run(**r) for r in desk.runs()[-10:]],
        usage=desk.usage(),
        coverage=json.loads(path.read_text(encoding="utf-8")),
    )


@router.get("/queue")
def queue(
    services: ServicesDep,
    kind: Annotated[Literal["duplicate", "status", "doubt", "line"], Query()],
    done: bool = False,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[QueueItem]:
    items = [i for i in services.desk.queue() if i.kind == kind and bool(i.decision) == done]
    return items[offset : offset + 50]


@router.post("/queue/{item}", status_code=204)
def settle(services: ServicesDep, item: str, body: ItemVerdict) -> None:
    found = next((i for i in services.desk.queue() if i.id == item), None)
    if not found:
        raise HTTPException(404, "This is no longer in the queue.")
    if body.decision in STYLES and not found.cut:
        raise HTTPException(422, "Only a menu line with a fish can be given a style.")
    services.desk.settle(item, None if body.decision == "pending" else body.decision)


@router.get("/submissions")
def submissions(
    services: ServicesDep, status: Literal["pending", "approved", "rejected"] = "pending"
) -> list[Submission]:
    return services.desk.submissions(status)


@router.post("/submissions/{submission}", status_code=204)
def decide(services: ServicesDep, submission: str, body: Verdict) -> None:
    if not services.desk.decide(submission, body.decision):
        raise HTTPException(404, "This submission no longer exists.")
