"""A random id kept by the browser. It keeps visitors apart but proves nothing."""

from __future__ import annotations

import re
from typing import Annotated

from fastapi import Depends, Header, HTTPException

VALID = re.compile(r"[A-Za-z0-9-]{16,64}")
VisitorHeader = Header(description="Random id kept by the browser")


def visitor_id(x_visitor: Annotated[str, VisitorHeader]) -> str:
    if not VALID.fullmatch(x_visitor):
        raise HTTPException(400, "The visitor id is not valid.")
    return x_visitor


def maybe_visitor_id(x_visitor: Annotated[str | None, VisitorHeader] = None) -> str | None:
    return x_visitor if x_visitor and VALID.fullmatch(x_visitor) else None


VisitorDep = Annotated[str, Depends(visitor_id)]
#: For pages that also work without one, showing only the samples.
MaybeVisitorDep = Annotated[str | None, Depends(maybe_visitor_id)]
