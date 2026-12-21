from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import Field, field_validator

from ..alerts import announce, find_matches, load_drops
from ..schemas import Model, PieceResult, Restaurant
from ..services import ServicesDep
from ..store.base import StoredAlert
from .visitor import VisitorDep

router = APIRouter(tags=["alerts"])

MAX_ALERTS = 30


class AlertIn(Model):
    query: str = Field(min_length=1, max_length=200)
    #: The same filter parameters as the search page: mi, pc, style and so on.
    params: dict[str, str] = Field(default_factory=dict)
    seasonal_only: bool = False

    @field_validator("query")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Say what to watch for.")
        return value.strip()

    @field_validator("params")
    @classmethod
    def _known(cls, value: dict[str, str]) -> dict[str, str]:
        return {k: v[:20] for k, v in value.items() if k in {"mi", "pc", "style"}}


class Alert(Model):
    id: str
    query: str
    params: dict[str, str]
    seasonal_only: bool
    created_at: str
    #: Menu lines that already answer it today.
    matching_now: int


class InboxEntry(Model):
    """One menu line, with every alert it answers."""

    #: The id of the menu line.
    id: str
    alerts: list[str]
    created_at: str
    read: bool
    result: PieceResult


class Inbox(Model):
    unread: int
    entries: list[InboxEntry]


class Drop(Model):
    #: The line that was added, or null when every sample delivery is already in.
    added: str | None
    item_id: str | None
    restaurant: Restaurant | None
    menu_text: str | None
    job_id: str | None
    remaining: int


def _alert(services: ServicesDep, stored: StoredAlert, item_ids: list[str]) -> Alert:
    return Alert(
        id=stored.id,
        query=stored.query,
        params=stored.params,
        seasonal_only=stored.seasonal_only,
        created_at=stored.created_at,
        matching_now=len(find_matches(services, stored, item_ids)),
    )


@router.get("/alerts")
def list_alerts(services: ServicesDep, visitor: VisitorDep) -> list[Alert]:
    item_ids = [i.id for i in services.store.items()]
    return [_alert(services, a, item_ids) for a in services.store.alerts(visitor)]


@router.post("/alerts", status_code=201)
def create_alert(services: ServicesDep, visitor: VisitorDep, body: AlertIn) -> Alert:
    existing = services.store.alerts(visitor)
    if len(existing) >= MAX_ALERTS:
        raise HTTPException(409, f"You can keep up to {MAX_ALERTS} alerts. Remove one first.")
    if any(
        a.query.lower() == body.query.lower()
        and a.params == body.params
        and a.seasonal_only == body.seasonal_only
        for a in existing
    ):
        raise HTTPException(409, "You already have this alert.")
    reading = services.search.search(body.query, body.params, visitor=visitor)
    if reading.filters.mode == "ayce":
        raise HTTPException(422, "Alerts watch single dishes, not AYCE packages.")
    if not reading.answerable:
        raise HTTPException(
            422, "No cut on the craving map fits that, so this alert would never match."
        )
    stored = services.store.add_alert(visitor, body.query, body.params, body.seasonal_only)
    return _alert(services, stored, [i.id for i in services.store.items()])


@router.delete("/alerts/{alert_id}", status_code=204)
def delete_alert(services: ServicesDep, visitor: VisitorDep, alert_id: str) -> None:
    if not services.store.delete_alert(visitor, alert_id):
        raise HTTPException(404, "This alert no longer exists.")


@router.post("/alerts/{alert_id}/restore")
def restore_alert(services: ServicesDep, visitor: VisitorDep, alert_id: str) -> Alert:
    """Undo a removal, with everything the alert had found."""
    if not services.store.restore_alert(visitor, alert_id):
        raise HTTPException(404, "This alert can no longer be brought back.")
    return next(a for a in list_alerts(services, visitor) if a.id == alert_id)


@router.get("/inbox")
def inbox(services: ServicesDep, visitor: VisitorDep) -> Inbox:
    queries = {a.id: a.query for a in services.store.alerts(visitor)}
    matches = services.store.inbox(visitor)
    lines = services.search.search(
        "", only_items={m.item_id for m in matches}, visitor=visitor
    ).results
    by_id = {r.id: r for r in lines if isinstance(r, PieceResult)}
    entries: dict[str, InboxEntry] = {}
    for m in matches:
        if m.item_id not in by_id or m.alert_id not in queries:
            continue
        entry = entries.setdefault(
            m.item_id,
            InboxEntry(
                id=m.item_id,
                alerts=[],
                created_at=m.created_at,
                read=True,
                result=by_id[m.item_id],
            ),
        )
        entry.alerts.append(queries[m.alert_id])
        entry.read = entry.read and m.read_at is not None
    return Inbox(unread=sum(not e.read for e in entries.values()), entries=list(entries.values()))


class ReadIn(Model):
    #: Menu lines to mark as read. Leave out for all of them.
    ids: list[str] | None = None


@router.post("/inbox/read")
def mark_read(services: ServicesDep, visitor: VisitorDep, body: ReadIn) -> Inbox:
    services.store.mark_read(visitor, body.ids)
    return inbox(services, visitor)


@router.post("/demo/drops")
def add_next_drop(services: ServicesDep) -> Drop:
    """Add the next invented delivery to the sample menus, as if a restaurant had updated."""
    known = {i.id for i in services.store.items()}
    waiting = [d for d in load_drops(services.settings.data_dir) if d.id not in known]
    if not waiting:
        return Drop(
            added=None, item_id=None, restaurant=None, menu_text=None, job_id=None, remaining=0
        )
    item = waiting[0]
    _, job_id = announce(services, [item])
    origin = services.store.origin()
    places = {r.id: r for r in services.store.restaurants_near(origin.lat, origin.lng, None)}
    return Drop(
        added=item.name,
        item_id=item.id,
        restaurant=places[item.restaurant_id],
        menu_text=item.menu_text,
        job_id=job_id,
        remaining=len(waiting) - 1,
    )


@router.delete("/demo/drops", status_code=204)
def remove_drops(services: ServicesDep) -> None:
    """Take the invented deliveries off the menus again."""
    services.store.remove_items([d.id for d in load_drops(services.settings.data_dir)])
