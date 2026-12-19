"""The page fetcher against a local server that misbehaves on purpose."""

from __future__ import annotations

import gzip
import threading
import time
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import ClassVar

import pytest

from sushifinder.reader import fetch
from sushifinder.reader.fetch import FetchRefused, PageFetcher, is_public

HTML = {"Content-Type": "text/html; charset=utf-8"}


class Handler(BaseHTTPRequestHandler):
    seen: ClassVar[list[tuple[str, str]]] = []

    def do_GET(self) -> None:
        host = self.headers["Host"]
        self.seen.append((host, self.path))
        if self.path == "/robots.txt":
            if host == "broken.test":
                return self.reply(503, b"")
            if host == "norobots.test":
                return self.reply(404, b"")
            return self.reply(200, b"User-agent: *\nDisallow: /private\n", {})
        if self.path == "/men%C3%BC?tag=%E5%AF%BF%E5%8F%B8&x=1%202":
            return self.reply(200, b"Uni $8", HTML)
        if self.path == "/menu":
            return self.reply(200, "Ötoro $9".encode(), HTML)
        if self.path == "/big":
            return self.reply(200, b"x" * (fetch.MAX_BYTES + 10), HTML)
        if self.path == "/bomb":
            packed = gzip.compress(b"0" * 50_000_000)
            return self.reply(200, packed, HTML | {"Content-Encoding": "gzip"})
        if self.path == "/packed":
            return self.reply(200, gzip.compress(b"Uni $8"), HTML | {"Content-Encoding": "gzip"})
        if self.path == "/slow":
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            for _ in range(100):
                try:
                    self.wfile.write(b".")
                    self.wfile.flush()
                except OSError:
                    return None
                time.sleep(0.05)
            return None
        if self.path == "/pdf":
            return self.reply(200, b"%PDF", {"Content-Type": "application/pdf"})
        targets = {
            "/moved": "/menu",
            "/loop": "/loop",
            "/inside": "http://internal.test/menu",
            "/metadata": "http://169.254.169.254/latest/meta-data/",
            "/file": "file:///etc/passwd",
            "/to-private": "/private/menu",
        }
        if self.path in targets:
            return self.reply(302, b"", {"Location": targets[self.path]})
        return self.reply(404, b"", HTML)

    def reply(self, status: int, body: bytes, headers: dict[str, str] | None = None) -> None:
        self.send_response(status)
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_: object) -> None:
        pass


@pytest.fixture
def fetcher() -> Iterator[PageFetcher]:
    Handler.seen.clear()
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=lambda: server.serve_forever(poll_interval=0.02), daemon=True).start()

    def resolver(host: str, _port: int) -> list[str]:
        if host == "mixed.test":
            return ["127.0.0.1", "10.0.0.8"]
        return (
            ["10.0.0.5"]
            if host == "internal.test"
            else [host if host[0].isdigit() else "127.0.0.1"]
        )

    # 127.0.0.1 plays the public internet here. Everything else is judged for real.
    yield PageFetcher(
        resolver,
        allowed=lambda ip: ip == "127.0.0.1" or is_public(ip),
        ports={"http": server.server_port},
    )
    server.shutdown()
    server.server_close()


def refused(fetcher: PageFetcher, url: str) -> str:
    with pytest.raises(FetchRefused) as caught:
        fetcher.fetch(url)
    return str(caught.value)


def test_reads_a_page(fetcher: PageFetcher) -> None:
    page = fetcher.fetch("http://menu.test/menu")
    assert page.text == "Ötoro $9"
    assert Handler.seen == [("menu.test", "/robots.txt"), ("menu.test", "/menu")]


def test_follows_redirects_and_unpacks(fetcher: PageFetcher) -> None:
    assert fetcher.fetch("http://menu.test/moved").url == "http://menu.test/menu"
    assert fetcher.fetch("http://norobots.test/packed").text == "Uni $8"


def test_addresses_outside_ascii(fetcher: PageFetcher) -> None:
    page = fetcher.fetch("http://müsli.test/menü?tag=寿司&x=1%202#prices")
    assert page.text == "Uni $8"
    assert {host for host, _ in Handler.seen} == {"xn--msli-0ra.test"}


def test_a_failed_handshake_is_not_a_bad_certificate(fetcher: PageFetcher) -> None:
    plain = fetcher._ports["http"]
    secure = PageFetcher(fetcher._resolve, fetcher._allowed, {"https": plain})
    assert refused(secure, "https://menu.test/menu") == "The site could not be reached."


def test_robots_rules(fetcher: PageFetcher) -> None:
    assert "robots.txt" in refused(fetcher, "http://menu.test/private/menu")
    assert "robots.txt" in refused(fetcher, "http://menu.test/to-private")
    assert "robots.txt" in refused(fetcher, "http://broken.test/menu")
    assert ("menu.test", "/private/menu") not in Handler.seen
    assert ("broken.test", "/menu") not in Handler.seen


@pytest.mark.parametrize("path", ["inside", "metadata"])
def test_redirects_to_internal_addresses(fetcher: PageFetcher, path: str) -> None:
    assert "public internet" in refused(fetcher, f"http://menu.test/{path}")
    assert all(host == "menu.test" for host, _ in Handler.seen)


def test_one_internal_answer_is_enough_to_refuse(fetcher: PageFetcher) -> None:
    assert "public internet" in refused(fetcher, "http://mixed.test/menu")
    assert Handler.seen == []


def test_limits(fetcher: PageFetcher, monkeypatch: pytest.MonkeyPatch) -> None:
    assert "2 MB" in refused(fetcher, "http://menu.test/big")
    assert "2 MB" in refused(fetcher, "http://menu.test/bomb")
    assert "too many times" in refused(fetcher, "http://menu.test/loop")
    assert "not a web page" in refused(fetcher, "http://menu.test/pdf")
    assert "starts with https" in refused(fetcher, "http://menu.test/file")
    assert "status 404" in refused(fetcher, "http://menu.test/nothing")
    monkeypatch.setattr(fetch, "TOTAL_SECONDS", 0.6)
    started = time.monotonic()
    assert "too long" in refused(fetcher, "http://menu.test/slow")
    assert time.monotonic() - started < 2


def test_connects_to_the_address_it_checked() -> None:
    """A name that changes its answer between check and use gains nothing."""
    answers = iter([["127.0.0.1"], ["127.0.0.1"], ["10.0.0.9"]])
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=lambda: server.serve_forever(poll_interval=0.02), daemon=True).start()
    fetcher = PageFetcher(
        lambda *_: next(answers), lambda ip: ip == "127.0.0.1", {"http": server.server_port}
    )
    try:
        assert fetcher.fetch("http://rebind.test/menu").text == "Ötoro $9"
        assert next(answers) == ["10.0.0.9"]  # Two connections, two lookups, no third.
    finally:
        server.shutdown()
        server.server_close()


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/",
        "http://localhost/",
        "http://2130706433/",
        "http://0x7f000001/",
        "http://127.1/",
        "http://[::1]/",
        "http://[::ffff:10.0.0.1]/",
        "http://192.168.1.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://0.0.0.0/",
    ],
)
def test_internal_addresses_with_the_real_settings(url: str) -> None:
    assert "public internet" in refused(PageFetcher(), url)


@pytest.mark.parametrize(
    "url",
    [
        "ftp://menu.test/",
        "file:///etc/passwd",
        "gopher://menu.test/",
        "http://user:secret@menu.test/",
        "http://menu.test:8080/",
        "http://menu.test/\r\nX-Injected: 1",
        "http://[broken/",
        "https://",
        "javascript:alert(1)",
    ],
)
def test_addresses_that_are_not_tried(url: str) -> None:
    def never(*_: object) -> list[str]:
        raise AssertionError("looked up a name it should have refused")

    refused(PageFetcher(never), url)


@pytest.mark.parametrize(
    ("address", "public"),
    [
        ("93.184.216.34", True),
        ("2606:4700::1111", True),
        ("10.1.2.3", False),
        ("172.16.0.1", False),
        ("100.64.0.1", False),
        ("198.18.0.1", False),
        ("224.0.0.1", False),
        ("255.255.255.255", False),
        ("::", False),
        ("fe80::1%en0", False),
        ("fd12::1", False),
        ("::ffff:127.0.0.1", False),
        ("64:ff9b::7f00:1", False),
        ("64:ff9b::5db8:d822", True),
        ("2002:7f00:1::", False),
    ],
)
def test_public_addresses(address: str, public: bool) -> None:
    assert is_public(address) is public
