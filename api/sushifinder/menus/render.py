"""Loads a page in a browser when it is empty without one.

This is the same page a visitor sees, asked for under this project's own name.
The plain request goes first, so robots.txt, the pauses and the address checks
have all been passed before a browser starts. One browser runs at a time.
"""

from __future__ import annotations

import contextlib
import os
import shutil
import signal
import subprocess
import tempfile
import threading
from collections.abc import Callable
from pathlib import Path

from ..reader.fetch import Page

PLACES = (
    "google-chrome",
    "chromium",
    "chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
)
#: Milliseconds of page time for scripts to fill the menu in.
SETTLE_MS = 9_000
PATIENCE = 40.0
MAX_BYTES = 6_000_000


def find_browser() -> str | None:
    asked = os.environ.get("CHROME_PATH")
    return next(
        filter(None, (shutil.which(name) for name in ((asked,) if asked else PLACES))), None
    )


class Renderer:
    """Wraps a plain fetch. Pages with enough text of their own never reach the browser."""

    def __init__(
        self,
        browser: str,
        user_agent: str,
        fetch: Callable[[str], Page],
        empty: Callable[[Page], bool],
    ) -> None:
        self._browser, self._agent = browser, user_agent
        self._fetch, self._empty = fetch, empty
        self._one = threading.Lock()

    def __call__(self, url: str) -> Page:
        page = self._fetch(url)
        if not page.content_type.startswith("text/html") or not self._empty(page):
            return page
        html = self._dump(page.url)
        return Page(page.url, "text/html; charset=utf-8", html) if html else page

    def _dump(self, url: str) -> bytes | None:
        with self._one, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
            process = subprocess.Popen(
                [
                    self._browser,
                    "--headless=new",
                    "--dump-dom",
                    f"--virtual-time-budget={SETTLE_MS}",
                    f"--user-agent={self._agent}",
                    f"--user-data-dir={Path(profile)}",
                    "--blink-settings=imagesEnabled=false",
                    "--disable-gpu",
                    "--disable-extensions",
                    "--disable-background-networking",
                    "--no-first-run",
                    "--mute-audio",
                    "--",
                    url,
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            try:
                html, _ = process.communicate(timeout=PATIENCE)
            except subprocess.TimeoutExpired:
                html = b""
            finally:
                # Only this browser and its helpers: they share a session of their own.
                with contextlib.suppress(ProcessLookupError, PermissionError):
                    os.killpg(process.pid, signal.SIGKILL)
                process.wait()
        return html[:MAX_BYTES] or None
