"""Menu pages: structured data when a page has it, visible text otherwise."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from typing import Any

from bs4 import BeautifulSoup, NavigableString, Tag

from .draft import SourceLine

SKIP = ["script", "style", "noscript", "template", "svg", "nav", "footer", "form", "iframe"]
BLOCKS = {
    "address", "article", "aside", "blockquote", "body", "br", "caption", "dd", "div", "dl", "dt",
    "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "ol",
    "p", "section", "table", "tbody", "thead", "tr", "ul",
}  # fmt: skip
MAX_LINES = 1500


def read_page(html: str) -> tuple[str | None, list[SourceLine]]:
    """The page title and its lines of text."""
    soup = BeautifulSoup(html, "html.parser")
    title = soup.title.get_text(" ", strip=True)[:80] if soup.title else None
    structured = list(_structured(soup))
    if structured:
        return title, structured[:MAX_LINES]
    for tag in soup(SKIP):
        tag.decompose()
    for tag in soup.select("[hidden], [aria-hidden=true]"):
        tag.decompose()
    lines: list[str] = []
    buffer: list[str] = []

    def flush() -> None:
        text = re.sub(r"\s+", " ", "".join(buffer)).strip()
        buffer.clear()
        if text:
            lines.append(text[:300])

    def walk(node: Tag) -> None:
        for child in node.children:
            if isinstance(child, Tag):
                block = child.name in BLOCKS
                if block:
                    flush()
                elif child.name in ("td", "th"):
                    buffer.append("   ")
                walk(child)
                if block:
                    flush()
                elif child.name == "span":
                    buffer.append(" ")
            elif type(child) is NavigableString:
                buffer.append(str(child))

    walk(soup.body or soup)
    flush()
    return title, [SourceLine(text) for text in lines[:MAX_LINES]]


def _structured(soup: BeautifulSoup) -> Iterator[SourceLine]:
    """schema.org menu items, written back as lines so one reader handles everything."""
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(tag.string or "")
        except (json.JSONDecodeError, RecursionError):
            continue
        yield from _menu_items(data, 0)


def _menu_items(node: Any, depth: int) -> Iterator[SourceLine]:
    if depth > 12:
        return
    if isinstance(node, list):
        for child in node[:500]:
            yield from _menu_items(child, depth + 1)
        return
    if not isinstance(node, dict):
        return
    kinds = node.get("@type")
    kinds = kinds if isinstance(kinds, list) else [kinds]
    if "MenuSection" in kinds and isinstance(node.get("name"), str):
        yield SourceLine(node["name"][:120])
    if "MenuItem" in kinds and isinstance(node.get("name"), str):
        offers = node.get("offers")
        offer = offers[0] if isinstance(offers, list) and offers else offers
        price = offer.get("price") if isinstance(offer, dict) else None
        yield SourceLine(f"{node['name'][:120]}   ${price}" if price else node["name"][:120])
        if isinstance(node.get("description"), str):
            text = node["description"].strip()[:200]
            yield SourceLine(text[:1].lower() + text[1:])
        return
    for key in ("@graph", "hasMenu", "hasMenuSection", "hasMenuItem", "itemListElement", "item"):
        if key in node:
            yield from _menu_items(node[key], depth + 1)
