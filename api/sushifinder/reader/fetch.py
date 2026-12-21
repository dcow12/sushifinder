"""Fetches one menu page that a visitor asked for, and nothing else.

The address comes from a stranger, so this treats it as hostile:
only http and https on their usual ports, only public addresses, checked after
name resolution and for every redirect, and the connection goes to the exact
address that was checked. robots.txt is obeyed. Size and time are limited.
"""

from __future__ import annotations

import http.client
import ipaddress
import re
import socket
import ssl
import time
import zlib
from collections.abc import Callable
from dataclasses import dataclass
from string import punctuation
from urllib.parse import quote, urljoin, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser

from ..tls import trusted_context

AGENT = "SushiFinder"
USER_AGENT = f"{AGENT}/0.1 (reads one menu page when a visitor asks)"
MAX_BYTES = 2_000_000
MAX_PDF_BYTES = 8_000_000
MAX_ROBOTS_BYTES = 500_000
PAGES = ("text/html", "application/xhtml", "text/plain")
TOTAL_SECONDS = 15.0
STEP_SECONDS = 6.0
MAX_REDIRECTS = 4
PORTS = {"http": 80, "https": 443}

NAT64 = ipaddress.ip_network("64:ff9b::/96")
SIX_TO_FOUR = ipaddress.ip_network("2002::/16")
TEREDO = ipaddress.ip_network("2001::/32")


class FetchRefused(Exception):
    """Why a page was not read, in words for the visitor."""


@dataclass(frozen=True)
class Page:
    url: str
    content_type: str
    body: bytes
    #: Actual fetch day when loaded from the menu crawler cache.
    fetched_on: str | None = None

    @property
    def text(self) -> str:
        declared = re.search(r"charset=[\"']?([\w-]+)", self.content_type, re.I)
        in_page = re.search(rb"<meta[^>]+charset=[\"']?([\w-]+)", self.body[:2048], re.I)
        name = declared[1] if declared else in_page[1].decode("ascii") if in_page else "utf-8"
        try:
            return self.body.decode(name, errors="replace")
        except LookupError:
            return self.body.decode("utf-8", errors="replace")


def is_public(address: str) -> bool:
    """Whether an IP address belongs to the open internet."""
    ip = ipaddress.ip_address(address.split("%")[0])
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped:
            return is_public(str(ip.ipv4_mapped))
        if ip in NAT64:
            return is_public(str(ipaddress.IPv4Address(int(ip) & 0xFFFFFFFF)))
        if ip in SIX_TO_FOUR or ip in TEREDO:
            return False
    return ip.is_global and not (ip.is_multicast or ip.is_reserved or ip.is_unspecified)


Resolver = Callable[[str, int], list[str]]


def resolve(host: str, port: int) -> list[str]:
    found = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return list(dict.fromkeys(str(entry[4][0]) for entry in found))


class PageFetcher:
    def __init__(
        self,
        resolver: Resolver = resolve,
        allowed: Callable[[str], bool] = is_public,
        ports: dict[str, int] | None = None,
        user_agent: str = USER_AGENT,
        pdf: bool = False,
        crawl_delay: Callable[[str, float], None] | None = None,
    ) -> None:
        # Tests replace these to reach a server on this machine. Nothing else should.
        self._resolve = resolver
        self._allowed = allowed
        self._ports = ports or PORTS
        self._user_agent = user_agent
        self._kinds = PAGES + (("application/pdf",) if pdf else ())
        self._limit = MAX_PDF_BYTES if pdf else MAX_BYTES
        self._robots_seen: dict[str, RobotFileParser] = {}
        self._crawl_delay = crawl_delay

    def fetch(self, url: str) -> Page:
        deadline = time.monotonic() + TOTAL_SECONDS
        # A visitor's single request reads the rules fresh. A crawl reads them once per site.
        robots = self._robots_seen if self._crawl_delay else {}
        for _ in range(MAX_REDIRECTS + 1):
            url = self._check(url)
            parts = urlsplit(url)
            site = f"{parts.scheme}://{parts.netloc}"
            if site not in robots:
                robots[site] = self._robots(site, deadline)
            if not robots[site].can_fetch(AGENT, url):
                raise FetchRefused("This site asks automated readers to stay out (robots.txt).")
            if self._crawl_delay:
                self._crawl_delay(parts.netloc, float(robots[site].crawl_delay(AGENT) or 0))
                deadline = time.monotonic() + TOTAL_SECONDS
            status, headers, body = self._get(url, deadline, self._limit)
            if status in (301, 302, 303, 307, 308) and headers.get("location"):
                url = urljoin(url, headers["location"])
                continue
            if status != 200:
                raise FetchRefused(f"The page answered with status {status}.")
            kind = headers.get("content-type", "").lower()
            if not kind.startswith(self._kinds):
                raise FetchRefused(
                    "This link is not a web page. For a PDF or image, take a screenshot "
                    "and use it as a photo."
                )
            return Page(url, kind, body)
        raise FetchRefused("This link redirects too many times.")

    def _check(self, url: str) -> str:
        """Refuse what should not be fetched. Returns the address as it goes over the wire."""
        if len(url) > 2000 or re.search(r"[\x00-\x20\x7f\\]", url):
            raise FetchRefused("This does not look like a web address.")
        try:
            parts = urlsplit(url)
            port = parts.port
        except ValueError as error:
            raise FetchRefused("This does not look like a web address.") from error
        if parts.scheme not in self._ports or not parts.hostname:
            raise FetchRefused("Use an address that starts with https:// or http://.")
        if parts.username is not None or parts.password is not None:
            raise FetchRefused("Addresses with a user name in them are not read.")
        if port is not None and port != self._ports[parts.scheme]:
            raise FetchRefused("Only the usual web ports are read.")
        try:
            host = parts.hostname.encode("idna").decode("ascii")
        except UnicodeError as error:
            raise FetchRefused("This does not look like a web address.") from error
        site = parts.netloc if parts.netloc.isascii() else host + (f":{port}" if port else "")
        path, query = (quote(part, safe=punctuation) for part in (parts.path, parts.query))
        return urlunsplit((parts.scheme, site, path, query, ""))

    def _robots(self, site: str, deadline: float) -> RobotFileParser:
        """Rules follow RFC 9309: a missing file allows, an unreachable one forbids."""
        rules = RobotFileParser()
        url = f"{site}/robots.txt"
        try:
            for _ in range(MAX_REDIRECTS + 1):
                url = self._check(url)
                status, headers, body = self._get(url, deadline, MAX_ROBOTS_BYTES, truncate=True)
                if status in (301, 302, 303, 307, 308) and headers.get("location"):
                    url = urljoin(url, headers["location"])
                    continue
                break
            else:
                status, body = 404, b""
        except FetchRefused:
            raise
        except OSError as error:
            raise FetchRefused("The site could not be reached.") from error
        if 200 <= status < 300:
            rules.parse(body.decode("utf-8", errors="replace").splitlines())
        elif 400 <= status < 500:
            rules.parse([])
        else:
            raise FetchRefused(
                "The site's robots.txt could not be read, so the page was left alone."
            )
        return rules

    def _get(
        self, url: str, deadline: float, limit: int, truncate: bool = False
    ) -> tuple[int, dict[str, str], bytes]:
        parts = urlsplit(url)
        host = parts.hostname or ""
        port = self._ports[parts.scheme]
        connection = http.client.HTTPConnection(host, port)
        try:
            connection.sock = self._connect(host, port, parts.scheme == "https", deadline)
            path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
            connection.request(
                "GET",
                path,
                headers={
                    "Host": parts.netloc,
                    "User-Agent": self._user_agent,
                    "Accept": ",".join(self._kinds) + ";q=0.9",
                    "Accept-Encoding": "identity",
                    "Connection": "close",
                },
            )
            response = connection.getresponse()
            headers = {name.lower(): value for name, value in response.getheaders()}
            body = self._read(connection, response, headers, deadline, limit, truncate)
            return response.status, headers, body
        except FetchRefused:
            raise
        except (OSError, http.client.HTTPException, ValueError) as error:
            message = (
                "The site took too long to answer."
                if isinstance(error, TimeoutError)
                else "The site could not be reached."
            )
            raise FetchRefused(message) from error
        finally:
            connection.close()

    def _connect(self, host: str, port: int, secure: bool, deadline: float) -> socket.socket:
        try:
            addresses = self._resolve(host, port)
        except (OSError, UnicodeError) as error:
            raise FetchRefused("This address does not exist.") from error
        # One internal address among the answers is reason enough to refuse.
        if not addresses or not all(self._allowed(a) for a in addresses):
            raise FetchRefused("This address is not on the public internet.")
        last: OSError | None = None
        for address in addresses[:3]:
            try:
                raw = socket.create_connection((address, port), _step(deadline))
            except OSError as error:
                last = error
                continue
            if not secure:
                return raw
            try:
                return trusted_context().wrap_socket(raw, server_hostname=host)
            except OSError as error:
                raw.close()
                if isinstance(error, ssl.SSLCertVerificationError):
                    raise FetchRefused("The site's certificate is not valid.") from error
                raise
        raise last or OSError("no address")

    @staticmethod
    def _read(connection, response, headers, deadline, limit, truncate) -> bytes:
        encoding = headers.get("content-encoding", "identity").lower()
        if encoding not in ("identity", "gzip", ""):
            raise FetchRefused("The page came back in a form this cannot read.")
        unpack = zlib.decompressobj(31) if encoding == "gzip" else None
        body = bytearray()
        while True:
            if connection.sock:
                connection.sock.settimeout(_step(deadline))
            else:
                _step(deadline)
            chunk = response.read1(65536)
            if not chunk:
                return bytes(body)
            body += unpack.decompress(chunk, limit + 1 - len(body)) if unpack else chunk
            if len(body) > limit:
                if truncate:
                    return bytes(body[:limit])
                raise FetchRefused("This page is larger than 2 MB, which is too big for a menu.")


def _step(deadline: float) -> float:
    left = deadline - time.monotonic()
    if left <= 0:
        raise FetchRefused("The site took too long to answer.")
    return min(left, STEP_SECONDS)
