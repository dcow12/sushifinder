"""Words on menus that describe how a dish is made."""

from __future__ import annotations

import re

PREPARATIONS: list[tuple[str, re.Pattern[str]]] = [
    (name, re.compile(rf"\b(?:{words})\b"))
    for name, words in [
        ("torched", r"aburi|torched|seared|flame(?:d| seared)?|binchotan|charred|burnt|tataki"),
        ("smoked", r"smoked"),
        ("cured", r"cured|kobu ?jime|kombu ?jime|shime|pickled"),
        ("marinated", r"marinated|zuke"),
        ("grilled", r"grilled|broiled|barbecued|bbq|kabayaki|yaki|roasted"),
        ("simmered", r"simmered|braised|nitsume"),
        ("poached", r"poached|boiled|steamed"),
        ("fried", r"fried|tempura|crispy"),
        ("chopped", r"chopped|minced|tartare"),
    ]
]

INGREDIENTS: list[tuple[str, re.Pattern[str]]] = [
    (name, re.compile(rf"\b(?:{words})\b"))
    for name, words in {
        "avocado": "avocado|avo",
        "black truffle": "(?:black )?truffle",
        "bonito flakes": "bonito flakes?|katsuobushi",
        "caviar": "caviar",
        "chili crisp": "chil[il]i? crisp",
        "cream cheese": "cream cheese",
        "cucumber": "cucumbers?|kyuri",
        "daikon": "daikon|oroshi",
        "garlic": "garlic",
        "ginger": "ginger",
        "jalapeño": "jalapenos?",
        "lemon": "lemon",
        "mayonnaise": "mayo(?:nnaise)?|kewpie",
        "mentaiko": "mentaiko",
        "miso": "miso",
        "ponzu": "ponzu",
        "quail egg": "quail eggs?",
        "scallion": "scallions?|negi|green onions?|chives?",
        "sea salt": "sea salt|maldon|flake salt",
        "sesame": "sesame|goma",
        "shiso": "shiso|perilla|ooba",
        "smoked soy": "smoked soy",
        "sweet soy": "sweet soy|tare|nitsume|unagi sauce|eel sauce",
        "tobiko": "tobiko|masago|flying fish roe",
        "wasabi": "wasabi",
        "yuzu": "yuzu(?! kosho)",
        "yuzu kosho": "yuzu ?kosho",
    }.items()
]

SEASONAL = re.compile(
    r"\b(?:seasonal|in season|winter|spring|summer|autumn|fall|this week|this month|"
    r"limited|daily special|chef s special|market special|shun)\b"
)

#: Dishes that contain fish but are not sushi.
NOT_SUSHI = re.compile(
    r"\b(?:teriyaki|katsu|ramen|udon|soba|soup|salad|don|donburi|bowl|bento|chirashi|poke|"
    r"collar|kama|skin|burger|tacos?|curry|gyoza|karaage|rice wine|"
    r"platter|combo|set|moriawase)\b"
)

#: Section headings after which lines are not sushi.
OTHER_SECTIONS = re.compile(
    r"\b(?:drinks?|beverages?|beers?|wines?|sake list|cocktails?|teas?|desserts?|sweets|"
    r"appeti[sz]ers?|"
    r"starters?|small plates|kitchen|hot dishes|noodles|soups?|salads?|sides?|lunch sets?|entrees?|"
    r"bento|kids)\b"
)

NOISE = re.compile(
    r"\d{3}[-. ]\d{4}|\b(?:gratuity|service charge|sales tax|tel|phone|open|closed|hours|"
    r"reservations?|"
    r"follow us|consuming raw|foodborne|allerg\w*|www|http\w*|instagram)\b|"
    r"\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\b(?:mon|tues?|wed|thurs?|fri|sat|sun)(?:day)?s?\b|"
    r"\b\d+ \w+(?: \w+)? (?:street|st|avenue|ave|road|rd|blvd|boulevard|lane|drive)\b|@"
)

#: Opening hours, such as "11:30-2:30".
CLOCK = re.compile(r"\b\d{1,2}:\d{2}\b")

#: Upgrades to another dish, such as "Add quail egg +2".
EXTRA = re.compile(r"^(?:add|extra|substitute|upgrade)\b")

#: Under an all-you-can-eat line, these prices are for people, not dishes.
PER_PERSON = re.compile(
    r"\b(?:adults?|kids?|child(?:ren)?|seniors?|students?|lunch|dinner|weekdays?|weekends?|person)\b"
)

FOREIGN_MONEY = re.compile(r"[€£¥￥]|\b(?:eur|euros?|gbp|jpy|yen)\b", re.I)

AYCE = re.compile(r"\b(?:ayce|all you can eat|tabehodai|unlimited|bottomless)\b")


def read_preparation(text: str) -> str | None:
    for name, pattern in PREPARATIONS:
        if pattern.search(text):
            return name
    return None


def read_ingredients(text: str) -> list[str]:
    return [name for name, pattern in INGREDIENTS if pattern.search(text)]
