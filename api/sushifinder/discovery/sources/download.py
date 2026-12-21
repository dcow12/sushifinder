"""Polite downloads: one at a time, cached, and slower after an error."""

from __future__ import annotations

import logging
import time
import urllib.error
import urllib.request
from pathlib import Path

from ...tls import trusted_context

log = logging.getLogger(__name__)

#: Says what is asking, without naming a person.
USER_AGENT = "SushiFinder/0.1 (open data import)"
RETRY = {429, 500, 502, 503, 504}


def get(url: str, attempts: int = 4, pause: float = 5.0) -> bytes:
    for attempt in range(1, attempts + 1):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=60, context=trusted_context()) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code not in RETRY or attempt == attempts:
                raise
            asked = error.headers.get("Retry-After", "")
            wait = float(asked) if asked.isdigit() else pause * 2 ** (attempt - 1)
        except (urllib.error.URLError, TimeoutError):
            if attempt == attempts:
                raise
            wait = pause * 2 ** (attempt - 1)
        log.warning("%s failed, trying again in %.0f s", url.split("?")[0], wait)
        time.sleep(min(wait, 300))
    raise AssertionError("unreachable")


def save(url: str, path: Path, max_age_days: float) -> Path:
    """Download unless a recent enough copy is there."""
    if path.exists() and time.time() - path.stat().st_mtime < max_age_days * 86_400:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    answer = urllib.request.urlopen(request, timeout=60, context=trusted_context())
    with answer as response, part.open("wb") as out:
        while chunk := response.read(1 << 20):
            out.write(chunk)
    part.replace(path)
    return path
