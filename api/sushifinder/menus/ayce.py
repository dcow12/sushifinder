"""Reads what an all-you-can-eat meal costs from a restaurant's own pages.

Dish lists and offers are written differently. An offer is a phrase, a meal, who
pays it and a price, often on lines of their own, so this reads a few lines at a
time and keeps the adult price for each meal.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

OFFER = re.compile(r"\bAYCE\b|\ball[\s-]+you[\s-]+can[\s-]+eat\b", re.I)
#: "AYCE #95" numbers a dish. It is not an offer.
NUMBERED = re.compile(r"\bAYCE\s*#", re.I)
TOKEN = re.compile(
    r"(?P<price>\$\s*(?P<amount>\d{2,3}(?:\.\d{2})?)(?![\d.]))"
    r"|(?P<meal>\b(?:lunch|dinner|brunch)\b)"
    r"|(?P<child>\b(?:kids?|child(?:ren)?|ages?\s*\d|seniors?|under \d|members?)\b)"
    r"|(?P<adult>\b(?:adults?|per person)\b)"
    r"|(?P<extra>\+\s*\$|\b(?:takeout|take-out|extra|order over|deposit|gift card|off)\b)",
    re.I,
)
SUSHI = re.compile(r"\b(?:sushi|sashimi|nigiri|rolls?)\b", re.I)
#: Grills and hot pots sell unlimited meat, sometimes with sushi on one tier only.
GRILL = re.compile(r"\b(?:bbq|barbecue|wagyu|shabu|hot ?pot|gyu-kaku|crab feast)\b", re.I)
ELSEWHERE = re.compile(r"\b(?:only )?(?:available )?at our ([A-Z][a-z]+(?: [A-Z][a-z]+)?) location")
MINUTES = re.compile(r"\b(\d{2,3})\s*(?:min(?:ute)?s?)\b", re.I)
HOURS = re.compile(r"\b(?:limited to|limit of)\s*(\d(?:\.5)?|two|one)\s*hours?\b", re.I)
#: What visitors wrote is not what the restaurant charges.
VISITOR = re.compile(r"\b(?:I|we were|my|our waiter|waitress|waiter)\b")
WINDOW = 7
RANGE = (12.0, 100.0)


@dataclass(frozen=True)
class Offer:
    meal: str | None
    price: float
    minutes: int | None
    text: str


@dataclass(frozen=True)
class Offers:
    found: list[Offer]
    #: Text that looks like an offer and could not be settled.
    unsure: list[tuple[str, str]]


def sold_at(lines: list[str]) -> set[str]:
    """Towns the site names as the ones that sell it: "only at our Norfolk location"."""
    return {match.group(1).lower() for line in lines for match in ELSEWHERE.finditer(line)}


def read_offers(
    lines: list[str], name: str, city: str | None, towns: set[str] | None = None
) -> Offers:
    """The adult price of each meal, and offers a person should look at."""
    towns = sold_at(lines) if towns is None else towns
    unsure: list[tuple[str, str]] = []
    sold_elsewhere = bool(towns) and (city or "").lower() not in towns
    found: dict[str | None, Offer] = {}
    for index, line in enumerate(lines):
        if not OFFER.search(line) or NUMBERED.search(line) or VISITOR.search(line):
            continue
        window = lines[index : index + WINDOW]
        text = " / ".join(window)
        if "$" not in text or not SUSHI.search(f"{name} {text}"):
            continue
        prices = _prices(window)
        if not prices:
            continue
        shown = text[:300]
        if sold_elsewhere:
            unsure.append((shown, "The site says this is sold at another branch"))
        elif GRILL.search(f"{name} {text}"):
            unsure.append((shown, "It may be a grill or hot pot, not sushi"))
        else:
            minutes = _minutes(text)
            for meal, price in prices:
                found.setdefault(meal, Offer(meal, price, minutes, shown))
    # "Lunch $18.99, dinner $24.99" on one page and a bare "$18.99" on another.
    if len(found) > 1 and None in found:
        del found[None]
    return Offers(list(found.values()), unsure)


def _prices(window: list[str]) -> list[tuple[str | None, float]]:
    """Meals and adult prices in reading order, one price for each meal."""
    prices: dict[str | None, float] = {}
    meal: str | None = None
    who = "adult"
    for number, line in enumerate(window):
        if number and (NUMBERED.search(line) or VISITOR.search(line)):
            break
        if number and OFFER.search(line) and prices:
            break  # The next offer has a window of its own.
        skip = False
        for token in TOKEN.finditer(line):
            kind = token.lastgroup if token.lastgroup != "amount" else "price"
            if kind == "meal":
                named = token.group().lower()
                # "Same price for lunch and dinner" is one offer, not two.
                between = line[: token.start()].lower()
                shared = re.search(r"\b(?:lunch|dinner)\s*(?:and|&|or)\s*$", between)
                meal, who = None if shared else named, "adult"
            elif kind in ("child", "adult"):
                who = kind
            elif kind == "extra":
                skip = True
            else:
                after = line[token.end() : token.end() + 14]
                child = who == "child" or re.match(r"\s*(?:/|per)?\s*(?:kid|child)", after, re.I)
                price = float(token.group("amount"))
                if not (child or skip) and RANGE[0] <= price <= RANGE[1]:
                    prices.setdefault(meal, price)
                skip = False
                # A price belongs to the word before it, unless its own line has none.
                who = "adult" if who == "adult" else "child"
    return list(prices.items())


def _minutes(text: str) -> int | None:
    if match := HOURS.search(text):
        hours = {"one": 1.0, "two": 2.0}.get(match.group(1).lower())
        return round((hours or float(match.group(1))) * 60)
    match = MINUTES.search(text)
    return int(match.group(1)) if match and 45 <= int(match.group(1)) <= 180 else None
