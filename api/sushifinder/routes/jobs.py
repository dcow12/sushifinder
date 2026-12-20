from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from ..schemas import Model
from ..services import ServicesDep
from ..store.base import JobStatus

router = APIRouter(tags=["jobs"])


class JobOut(Model):
    id: str
    status: JobStatus
    result: Any = None
    error: str | None = None


@router.get("/jobs/{job_id}")
def get_job(services: ServicesDep, job_id: str) -> JobOut:
    found = services.store.job(job_id)
    if not found:
        raise HTTPException(404, "This job does not exist.")
    return JobOut(id=found.id, status=found.status, result=found.result, error=found.error)
