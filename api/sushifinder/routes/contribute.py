"""What visitors can tell us. It waits for a person before anyone else sees it."""

from __future__ import annotations

import re
from typing import Annotated

from fastapi import APIRouter, HTTPException
from pydantic import Field, StringConstraints, model_validator

from ..real.desk import Kind, TooMany
from ..schemas import Model
from ..services import ServicesDep
from .visitor import VisitorDep

router = APIRouter(prefix="/contributions", tags=["contributions"])

Text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]

#: What each kind may say, and what it has to.
FIELDS: dict[str, tuple[set[str], set[str]]] = {
    "outdated": ({"note"}, set()),
    "closed": ({"note"}, set()),
    "price": ({"item", "price", "pieces", "seen", "note"}, {"item", "price"}),
    "correction": ({"field", "value", "note"}, {"field", "value"}),
    "missing": ({"name", "city", "website", "note"}, {"name", "city"}),
}
MONEY = re.compile(r"\d{1,3}(?:\.\d{1,2})?")


class ContributionIn(Model):
    kind: Kind
    place: Annotated[str | None, Field(max_length=120)] = None
    details: Annotated[dict[str, Text], Field(default_factory=dict)]

    @model_validator(mode="after")
    def complete(self) -> ContributionIn:
        allowed, needed = FIELDS[self.kind]
        self.details = {k: v for k, v in self.details.items() if v}
        if extra := set(self.details) - allowed:
            raise ValueError(f"Not used here: {', '.join(sorted(extra))}")
        if missing := needed - set(self.details):
            raise ValueError(f"Still needed: {', '.join(sorted(missing))}")
        if (self.kind == "missing") != (self.place is None):
            raise ValueError("Name the restaurant this is about.")
        if self.kind == "price" and not MONEY.fullmatch(self.details["price"]):
            raise ValueError("Write the price as a number, like 7.50.")
        return self


class Received(Model):
    id: str


@router.post("", status_code=201)
def contribute(services: ServicesDep, visitor: VisitorDep, body: ContributionIn) -> Received:
    if body.place and not services.real.place(body.place):
        raise HTTPException(404, "This restaurant is not on the list.")
    try:
        return Received(id=services.desk.submit(visitor, body.kind, body.place, body.details))
    except TooMany:
        raise HTTPException(429, "That is a lot for one day. Try again tomorrow.") from None


@router.delete("/{submission}", status_code=204)
def withdraw(services: ServicesDep, visitor: VisitorDep, submission: str) -> None:
    """Take back something that nobody has reviewed yet."""
    if not services.desk.withdraw(visitor, submission):
        raise HTTPException(404, "This was already reviewed or taken back.")
