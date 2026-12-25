"""All-you-can-eat packages, read from the words a menu uses for them."""

from __future__ import annotations

import json
import time

import pytest

from sushifinder.config import REPO_DIR
from sushifinder.ontology import Ontology
from sushifinder.reader import DraftTier, MenuReader, SourceLine

DATA_DIR = REPO_DIR / "data"
SAMPLES = json.loads((DATA_DIR / "sample-menus.json").read_text(encoding="utf-8"))
TEXTS = {t["id"]: t["menuText"] for t in SAMPLES["ayceTiers"]}
CLASSIC = {"salmon": None, "hamachi": None, "unagi": None, "ebi": None, "tamago": None}
BLUEFIN = {"akami", "chutoro", "otoro", "negitoro", "toro-any", "bluefin-any"}


@pytest.fixture(scope="module")
def reader() -> MenuReader:
    return MenuReader(Ontology.load(DATA_DIR))


def tiers(reader: MenuReader, text: str) -> list[DraftTier]:
    return reader.read([SourceLine(line) for line in text.strip().splitlines()]).tiers


def covers(tier: DraftTier) -> dict[str, int | None]:
    return {i.cut: i.limit for i in tier.includes}


def test_the_packages_of_restaurant_c(reader: MenuReader) -> None:
    classic, premium = tiers(reader, f"{TEXTS['c-classic']}\n{TEXTS['c-premium']}")
    assert (classic.name, classic.price, classic.minutes) == ("Classic AYCE", 38, 90)
    assert covers(classic) == CLASSIC
    assert set(classic.excludes) == BLUEFIN | {"uni", "ikura", "hotate"}
    assert classic.rules.leftover_fee == 1.5
    assert (premium.name, premium.price, premium.minutes) == ("Premium AYCE", 65, 90)
    assert covers(premium) == CLASSIC | {"akami": None, "ikura": None, "hotate": None, "uni": 2}
    assert set(premium.excludes) >= {"chutoro", "otoro"}
    assert not set(premium.excludes) & set(covers(premium))


def test_the_packages_of_restaurant_h(reader: MenuReader) -> None:
    house, reserve = tiers(reader, f"{TEXTS['h-house']}\n{TEXTS['h-reserve']}")
    listed = dict.fromkeys(("salmon", "hamachi", "unagi", "hotate", "tamago"))
    assert (house.name, house.price, house.minutes) == ("House AYCE", 45, 90)
    assert covers(house) == listed
    assert house.rules.whole_table
    assert (reserve.name, reserve.price, reserve.minutes) == ("Reserve AYCE", 88, 120)
    assert covers(reserve) == listed | {
        "akami": None,
        "ikura": None,
        "chutoro": 4,
        "otoro": 2,
        "uni": 2,
    }
    # "Wagyu" alone rules out every kind.
    assert reserve.excludes == ["a5-wagyu", "wagyu"]


def test_a_limit_and_a_weekend(reader: MenuReader) -> None:
    (nigiri,) = tiers(reader, TEXTS["e-all"])
    assert (nigiri.name, nigiri.price, nigiri.minutes) == ("Nigiri AYCE", 49, 100)
    assert (covers(nigiri), nigiri.excludes) == ({"akami": 6}, ["uni"])
    (weekend,) = tiers(reader, TEXTS["k-weekend"])
    assert (weekend.price, weekend.minutes, weekend.rules.days) == (68, 90, "weekend")
    assert covers(weekend)["chutoro"] == 3
    assert set(covers(weekend)) == {
        "akami",
        "chutoro",
        "salmon",
        "hamachi",
        "hotate",
        "ikura",
        "unagi",
    }
    assert weekend.excludes == ["otoro"]


def test_tiers_under_one_heading_share_the_house_rules(reader: MenuReader) -> None:
    silver, gold = tiers(
        reader,
        """
        ALL YOU CAN EAT
        2 hour limit. Unfinished pieces $2 each
        Silver 34.95
        Salmon, yellowtail, shrimp,
        eel and egg
        Gold 52.95
        Everything in Silver plus scallop, salmon roe and 1 piece of uni
        No toro
        """,
    )
    assert (silver.name, silver.price, silver.minutes) == ("Silver AYCE", 34.95, 120)
    assert covers(silver) == dict.fromkeys(("salmon", "hamachi", "ebi", "unagi", "tamago"))
    assert (gold.name, gold.price, gold.minutes) == ("Gold AYCE", 52.95, 120)
    assert covers(gold) == covers(silver) | {"hotate": None, "ikura": None, "uni": 1}
    assert set(gold.excludes) == {"otoro", "chutoro", "toro-any"}
    assert silver.rules.leftover_fee == gold.rules.leftover_fee == 2


def test_a_rule_of_one_package_is_not_a_rule_of_the_other(reader: MenuReader) -> None:
    lines = ["LUNCH AYCE $20, 60 min. Salmon, tuna", "DINNER AYCE $30. Salmon, tuna, uni"]
    assert [t.minutes for t in tiers(reader, "\n".join(lines))] == [60, None]
    closing = [*lines, "Whole table must order"]
    assert all(t.rules.whole_table for t in tiers(reader, "\n".join(closing)))


def test_lunch_dinner_and_children(reader: MenuReader) -> None:
    lunch, dinner = tiers(
        reader, "AYCE Lunch $24.95 / Dinner $32.95\nKids under 10 $14.95\nSalmon, tuna, squid"
    )
    assert [(t.name, t.price) for t in (lunch, dinner)] == [
        ("Lunch AYCE", 24.95),
        ("Dinner AYCE", 32.95),
    ]
    assert covers(lunch) == covers(dinner) == {"salmon": None, "akami": None, "ika": None}
    (one,) = tiers(reader, "All You Can Eat\nAdults $32.95, Kids (under 10) $16.95")
    assert one.price == 32.95


def test_everything_except(reader: MenuReader) -> None:
    (tier,) = tiers(
        reader,
        "NIGIRI\nSalmon 1 pc 4\nOtoro 1 pc 14\nUni 1 pc 12\nTako 1 pc 5\n"
        "AYCE $60 per person, everything on the menu except otoro and uni",
    )
    assert covers(tier) == {"salmon": None, "tako": None}
    assert tier.excludes == ["otoro", "uni"]


def test_what_costs_extra_is_not_included(reader: MenuReader) -> None:
    (tier,) = tiers(
        reader,
        "AYCE $40. Salmon, scallop, uni (+$4), otoro (extra charge). A5 wagyu not included.",
    )
    assert tier.price == 40
    assert covers(tier) == {"salmon": None, "hotate": None}
    assert set(tier.excludes) == {"uni", "otoro", "a5-wagyu"}


def test_a_whole_menu_of_names_without_prices(reader: MenuReader) -> None:
    draft = reader.read(
        [
            SourceLine(line)
            for line in (
                "Sushi Place",
                "ALL YOU CAN EAT $36.95",
                "NIGIRI",
                "Salmon",
                "Yellowtail",
                "Octopus",
                "HAND ROLLS",
                "Scallop",
                "A LA CARTE",
                "Otoro 2 pc 24",
            )
        ]
    )
    (tier,) = draft.tiers
    assert covers(tier) == dict.fromkeys(("salmon", "hamachi", "tako", "hotate"))
    assert tier.styles == ["nigiri", "handroll"]
    assert [(i.cut, i.price) for i in draft.items] == [("otoro", 24)]


def test_a_package_that_says_nothing_about_fish(reader: MenuReader) -> None:
    (tier,) = tiers(reader, "AYCE 45 per person, 90 min")
    assert (tier.name, tier.price, tier.minutes) == ("AYCE", 45, 90)
    assert tier.includes == [] and not tier.keep
    assert "The menu does not say which fish are included" in tier.issues


def test_dishes_after_a_package_are_still_dishes(reader: MenuReader) -> None:
    draft = reader.read(
        [SourceLine(t) for t in ("AYCE $45: salmon, tuna", "Otoro 2 pc 19", "Uni 1 pc 9")]
    )
    assert [(i.cut, i.price) for i in draft.items] == [("otoro", 19), ("uni", 9)]
    assert covers(draft.tiers[0]) == {"salmon": None, "akami": None}


def test_unlimited_sushi_with_a_list_means_the_list(reader: MenuReader) -> None:
    menu = "Tamago 4\nSalmon 6\nUni 12\nUNLIMITED SUSHI 30"
    (listed,) = tiers(reader, menu + "\nSalmon, shrimp")
    assert [i.cut for i in listed.includes] == ["salmon", "ebi"]
    (capped,) = tiers(reader, menu + "\nUni (2 pc)")
    assert {i.cut: i.limit for i in capped.includes} == {"tamago": None, "salmon": None, "uni": 2}


def test_a_photo_can_lose_the_spaces_of_the_heading(reader: MenuReader) -> None:
    (tier,) = tiers(reader, "ALL YOU CANEAT\nClassic $34 per person\nSalmon, shrimp")
    assert (tier.name, tier.price) == ("Classic AYCE", 34)


def test_a_bracket_cut_in_two_by_the_line_end(reader: MenuReader) -> None:
    lines = ["Classic AYCE $34", "Salmon, uni (2", "pc), otoro (max", "4)", "90 minute limit"]
    (tier,) = tiers(reader, "\n".join(lines))
    assert {i.cut: i.limit for i in tier.includes} == {"salmon": None, "uni": 2, "otoro": 4}
    assert tier.minutes == 90


def test_a_number_cut_off_from_its_unit_is_not_a_price(reader: MenuReader) -> None:
    lines = ["Classic AYCE $34", "Salmon, shrimp", "Premium AYCE $58"]
    found = tiers(
        reader, "\n".join([*lines, "Everything in Classic plus uni (max 4). 100", "minutes."])
    )
    assert [(t.name, t.price, t.minutes) for t in found][1] == ("Premium AYCE", 58, 100)
    assert len(found) == 2
    (lunch,) = tiers(reader, "Lunch AYCE $26\nSalmon, shrimp. 60\nminutes.")
    assert ([i.cut for i in lunch.includes], lunch.minutes) == (["salmon", "ebi"], 60)


def test_packages_above_the_words_all_you_can_eat(reader: MenuReader) -> None:
    menu = """Tier 1 - $32.95
Salmon, albacore
Tier 2 - $42.95
Tier 1 + scallop, ikura
Tier 3 - $59.95
Tier 2 + uni (1 order)
All you can eat. 100 min. Everyone at the table must order the same tier."""
    one, two, three = tiers(reader, menu)
    assert [(t.name, t.price, t.minutes) for t in (one, two, three)] == [
        ("Tier 1 AYCE", 32.95, 100),
        ("Tier 2 AYCE", 42.95, 100),
        ("Tier 3 AYCE", 59.95, 100),
    ]
    assert {i.cut: i.limit for i in three.includes} == {
        "salmon": None,
        "albacore": None,
        "hotate": None,
        "ikura": None,
        "uni": 1,
    }
    assert one.rules.whole_table and two.rules.whole_table


def test_a_lunch_special_is_not_a_package(reader: MenuReader) -> None:
    menu = "Lunch special 12.95\nSalmon teriyaki, rice\nDinner bento 18\nSalmon, shrimp"
    assert tiers(reader, menu + "\nAsk about all you can eat") == []


def test_prices_in_one_line_and_a_list_for_each_name(reader: MenuReader) -> None:
    menu = """SILVER 38  GOLD 52
All-you-can-eat nigiri, 90 min
Silver: salmon, albacore
Gold: adds scallop, otoro (2 pc)"""
    silver, gold = tiers(reader, menu)
    assert [(t.name, t.price, t.minutes) for t in (silver, gold)] == [
        ("Silver AYCE", 38, 90),
        ("Gold AYCE", 52, 90),
    ]
    assert [i.cut for i in silver.includes] == ["salmon", "albacore"]
    assert [(i.cut, i.limit) for i in gold.includes][2:] == [("hotate", None), ("otoro", 2)]


def test_days_as_packages(reader: MenuReader) -> None:
    menu = """ALL YOU CAN EAT
Lunch Mon-Fri 11:30am-3:00pm  $18.95
Fri-Sun & Holidays  $31.95
Salmon, shrimp
Limit one order per person: uni, scallop"""
    lunch, weekend = tiers(reader, menu)
    assert (lunch.name, lunch.price, lunch.rules.days) == ("Lunch AYCE", 18.95, "weekday")
    assert (weekend.name, weekend.price) == ("Fri-Sun & Holidays AYCE", 31.95)
    assert weekend.rules.days == "weekend"
    assert {i.cut: i.limit for i in lunch.includes} == {
        "salmon": None,
        "ebi": None,
        "uni": 1,
        "hotate": 1,
    }


def test_a_fee_for_food_waste_is_not_a_price_per_piece(reader: MenuReader) -> None:
    (tier,) = tiers(reader, "AYCE Sushi and Hot Food 33.5\nSalmon, squid\nFood waste $10")
    assert (tier.name, tier.rules.leftover_fee) == ("Hot Food AYCE", None)


def test_one_line_with_a_price_for_each_part_of_the_week(reader: MenuReader) -> None:
    menu = "AYCE\nMon-Thu 26.99 Fri-Sun 29.99\nSalmon  Scallop  White Tuna"
    found = tiers(reader, menu)
    assert [(t.name, t.price, t.rules.days) for t in found] == [
        ("Mon-Thu AYCE", 26.99, "weekday"),
        ("Fri-Sun AYCE", 29.99, "weekend"),
    ]
    assert all([i.cut for i in t.includes] == ["salmon", "hotate", "albacore"] for t in found)


def test_packages_named_by_a_letter(reader: MenuReader) -> None:
    a, b, c = tiers(
        reader,
        "OPTION A: AYCE (28) - salmon, hamachi\n"
        "OPTION B: AYCE (38) - everything in A, plus scallop\n"
        "OPTION C: AYCE (58) - everything in B, plus otoro and uni, 2 pieces each",
    )
    assert [t.name for t in (a, b, c)] == ["Option A AYCE", "Option B AYCE", "Option C AYCE"]
    assert [i.cut for i in b.includes] == ["salmon", "hamachi", "hotate"]
    assert {i.cut: i.limit for i in c.includes if i.limit} == {"otoro": 2, "uni": 2}
    assert len(c.includes) == 5


def test_a_price_alone_under_the_list(reader: MenuReader) -> None:
    (tier,) = tiers(reader, "All You Can Eat Menu\nSalmon\nYellowtail\n$42.00")
    assert (tier.price, len(tier.includes)) == (42, 2)
    (plus,) = tiers(reader, "Sushi AYCE Premium\n120min | $68++\nOtoro, Ikura")
    assert (plus.price, plus.minutes) == (68, 120)


def test_fish_the_map_does_not_know_are_named(reader: MenuReader) -> None:
    menu = "AYCE 30: salmon, philadelphia, avocado\nPremium AYCE 45: adds uni, cucumber"
    plain, premium = tiers(reader, menu)
    assert ([i.cut for i in plain.includes], plain.also) == (
        ["salmon"],
        ["Philadelphia roll", "Avocado"],
    )
    assert premium.also == ["Philadelphia roll", "Avocado", "Cucumber"]


@pytest.mark.parametrize("piece", ["max 2 ", "(", "uni ( ", "everything in A ", "$5 a ", "a b "])
def test_odd_text_does_not_keep_the_reader_busy(reader: MenuReader, piece: str) -> None:
    line = (piece * 300)[:300]
    started = time.perf_counter()
    reader.read(SourceLine(text) for text in ["AYCE 30", *[line] * 130])
    assert time.perf_counter() - started < 3


def test_real_allowances_require_individual_proof(reader):
    proof = reader.allowances("AYCE $39 / Unlimited salmon / Otoro limit 2 pieces per person")
    assert proof["salmon"].state == "unlimited"
    assert proof["otoro"].limit == 2
    for text in (
        "Unlimited sushi",
        "Salmon 2 pcs",
        "Unlimited salmon, 2 per round",
        "Unlimited salmon +$5",
        "Unlimited salmon, limit 2",
        "Unlimited salmon, salmon limit 2 pieces per person",
        "Salmon and otoro 4 pieces per person",
        "90 minute limit",
        "Unlimited salmon, no salmon",
    ):
        assert reader.allowances(text) == {}
