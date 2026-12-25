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
HOURS = re.compile(
    r"\b(?:limited to|limit of)\s*(\d(?:\.5)?|two|one)\s*hours?\b"
    r"(?:\s*(?:and\s*)?(\d{1,2})\s*min)?",
    re.I,
)
WEEKDAYS = r"(?<![a-z])(?:weekdays?\b|mon(?:day)?\s*(?:-|–|to|through)\s*fri(?:day)?\b)"
#: "Lunch $18.99 Mon–Fri" and "Lunch prices are weekdays only".
WEEKDAY_LUNCH = re.compile(rf"(?<![a-z])lunch(?:(?!dinner|brunch).){{0,60}}?{WEEKDAYS}", re.I)
WEEKEND_LUNCH = re.compile(
    r"\b(?:sat(?:urday)?|weekends?)\b[^.]{0,20}\blunch\b|"
    r"\blunch\b(?:(?!dinner|mon).){0,30}\b(?:sat(?:urday)?|weekends?)\b",
    re.I,
)
#: "Sashimi available at 50¢ per piece", "(Sashimi +$10)".
SASHIMI_EXTRA = re.compile(
    r"\bsashimi\b[^$¢.]{0,40}(?:\d{1,2}\s?¢|\+\s?\$\d|(?:extra|for)\s?\$\d(?!\d))|"
    r"\d{1,2}\s?¢\s?(?:extra )?(?:per|a) piece of sashimi",
    re.I,
)
CHILD = re.compile(r"\b(?:kids?|child(?:ren)?|ages?)\b", re.I)
#: What visitors wrote is not what the restaurant charges.
VISITOR = re.compile(r"\b(?:I|we were|my|our waiter|waitress|waiter)\b")
MEAL_LINE = re.compile(r"\W*(lunch|dinner|brunch)\b(?! menu)", re.I)
WINDOW = 7
#: The other meals of an offer follow its first price, after what children pay.
FURTHER = 16
TAKE_OUT = re.compile(
    r"\btake[\s-]?out\b|\bto[\s-]go\b|\bonline order|\border (?:now|online)\b", re.I
)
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
        above = MEAL_LINE.fullmatch(lines[index - 1].strip()) if index else None
        if above and [meal for meal, _ in prices] == [None]:
            # "Dinner" stands over "All you can eat, 84 dishes" and "Adult $25.99".
            prices = [(above.group(1).lower(), prices[0][1])]
            text = f"{lines[index - 1]} / {text}"
        shown = text[:300]
        if sold_elsewhere:
            unsure.append((shown, "The site says this is sold at another branch"))
        elif GRILL.search(f"{name} {text}"):
            unsure.append((shown, "It may be a grill or hot pot, not sushi"))
        else:
            minutes = _minutes(text)
            for meal, price in prices:
                found.setdefault(meal, Offer(meal, price, minutes, _quote(text, price)))
            for meal, price, words in _other_meals(lines[index : index + FURTHER], prices):
                found.setdefault(meal, Offer(meal, price, minutes, words))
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


def weekday_lunch(lines: list[str]) -> str | None:
    """The words that keep the lunch price to weekdays. None when the page does not say."""
    if any(WEEKEND_LUNCH.search(line) for line in lines):
        return None
    for line, following in zip(lines, [*lines[1:], ""], strict=True):
        if WEEKDAY_LUNCH.search(line):
            return line[:160]
        heading = line.lower().startswith("lunch") and len(line) < 20
        if heading and re.match(WEEKDAYS, following, re.I):
            return f"{line} / {following}"[:160]
    return None


def sashimi_extra(lines: list[str]) -> str | None:
    """The words that ask for more than the set price for sashimi."""
    found = (x for x in lines if SASHIMI_EXTRA.search(x) and not CHILD.search(x))
    return next((line.strip("* ")[:160] for line in found), None)


def _other_meals(
    lines: list[str], prices: list[tuple[str | None, float]]
) -> list[tuple[str, float, str]]:
    """ "Lunch", "Adult $17.99", two lines for children, and only then "Dinner", "Adult $23.99".

    Stricter than the first price, because a dinner menu may start here: the meal has a line of
    its own or stands before its price, and an adult pays it.
    """
    known = {meal for meal, _ in prices}
    if not known - {None}:
        return []
    found = []
    for number, line in enumerate(lines[1:], 1):
        if TAKE_OUT.search(line) or NUMBERED.search(line) or VISITOR.search(line):
            break
        start = MEAL_LINE.match(line)
        if not start or (meal := start.group(1).lower()) in known:
            continue
        for reach in range(1, 4):
            window = lines[number : number + reach]
            price = next((p for m, p in _prices(window) if m == meal), None)
            if price is None:
                continue
            text = " / ".join(window)
            if reach == 1 or re.search(r"\badults?\b|\bper person\b", text, re.I):
                known.add(meal)
                found.append((meal, price, text[:300]))
            break
    return found


def _quote(text: str, price: float) -> str:
    """The words of an offer, cut in the middle when they are long, so the price stays in."""
    at = text.find(f"${price:.2f}")
    at = at if at >= 0 else text.find(f"${price:g}")
    if at < 280:
        return text[:300]
    return f"{text[:140].rstrip()} … {text[at - 110 : at + 40].strip()}"


def _minutes(text: str) -> int | None:
    if match := HOURS.search(text):
        hours = {"one": 1.0, "two": 2.0}.get(match.group(1).lower())
        return round((hours or float(match.group(1))) * 60) + int(match.group(2) or 0)
    match = MINUTES.search(text)
    return int(match.group(1)) if match and 45 <= int(match.group(1)) <= 180 else None
