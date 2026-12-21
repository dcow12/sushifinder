"""Turns records into the restaurant list, and says how complete it is."""

from __future__ import annotations

import hashlib
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import date
from typing import Any, Literal

from pydantic import Field

from ..schemas import Model
from .classify import Level, classify, kind_of
from .match import group, name_score, street_key, words
from .records import SOURCES, Record, SourceName
from .regions import STATE_NAMES, County, Regions
from .sources.dc_licenses import License

#: Below this, a listing that only one pooled source knows is not shown as open.
SURE = 0.5
#: Lists change names and split entries, so a place gets this long to come back.
GONE_AFTER_DAYS = 60


class SourceRef(Model):
    source: SourceName
    record: str
    license: str
    #: When the source itself last touched the record.
    updated: str | None = None
    #: When this project last read it there.
    checked: str


class Place(Model):
    id: str
    name: str
    lat: float
    lng: float
    state: str
    #: Census code of the county or independent city.
    county: str
    county_name: str
    #: The city in the postal address, which can differ from the city around it.
    city: str | None = None
    postcode: str | None = None
    street: str | None = None
    phone: str | None = None
    website: str | None = None
    menu_url: str | None = None
    #: As OpenStreetMap writes them.
    hours: str | None = None
    kind: str | None = None
    #: "sushi" when a source says so. "japanese" when none does.
    level: Level
    evidence: list[str]
    #: "unsure" when sources disagree, or the only one doubts itself.
    status: Literal["open", "unsure", "closed"]
    status_note: str | None = None
    dine_in: bool | None = None
    takeout: bool | None = None
    delivery: bool | None = None
    sources: list[SourceRef]
    #: Which source each fact came from.
    facts: dict[str, SourceName]
    first_seen: str
    last_checked: str


class ReviewItem(Model):
    """Something a person should decide."""

    id: str
    kind: Literal["duplicate", "doubt", "status"]
    reason: str
    names: list[str]
    #: Places it concerns, when they are listed.
    places: list[str] = Field(default_factory=list)
    records: list[str] = Field(default_factory=list)
    city: str | None = None


@dataclass
class Result:
    places: list[Place]
    review: list[ReviewItem]
    coverage: dict[str, Any]
    #: What was left out, by reason.
    dropped: Counter[str] = field(default_factory=Counter)


def build(
    records: Iterable[Record],
    licenses: list[License],
    regions: Regions,
    today: date,
    previous: Iterable[Place] = (),
) -> Result:
    dropped: Counter[str] = Counter()
    review: list[ReviewItem] = []
    kept: list[Record] = []
    counties: dict[str, County] = {}
    for record in records:
        county = regions.county_at(record.lat, record.lng)
        if county is None:
            dropped["Outside Virginia, Maryland and D.C."] += 1
            continue
        verdict = classify(record)
        if verdict.doubt:
            review.append(_doubt(record, verdict.doubt))
        if verdict.level is None:
            dropped[verdict.evidence] += 1
            continue
        counties[record.key] = county
        kept.append(record)

    groups, misses = group(kept)
    known = {key: place for place in previous for key in _keys(place)}
    places = [_merge(g, counties, licenses, today, known) for g in groups]
    places = _unique_ids(places)
    owner = {key: place.id for place in places for key in _keys(place)}
    by_id = {place.id: place for place in places}
    for miss in misses:
        ids = sorted({owner[miss.a.key], owner[miss.b.key]})
        if not _worth_asking(by_id[ids[0]], by_id[ids[-1]], miss.reason):
            continue
        review.append(
            ReviewItem(
                id=_hash("duplicate", *ids),
                kind="duplicate",
                reason=miss.reason,
                names=[miss.a.name, miss.b.name],
                places=ids,
                records=[miss.a.key, miss.b.key],
                city=miss.a.city or miss.b.city,
            )
        )
    for place in places:
        if place.status == "unsure":
            review.append(
                ReviewItem(
                    id=_hash("status", place.id),
                    kind="status",
                    reason=place.status_note or "",
                    names=[place.name],
                    places=[place.id],
                    records=_keys(place),
                    city=place.city,
                )
            )
    places += _missing(previous, places, today)
    places.sort(key=lambda p: (p.state, p.county, p.name.lower(), p.id))
    review = sorted({item.id: item for item in review}.values(), key=lambda i: (i.kind, i.id))
    return Result(places, review, coverage(places, regions, today, dropped), dropped)


def _keys(place: Place) -> list[str]:
    return [f"{s.source}:{s.record}" for s in place.sources]


def _hash(*parts: str) -> str:
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:10]


def _doubt(record: Record, reason: str) -> ReviewItem:
    return ReviewItem(
        id=_hash("doubt", record.key),
        kind="doubt",
        reason=reason,
        names=[record.name],
        records=[record.key],
        city=record.city,
    )


def _merge(
    records: list[Record],
    counties: dict[str, County],
    licenses: list[License],
    today: date,
    known: dict[str, Place],
) -> Place:
    # OpenStreetMap is checked by people on the ground. The rest follows by confidence.
    order = sorted(records, key=lambda r: (r.source != "osm", -(r.confidence or 0), r.key))
    facts: dict[str, SourceName] = {}

    def first(name: str, value: Callable[[Record], Any] | None = None) -> Any:
        for record in order:
            found = value(record) if value else getattr(record, name)
            if found is not None and found != "":
                facts[name] = record.source
                return found
        return None

    lead = order[0]
    county = counties[lead.key]
    facts["name"] = facts["location"] = lead.source
    verdicts = [classify(r) for r in order]
    level: Level = "sushi" if any(v.level == "sushi" for v in verdicts) else "japanese"
    evidence = list(dict.fromkeys(v.evidence for v in verdicts if v.level == level))
    categories = {c for r in order for c in r.categories}
    street = first("street")
    status, note = _status(order)
    day = today.isoformat()
    refs = [
        SourceRef(source=r.source, record=r.id, license=r.license, updated=r.updated, checked=day)
        for r in order
    ]

    named, active = _licenses_at(lead.name, street, licenses) if county.state == "DC" else ([], [])
    if found := next(iter(named or active), None):
        refs.append(
            SourceRef(
                source="dc-bbl",
                record=found.id,
                license=SOURCES["dc-bbl"].license,
                updated=found.ends,
                checked=today.isoformat(),
            )
        )
        if named and found.active:
            evidence.append("Has an active D.C. food license")
        elif active:
            # It may belong to the store around a counter, or to the company behind the name.
            evidence.append("A D.C. food license is active at this address")
        elif status == "open":
            status, note = "unsure", "Its D.C. food license is no longer active"

    before = next((known[r.key] for r in order if r.key in known), None)
    return Place(
        id=before.id if before else "",
        name=lead.name,
        lat=lead.lat,
        lng=lead.lng,
        state=county.state,
        county=county.geoid,
        county_name=county.name,
        city=first("city"),
        postcode=first("postcode"),
        street=street,
        phone=first("phone"),
        website=first("website"),
        menu_url=first("menu_url"),
        hours=first("hours"),
        kind=kind_of([r.name for r in order], categories),
        level=level,
        evidence=evidence,
        status=status,
        status_note=note,
        dine_in=first("dine_in"),
        takeout=first("takeout"),
        delivery=first("delivery"),
        sources=refs,
        facts=facts,
        first_seen=before.first_seen if before else today.isoformat(),
        last_checked=today.isoformat(),
    )


def _status(records: list[Record]) -> tuple[Literal["open", "unsure", "closed"], str | None]:
    said = {r.source: r.status for r in records if r.status != "unknown"}
    if "closed" in said.values():
        if "open" in said.values():
            return "unsure", "One source says it closed, another still lists it"
        return "closed", "Its source says it closed for good"
    if any(r.source == "osm" for r in records):
        return "open", None
    if max((r.confidence or 0) for r in records) < SURE:
        return "unsure", "Only one listing mentions it, and that listing is doubtful"
    return "open", None


def _licenses_at(
    name: str, street: str | None, licenses: list[License]
) -> tuple[list[License], list[License]]:
    """Licenses at this address under this name, and active ones under any. Best first."""
    key = street_key(street)
    here = [entry for entry in licenses if key and entry.street == key]
    here.sort(key=lambda e: (e.active, e.ends or "", e.id), reverse=True)
    named = [e for e in here if e.trade_name and name_score(e.trade_name, name) >= 0.8]
    return named, [e for e in here if e.active]


def _worth_asking(a: Place, b: Place, reason: str) -> bool:
    """Neighbors in a mall share an address. One of two is only suspect when it is weakly known."""
    if "address" not in reason:
        return True
    if "Counter in a store" in (a.kind, b.kind):
        return False
    known = [{s.source for s in p.sources} >= {"osm", "overture"} for p in (a, b)]
    return known.count(True) == 1 and "open" in (a.status, b.status)


def _unique_ids(places: list[Place]) -> list[Place]:
    taken = {p.id for p in places if p.id}
    for place in places:
        if place.id:
            continue
        slug = "-".join([*words(place.name)[:5], *words(place.city or place.county_name)[:3]])
        # Not every name has Latin letters.
        place.id = slug or "place"
        if place.id in taken:
            place.id = f"{slug}-{_hash(*sorted(_keys(place)))[:5]}"
        taken.add(place.id)
    return places


def _missing(previous: Iterable[Place], places: list[Place], today: date) -> list[Place]:
    """Places no source lists any more. They are doubted first and closed later."""
    present = {p.id for p in places}
    gone = []
    for place in previous:
        if place.id in present:
            continue
        days = (today - date.fromisoformat(place.last_checked)).days
        closed = place.status == "closed" or days > GONE_AFTER_DAYS
        gone.append(
            place.model_copy(
                update={
                    "status": "closed" if closed else "unsure",
                    "status_note": "No source lists it any more",
                }
            )
        )
    return gone


def coverage(
    places: list[Place], regions: Regions, today: date, dropped: Counter[str]
) -> dict[str, Any]:
    """Counts with their meaning. "listed" is open places, whatever the level."""
    listed = [p for p in places if p.status == "open"]
    by_county: dict[str, Counter[str]] = defaultdict(Counter)
    by_city: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    for p in listed:
        by_county[p.county][p.level] += 1
        by_city[p.state, p.city or "No city given"][p.level] += 1
    sources = [{s.source for s in p.sources} for p in listed]
    both = sum({"osm", "overture"} <= s for s in sources)
    osm, overture = (sum(name in s for s in sources) for name in ("osm", "overture"))
    return {
        "asOf": today.isoformat(),
        "definitions": {
            "sushi": "Open places whose name, OpenStreetMap or Overture says sushi",
            "japanese": "Open Japanese restaurants where no source mentions sushi",
            "county": "Counties and independent cities, by Census boundary",
            "city": "City in the postal address, not always the city around it",
        },
        "totals": {
            "sushi": sum(p.level == "sushi" for p in listed),
            "japanese": sum(p.level == "japanese" for p in listed),
            "unsure": sum(p.status == "unsure" for p in places),
            "closed": sum(p.status == "closed" for p in places),
        },
        "states": [
            {
                "state": state,
                "name": name,
                "sushi": sum(p.state == state and p.level == "sushi" for p in listed),
                "japanese": sum(p.state == state and p.level == "japanese" for p in listed),
                "counties": sum(c.state == state for c in regions.counties),
                "countiesWithNone": sum(
                    c.state == state and not by_county[c.geoid]["sushi"] for c in regions.counties
                ),
            }
            for state, name in STATE_NAMES.items()
        ],
        "counties": [
            {
                "geoid": c.geoid,
                "name": c.name,
                "state": c.state,
                "sushi": by_county[c.geoid]["sushi"],
                "japanese": by_county[c.geoid]["japanese"],
            }
            for c in regions.counties
        ],
        "cities": [
            {"state": s, "city": c, "sushi": n["sushi"], "japanese": n["japanese"]}
            for (s, c), n in sorted(by_city.items(), key=lambda i: (-i[1]["sushi"], i[0]))
        ],
        "overlap": {
            "openstreetmap": osm,
            "overture": overture,
            "both": both,
            # Lincoln-Petersen. The sources copy from each other, so the true number is higher.
            "estimatedTotal": round(osm * overture / both) if both else None,
            "note": "Estimated from how often both sources know a place. They are not "
            "independent, so the real number is likely higher.",
        },
        "leftOut": dict(sorted(dropped.items())),
        "knownGaps": [
            "Buffets and Asian restaurants with a sushi bar that no source mentions",
            "Asian fusion restaurants, unless their name or a source says sushi",
            "Counters inside supermarkets that neither source lists",
        ],
    }
