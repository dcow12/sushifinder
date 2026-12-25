"""Reading menus without a person: what is published, and what is left for review."""

from __future__ import annotations

import argparse
import json
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace

import pytest

from sushifinder.config import REPO_DIR
from sushifinder.menus.ayce import read_offers
from sushifinder.menus.extract import extract, page_lines, split_columns
from sushifinder.menus.run import add_prices, keep_history
from sushifinder.ontology import Ontology
from sushifinder.reader import MenuReader
from sushifinder.reader.fetch import Page
from sushifinder.real.models import Place, PlaceMenu, PlacePackage
from sushifinder.store import Store


@pytest.fixture(scope="module")
def reader() -> MenuReader:
    return MenuReader(Ontology.load(REPO_DIR / "data"), settle=True)


def place(name: str = "Test Sushi", city: str | None = "Norfolk") -> Place:
    return Place(
        id="test", name=name, lat=36.9, lng=-76.2, state="VA", county="51710",
        county_name="Norfolk city", city=city, level="sushi", evidence=[], status="open",
        sources=[], facts={}, first_seen="2026-12-21", last_checked="2026-12-21",
    )  # fmt: skip


def read(reader: MenuReader, text: str, day: str = "2026-12-21", **about):
    page = Page("https://sushi.example/menu", "text/plain", text.encode())
    return extract(place(**about), [page], reader, day)


def found(reader: MenuReader, text: str) -> list[tuple]:
    return [(x.cut, x.style, x.price, x.pieces) for x in read(reader, text).lines]


def test_a_plain_menu(reader: MenuReader) -> None:
    menu = "Nigiri (2 pcs)\nSalmon $7.50\nFluke $8\nFatty Tuna $16\nRolls\nEel Cucumber Roll $9"
    assert found(reader, menu) == [
        ("salmon", "nigiri", 7.5, 2),
        ("hirame", "nigiri", 8.0, 2),
        # The menu does not say which toro, so neither does this.
        ("toro-any", "nigiri", 16.0, 2),
        ("unagi", "roll", 9.0, None),
    ]


def test_the_number_of_a_dish_is_not_its_price(reader: MenuReader) -> None:
    menu = "Sashimi\n10. SEA SCALLOP (hotategai) .\n104. Crab Meat $6.95\n3. Fatty Tuna\n4. Squid\n"
    menu += "5. Octopus\n6. Salmon"
    prices = {cut: price for cut, _, price, _ in found(reader, menu)}
    assert prices == {
        "hotate": None, "kani": 6.95, "toro-any": None, "ika": None, "tako": None, "salmon": None,
    }  # fmt: skip


def test_two_printed_columns_are_two_dishes() -> None:
    row = "*Eel Avocado Roll               7                 Spicy Salmon Roll      8.50"
    assert split_columns(row) == ["*Eel Avocado Roll  7", "Spicy Salmon Roll  8.50"]
    assert split_columns("Eel Cucumber      7Dynamite Roll    9") == [
        "Eel Cucumber  7",
        "Dynamite Roll  9",
    ]
    assert split_columns("Hotate/Sea scallop11.00") == ["Hotate/Sea scallop 11.00"]


@pytest.mark.parametrize(
    "line",
    [
        "Hibachi Shrimp $14.95",
        "Salmon Lover $23.95",
        "8 PCS. NIGIRI, 15 PCS. SASHIMI, 2 California Hand Rolls $64",
        "Tuna (3), Salmon (2), White Fish (2) $22",
        "salmon avocado roll, 4 pcs salmon sushi $21",
        "Maine Lobster Tail & One Item $40",
        "Salmon Teriyaki $18",
        "Bacon Scallop $9",
        "Tuna 40 CAL",
        "California Roll (No Masago) $6.50",
        "Lobster, Duo Combination: Select Any Two Items",
        "Shrimp Summer Roll $7",
        "White Toro with wasabi leaf $11.50",
    ],
)
def test_plates_and_cooked_mains_are_left_out(reader: MenuReader, line: str) -> None:
    assert found(reader, f"Sashimi\nYellowtail $12\n{line}") == [("hamachi", "sashimi", 12.0, None)]


def test_odd_numbers_wait_for_a_person(reader: MenuReader) -> None:
    result = read(reader, "Sashimi\nYellowtail $12\nMasago Raw 47\nTuna $1")
    assert [x.cut for x in result.lines] == ["hamachi"]
    assert len([d for d in result.doubts if "price" in d.why]) == 2


def test_fish_without_prices_needs_a_real_list(reader: MenuReader) -> None:
    assert found(reader, "Nigiri\nWe love salmon\nSalmon") == []


ADULT = "All You Can Eat / Lunch / Monday to Friday / Adult $18.99 / Kids: (age 7-11) $10.99"


@pytest.mark.parametrize(
    ("text", "offers"),
    [
        (ADULT, {"lunch": 18.99}),
        ("Lunch AYCE $17.99 (Mon–Fri) / Dinner AYCE $25.99", {"lunch": 17.99, "dinner": 25.99}),
        ("AYCE Prices: / ADULTS: $40 per person (Sashimi +$10) / KIDS AGES 4-6: $16", {None: 40.0}),
        ("All you can eat / Same price for lunch and dinner / Adult $26.99", {None: 26.99}),
        ("AYCE #95 Takeout #91 · $92.50", {}),
        ("the 3 rolls lunch deal is better than all you can eat, I paid $35", {}),
        ("All you can eat · 57 numbered dishes / Adult $16.99", {None: 16.99}),
        ("All-you-can-eat / Kids (age 7–11) $13.99", {}),
    ],
)  # fmt: skip
def test_all_you_can_eat_prices(text: str, offers: dict) -> None:
    read = read_offers(text.split(" / "), "Test Sushi", "Norfolk")
    assert {o.meal: o.price for o in read.found} == offers


@pytest.mark.parametrize(
    ("limit", "minutes"),
    [("1 hour and 30 minutes for parties of 1–4", 90), ("2 hours", 120), ("1.5 hours", 90)],
)
def test_hours_and_minutes_of_a_time_limit_add_up(limit: str, minutes: int) -> None:
    lines = ["All you can eat sushi brunch, $85 per person", f"Dining time is limited to {limit}"]
    (offer,) = read_offers(lines, "Test", None).found
    assert offer.minutes == minutes


def limits(reader: MenuReader, text: str) -> dict[str | None, tuple[bool, str | None]]:
    offers = read(reader, f"All you can eat sushi\n{text}").packages
    return {
        x.meal: (x.weekdays_only is not None, x.sashimi_extra and x.sashimi_extra.text)
        for x in offers
    }


def test_a_weekday_lunch_price_says_so_and_dinner_does_not(reader: MenuReader) -> None:
    prices = (
        "Lunch\nMonday to Friday\nAdult $18.99\nDinner\nNights & all-day weekends\nAdult $24.99"
    )
    assert limits(reader, prices) == {"lunch": (True, None), "dinner": (False, None)}
    # Silence is not "every day", and a weekend lunch rules the limit out.
    plain = "Lunch\nAdult $18.99\nDinner\nAdult $24.99"
    assert limits(reader, plain)["lunch"] == (False, None)
    both = f"{prices}\nSaturday lunch 12 to 3"
    assert limits(reader, both)["lunch"] == (False, None)


@pytest.mark.parametrize(
    ("text", "extra"),
    [
        ("**Sashimi Available at 50¢ per piece (Dine-in Only)", True),
        ("Sashimi available at an extra $2 / 3 pcs (on top of the AYCE price).", True),
        ("SASHIMI 3 PCS PER ORDER FOR $2.50", True),
        ("Unlimited nigiri and sashimi and more from our menu for $85 per person", False),
        ("Sashimi Deluxe $24", False),
    ],
)
def test_sashimi_that_costs_more_is_quoted(reader: MenuReader, text: str, extra: bool) -> None:
    got = limits(reader, f"Adult $26.99\n{text}")[None][1]
    assert got == (text.strip("* ") if extra else None)


CHILDREN = "Kids: (age 7-11) $11.99 / Kids: (age 3-6) $7.99"


@pytest.mark.parametrize(
    ("text", "offers"),
    [
        # The dinner price comes after what children pay for lunch.
        (
            f"All-You-Can-Eat sushi / Menu / Lunch / Adult: $17.99 / {CHILDREN} / Lunch Menu / "
            "Dinner / Adult: $23.99 / Kids: (age 7-11) $14.99",
            {"lunch": 17.99, "dinner": 23.99},
        ),
        # The meal stands over the offer.
        (
            "Lunch / All you can eat · 57 dishes / Adult $16.99 / Kids $8.99 / Weekends / "
            "Dinner / All you can eat · 84 dishes / Adult $25.99",
            {"lunch": 16.99, "dinner": 25.99},
        ),
        # A take-out list, a dinner plate or a child's dinner is not the price of dinner.
        (
            f"All you can eat / Lunch / Adult $17.99 / {CHILDREN} / Take out / Dinner / Adult $30",
            {"lunch": 17.99},
        ),
        (
            f"All you can eat / Lunch / Adult $17.99 / {CHILDREN} / Lunch Menu / "
            "Dinner / Steak $25",
            {"lunch": 17.99},
        ),
        (
            f"All you can eat / Lunch / Adult $17.99 / {CHILDREN} / Dinner / Kids $14.99",
            {"lunch": 17.99},
        ),
    ],
)
def test_every_meal_of_an_offer_has_its_price(text: str, offers: dict) -> None:
    read = read_offers(text.split(" / "), "Test Sushi", "Norfolk").found
    assert {o.meal: o.price for o in read} == offers


def test_the_words_kept_for_an_offer_hold_its_price() -> None:
    long = "Made to order nigiri, rolls, hibachi and noodles. " * 8
    (offer,) = read_offers(["All you can eat", long, "Adult $26.99"], "Test Sushi", None).found
    assert offer.text.startswith("All you can eat")
    assert "$26.99" in offer.text and len(offer.text) <= 300


def test_offers_of_another_branch_and_of_grills_are_not_published() -> None:
    chain = [
        "Dinner AYCE $25.99",
        "All-You-Can-Eat is available at our Christiansburg location.",
    ]
    assert read_offers(chain, "Test Sushi", "Blacksburg").found == []
    assert read_offers(chain, "Test Sushi", "Blacksburg").unsure
    assert len(read_offers(chain, "Test Sushi", "Christiansburg").found) == 1
    grill = read_offers(["All you can eat $58 per person"], "Wagyu Sushi House", None)
    assert not grill.found and grill.unsure


def test_a_brunch_with_a_time_limit() -> None:
    lines = ["AYCE brunch: unlimited rolls for $85 per person", "Dining is limited to 2 hours"]
    (offer,) = read_offers(lines, "Test", None).found
    assert (offer.meal, offer.price, offer.minutes) == ("brunch", 85.0, 120)


def test_numbered_lines_keep_their_words() -> None:
    page = Page("https://sushi.example", "text/plain", b"12. Tuna $5\n2 pc Salmon $6\n7.50 Uni")
    assert [line.text for line in page_lines(page)] == ["Tuna $5", "2 pc Salmon $6", "7.50 Uni"]


def test_history_keeps_first_dates_and_the_last_good_menu(reader: MenuReader) -> None:
    def menu(day: str, price: int) -> PlaceMenu:
        lines = read(reader, f"Nigiri\nSalmon ${price}", day).lines
        return PlaceMenu(place="test", status="read", read_on=day, lines=lines)

    old, new = menu("2026-12-01", 6), menu("2026-12-21", 7)
    prices = add_prices(add_prices([], [old]), [new])
    assert [(p.seen_on, p.price) for p in prices] == [("2026-12-01", 6), ("2026-12-21", 7)]
    assert add_prices(prices, [new]) == prices
    (kept,) = keep_history([new], {"test": old})
    assert (kept.lines[0].first_seen, kept.lines[0].read_on) == ("2026-12-01", "2026-12-21")
    down = PlaceMenu(place="test", status="unreachable")
    assert keep_history([down], {"test": old}) == [old]


@pytest.mark.parametrize("status", ["unreachable", "scripts", "gone"])
def test_a_set_price_without_dishes_outlives_an_outage(status: str) -> None:
    offer = PlacePackage(
        id="lunch", place="test", name="Lunch AYCE", price=16.99, meal="lunch",
        menu_text="All you can eat lunch $16.99", url="https://sushi.example",
        read_on="2026-12-21", first_seen="2026-12-21",
    )  # fmt: skip
    old = PlaceMenu(place="test", status="read", read_on="2026-12-21", packages=[offer])
    assert keep_history([PlaceMenu(place="test", status=status)], {"test": old}) == [old]


def test_a_site_that_is_down_keeps_its_last_menu_and_is_picked_for_another_look() -> None:
    from sushifinder.menus.run import stale

    def days_ago(days: int) -> str:
        return (date.today() - timedelta(days=days)).isoformat()

    old = PlaceMenu(place="old", status="read", read_on=days_ago(40))
    new = PlaceMenu(place="new", status="read", read_on=days_ago(3))
    down = PlaceMenu(place="down", status="unreachable")
    places = [SimpleNamespace(id=name) for name in ("old", "new", "down", "never")]
    before = {m.place: m for m in (old, new, down)}
    assert stale(places, before, 30) == {"old", "never"}
    assert [m.status for m in keep_history([down], before)] == ["unreachable"]


def test_lines_for_review_keep_their_place() -> None:
    from sushifinder.menus.run import in_place

    before = [{"place": p, "text": t} for p, t in (("b", "1"), ("a", "1"), ("a", "2"), ("c", "1"))]
    again = [{"place": "new", "text": "1"}, {"place": "b", "text": "1"}]
    now = in_place(before, [*before[1:], *again])
    assert [d["place"] for d in now] == ["b", "a", "a", "c", "new"]


def test_parts_reach_every_site_once() -> None:
    from sushifinder.menus.run import in_part, part_of

    sites = [f"https://sushi{n}.example/" for n in range(500)]
    parts = [[url for url in sites if in_part(url, part, 5)] for part in range(1, 6)]
    assert sorted(url for part in parts for url in part) == sorted(sites)
    assert all(70 < len(part) < 130 for part in parts)
    assert part_of("2/5") == (2, 5)
    for wrong in ("0/5", "6/5", "2", "a/b", "-1/5"):
        with pytest.raises(argparse.ArgumentTypeError):
            part_of(wrong)


@pytest.mark.parametrize("asked", ["empty", "full"])
def test_a_browser_only_starts_for_an_empty_page(tmp_path: Path, asked: str) -> None:
    from sushifinder.menus.render import Renderer

    browser = tmp_path / "browser"
    browser.write_text('#!/bin/sh\nfor last; do :; done\necho "<p>Otoro 12 at $last</p>"\n')
    browser.chmod(0o755)
    plain = Page("https://a.example/", "text/html", b"<div id=root></div>")
    render = Renderer(str(browser), "Test/1", lambda url: plain, lambda page: asked == "empty")
    page = render("https://a.example/")
    assert (b"Otoro 12 at https://a.example/" in page.body) == (asked == "empty")


@pytest.mark.parametrize(
    "text",
    [
        "Crab Rangoon (6) $6.50",
        "California Roll(16), Spicy Tuna Roll(16), Eel Roll(16) $16.00",
        "2 Spicy Crab Rolls, 2 Spicy White Tuna Rolls, 2 Spicy Salmon Rolls",
    ],
)
def test_snacks_and_trays_are_not_one_roll(reader: MenuReader, text: str) -> None:
    assert found(reader, f"SUSHI ROLLS\n{text}") == []


@pytest.mark.parametrize(
    ("name", "cut"),
    [("American Wagyu", "wagyu"), ("Wagyu Roll", "wagyu"), ("A5 Miyazaki Wagyu", "a5-wagyu")],
)
def test_only_a5_is_called_a5(reader: MenuReader, name: str, cut: str) -> None:
    found = read(reader, f"NIGIRI\n{name} $12.00")
    assert [line.cut for line in found.lines] == [cut]


def test_a_dish_number_is_not_wagyu(reader: MenuReader) -> None:
    lines = read(reader, "SUSHI ROLLS\nA5) Cucumber Roll $4.95\nA6) Eel Roll $6.95").lines
    assert [line.cut for line in lines] == ["unagi"]


def test_seasonal_is_said_about_the_dish_itself(reader: MenuReader) -> None:
    text = """SPECIALS NIGIRI
    Sea Urchin (Uni) - Seasonal $12.00
    Salmon $4.00
    Order sashimi-grade Bluefin, never frozen $30.00"""
    lines = read(reader, text).lines
    assert {line.cut: line.seasonal for line in lines} == {"uni": True, "salmon": False}


def test_a_menu_goes_when_its_place_has_no_site_of_its_own() -> None:
    from sushifinder.menus.run import own_sites_only

    menus = [PlaceMenu(place="own", status="read"), PlaceMenu(place="platform", status="read")]
    places = [
        SimpleNamespace(id="own", website="https://a.example"),
        SimpleNamespace(id="platform", website=None),
    ]
    assert [m.place for m in own_sites_only(menus, places)] == ["own"]


def test_a_site_of_a_namesake_elsewhere_is_not_its_menu() -> None:
    from sushifinder.menus.crawl import Site, elsewhere

    here = SimpleNamespace(phone="+17035550100", postcode="20166", city="Sterling")

    def says(text: str) -> bool:
        page = Page("https://a.example", "text/html", f"<p>{text}</p>".encode())
        return elsewhere(here, Site("read", None, [page]))

    assert says("Little Tokyo, Pittsburgh, PA 15228. Call (412) 555-0199")
    assert not says("Call (412) 555-0199 or (703) 555-0100")
    assert not says("Our Sterling kitchen: 412-555-0199")
    assert not says("Another branch: (571) 555-0123")
    # A site without any number is no proof of anything.
    assert not says("Tuna roll 8.00")


def test_an_address_that_was_taken_over_is_not_its_site() -> None:
    from sushifinder.menus.crawl import Site, taken_over

    here = SimpleNamespace(
        name="Takohachi",
        phone="+17035550100",
        city="Arlington",
        website="https://takohachi.example",
    )

    def shows(text: str, url: str = "https://limo.example/about") -> bool:
        return taken_over(here, Site("read", None, [Page(url, "text/html", text.encode())]))

    assert shows("Daftar situs slot gacor hari ini")
    assert shows("Best limousines in town")
    assert not shows("Takohachi has a new address on the web")
    assert not shows("Call (703) 555-0100")
    # On its own address, a page without the name is only suspect when it is about gambling.
    assert not shows("Welcome", "https://www.takohachi.example/")
    assert shows("Best online casino", "https://takohachi.example/")


def test_a_menu_pdf_on_a_file_server_is_followed() -> None:
    from sushifinder.menus.crawl import _menu_links

    links = [
        ("https://cdn.example/files/Dinner-Menu.pdf", "Dinner"),
        ("https://cdn.example/files/terms.pdf", "Terms"),
        ("https://other.example/menu", "Menu"),
        ("https://www.yelp.com/menu.pdf", "Menu"),
    ]
    assert _menu_links(links, "sushi.example") == ["https://cdn.example/files/Dinner-Menu.pdf"]


def test_menu_numbers_are_not_part_of_the_name() -> None:
    from sushifinder.menus.extract import _numbered

    # Two printed columns, so the numbers do not follow each other.
    assert _numbered([f"{n} Salmon Roll" for n in (1, 6, 2, 7, 3, 8, 4, 9, 5, 10)])
    assert not _numbered([f"{n} Salmon" for n in (2, 2, 3, 2, 1, 2, 3, 2, 2, 5)])


def test_dishes_under_an_all_you_can_eat_heading_are_on_the_menu(reader: MenuReader) -> None:
    fish = "Salmon\nTuna\nEel\nYellowtail\nOctopus"
    menu = f"All You Can Eat\nDinner\nAdult $24.99\nNigiri\n{fish}\nClassic Rolls\nEel Roll"
    result = read(reader, menu)
    assert [x.cut for x in result.lines] == [
        "salmon",
        "maguro",
        "unagi",
        "hamachi",
        "tako",
        "unagi",
    ]
    # On the menu is all this says. What the price covers is for the restaurant to tell.
    (dinner,) = result.packages
    assert (dinner.price, dinner.includes) == (24.99, [])


def test_a_take_out_list_after_two_long_menus_is_still_read(reader: MenuReader) -> None:
    filler = "\n".join(
        f"Salmon Roll {'abcdefghijklmnopqrstuvwxyz'[i % 26] * 3}{i}" for i in range(160)
    )
    lines = read(reader, f"Rolls\n{filler}\nTake Out\nKing Lobster Roll $13.00").lines
    assert lines[-1].price == 13.0


def test_a_number_above_a_dish_is_not_the_price_of_the_one_before(reader: MenuReader) -> None:
    fish = ["Salmon", "Tuna", "Eel", "Shrimp", "Squid", "Octopus", "Yellowtail", "Mackerel"]
    # Each section starts with how many dishes it has, so the count is not without breaks.
    counted = "\n".join(f"{45 + i}\n{name}" for i, name in enumerate(fish))
    rolls = "\n".join(f"{53 + i}\n{name} Roll" for i, name in enumerate(fish))
    lines = read(reader, f"Nigiri\n8\n{counted}\nClassic Rolls\n8\n{rolls}").lines
    assert len(lines) == 16
    assert {line.price for line in lines} == {None}
    # Whole dollars under each dish are prices, also when a few of them go up by one.
    prices = [5, 6, 7, 5, 9, 8, 6, 7, 5, 6, 12, 4]
    names = [*fish, "Scallop", "Salmon Roe", "Sea Urchin", "Tamago"]
    text = "\n".join(f"{name}\n{price}" for name, price in zip(names, prices, strict=True))
    assert [line.price for line in read(reader, f"Nigiri\n{text}").lines] == prices


def test_a_counted_sushi_heading_means_nigiri(reader: MenuReader) -> None:
    menu = "Sushi (2 Pieces Per Order)\nEel Sushi $6.50\nSalmon $5.75"
    assert found(reader, menu) == [
        ("unagi", "nigiri", 6.5, 2),
        ("salmon", "nigiri", 5.75, 2),
    ]
    # Without a count, "Sushi" can stand over anything.
    assert found(reader, "Sushi\nEel $6.50\nSalmon $5.75") == []


def test_a_count_on_the_line_under_sushi_belongs_to_the_heading(reader: MenuReader) -> None:
    kitchen = "Hibachi\nHibachi Shrimp 15.95\nTeriyaki Salmon 15.95"
    menu = f"{kitchen}\nSushi\n2pcs per Order\nSalmon 5.00\nRed Snapper 4.50\nRolls\nEel Roll 6.50"
    assert found(reader, menu) == [
        ("salmon", "nigiri", 5.0, 2),
        ("tai", "nigiri", 4.5, 2),
        ("unagi", "roll", 6.5, None),
    ]


def test_an_ordering_page_notice_does_not_hide_the_counts(reader: MenuReader) -> None:
    notice = "Ordering opens at 11:00 AM"
    menu = f"Sushi and Sashimi({notice})\n(Sushi 2 pcs per order, sashimi 3 pcs per order) "
    menu += (
        f"(Except Ikura 2 pcs per order)\nSalmon (Sake)\n$6.50\n{notice}\nSalmon Roe (Ikura)\n$7.95"
    )
    assert found(reader, menu) == [
        ("salmon", "nigiri", 6.5, 2),
        ("salmon", "sashimi", 6.5, 3),
        # The menu makes an exception for it, so the count above is not its count.
        ("ikura", "nigiri", 7.95, None),
        ("ikura", "sashimi", 7.95, None),
    ]


def test_the_text_after_a_dash_describes_the_dish(reader: MenuReader) -> None:
    menu = "Nigiri (2 pcs)\nHamachi – yellowtail from southern Japan $8.95\n"
    menu += "Unagi – broiled eel over rice with sauce $19.95"
    assert found(reader, menu) == [("hamachi", "nigiri", 8.95, 2)]
    assert [x.name for x in read(reader, menu).lines] == ["Hamachi"]


def test_reading_a_page_again_replaces_that_day(reader: MenuReader) -> None:
    from sushifinder.menus.run import add_prices
    from sushifinder.real.models import PlaceMenu

    def menu(text: str, day: str) -> PlaceMenu:
        lines = read(reader, text, day).lines
        return PlaceMenu(place="test", status="read", read_on=day, lines=lines)

    old = add_prices([], [menu("Nigiri\nSalmon $5", "2026-12-01")])
    first = add_prices(old, [menu("Nigiri\nSalmon $6\nTuna $7", "2026-12-21")])
    again = add_prices(first, [menu("Nigiri (2 pcs)\nSalmon $6", "2026-12-21")])
    assert [(p.seen_on, p.price, p.pieces) for p in again] == [
        ("2026-12-01", 5.0, None),
        ("2026-12-21", 6.0, 2),
    ]


def test_a_plate_is_not_priced_by_its_fish(reader: MenuReader) -> None:
    menu = "Nigiri\n7 pieces of nigiri with Tuna Roll $18\nSushi Appetizer (Tuna, Tai) $15\n"
    menu += "10 pcs of fresh yellowtail $35"
    lines = read(reader, menu).lines
    assert [(x.name, x.price, x.pieces) for x in lines] == [("Fresh yellowtail", 35.0, 10)]


def test_one_price_for_a_list_of_fish(reader: MenuReader) -> None:
    assert found(reader, "Nigiri\nTuna, Salmon, Shrimp $18") == []
    assert [x[2] for x in found(reader, "Nigiri\nTuna, Salmon, Shrimp $12 each")] == [12.0] * 3
    assert [x[2] for x in found(reader, "Nigiri\nTuna, Salmon, Shrimp $3.50")] == [3.5] * 3


def test_a_price_stuck_between_two_names(reader: MenuReader) -> None:
    lines = read(reader, "Nigiri\nWhite Tuna5.95 Yellowtail(Hamachi)6.95").lines
    assert [(x.cut, x.price) for x in lines] == [("albacore", 5.95), ("hamachi", 6.95)]
    row = "5.95 Tuna Roll7.95 Eel Cucumber Roll8.95 Salmon Roll"
    prices = {x.cut: x.price for x in read(reader, f"Rolls\n{row}").lines}
    assert prices == {"maguro": 5.95, "unagi": 7.95, "salmon": 8.95}


def test_marks_for_raw_and_cooked_are_not_names(reader: MenuReader) -> None:
    menu = "Sashimi: 3 Pcs. per Order\n" + "R Tuna 5.99\nC Eel 5.99\nM Salmon 5.75\n" * 4
    menu += "R Spicy Scallop Sushi 6.50(2 pcs only/Sushi Only)"
    lines = read(reader, menu).lines
    assert [x.name for x in lines] == ["Tuna", "Eel", "Salmon", "Spicy Scallop Sushi"]
    assert (lines[-1].style, lines[-1].pieces) == ("nigiri", 2)


def test_only_a_passing_failure_is_asked_again(tmp_path: Path) -> None:
    from sushifinder.menus.crawl import Cache
    from sushifinder.reader.fetch import FetchRefused

    answers = {"https://busy.example": 429, "https://no.example": 403}

    def refuse(url: str) -> Page:
        raise FetchRefused(f"The page answered with status {answers[url]}.")

    for url in answers:
        with pytest.raises(FetchRefused):
            Cache(tmp_path, 7).get(url, refuse)
    asked: list[str] = []

    def answer(url: str) -> Page:
        asked.append(url)
        return Page(url, "text/html", b"Hello")

    with pytest.raises(FetchRefused):
        Cache(tmp_path, 7).get("https://busy.example", answer)
    again = Cache(tmp_path, 7, ask_again=True)
    assert again.get("https://busy.example", answer).text == "Hello"
    with pytest.raises(FetchRefused):
        again.get("https://no.example", answer)
    assert asked == ["https://busy.example"]


def test_kitchen_dishes_are_not_nigiri(reader: MenuReader) -> None:
    menu = "Nigiri\nShrimp Gyozas $13\nKing Oyster Mushrooms $6\nSquid* Menu Item $5\nRolls\n"
    menu += "Volcano Salmon Roll $12\nNigiri\nIka Geso $9.95\nFried Calamari Legs"
    lines = read(reader, menu).lines
    assert [(x.name, x.style) for x in lines] == [
        ("Squid*", "nigiri"),
        ("Volcano Salmon Roll", "roll"),
    ]


def test_a_line_that_a_person_named_is_published(
    reader: MenuReader, store: Store, tmp_path: Path
) -> None:
    from sushifinder.menus import decisions
    from sushifinder.real.desk import Desk, doubt_id
    from sushifinder.real.models import PlaceMenu

    found = read(reader, "Sushi\nSalmon $7.50\nEel $8")
    assert found.lines == []
    doubts = [{"place": "test", **vars(d)} for d in found.doubts]
    (tmp_path / "menu-review.json").write_text(json.dumps(doubts))

    def menus() -> list[PlaceMenu]:
        return [
            PlaceMenu(place=id, status="nothing", note="None", read_on="2026-12-21")
            for id in ("test", "branch")
        ]

    desk = Desk(store, tmp_path)
    salmon, eel = desk.queue()
    assert (salmon.cut, salmon.price, salmon.id) == ("salmon", 7.5, doubt_id(doubts[0]))
    desk.settle(salmon.id, "nigiri")
    desk.settle(eel.id, "rejected")
    decided = decisions.collect(tmp_path, store)
    now = menus()
    assert decisions.apply(now, doubts, decided, {"test": ["test", "branch"]}) == []
    for menu in now:
        assert (menu.status, menu.note) == ("read", None)
        assert [(x.cut, x.style, x.price, x.certainty) for x in menu.lines] == [
            ("salmon", "nigiri", 7.5, "confirmed")
        ]
    # A new price is a new line on the menu, which nobody has looked at.
    changed = [{**doubts[0], "text": "Salmon $9"}]
    now = menus()
    assert decisions.apply(now, changed, decided, {}) == changed
    assert now[0].lines == []


def test_an_allergen_legend_is_not_a_menu(reader: MenuReader) -> None:
    menu = "Nigiri\nTamago\nSalmon\nTuna\nEel\nSquid\nEggs\nSesame\nSoy"
    names = [x.name for x in read(reader, menu).lines]
    assert "Tamago" in names
    assert "Eggs" not in names


@pytest.mark.parametrize(
    ("heading", "counts"),
    [
        ("Sushi or Sashimi", (None, None)),
        ("SUSHI/SASHIMI A La Carte", (None, None)),
        ("Sushi or Sashimi (3pcs per order)", (3, 3)),
        ("1 pc. of Sushi or Sashimi", (1, 1)),
        ("Sushi (1 pc.) or Sashimi (2 pcs.)", (1, 2)),
        ("Sushi (Nigiri or Sashimi) 2pcs per order", (2, 2)),
        ("Sushi & Sashimi\n2 pieces per order.", (2, 2)),
        ("Sushi: 2 Pcs. per Order\nSashimi: 3 Pcs. per Order", (2, 3)),
        ("Nigiri / Sashimi\n2 pieces\n3 pieces", (2, 3)),
    ],
)
def test_a_dish_sold_either_way_is_listed_both_ways(
    reader: MenuReader, heading: str, counts: tuple[int | None, int | None]
) -> None:
    assert found(reader, f"{heading}\nSalmon $6.50\nTuna Roll $7") == [
        ("salmon", "nigiri", 6.5, counts[0]),
        ("salmon", "sashimi", 6.5, counts[1]),
        ("maguro", "roll", 7.0, None),
    ]


def test_a_heading_with_one_style_stays_one(reader: MenuReader) -> None:
    menu = "Sushi or Sashimi (2 pcs)\nSalmon $6\nSashimi (3 pcs)\nTuna $9"
    assert found(reader, menu) == [
        ("salmon", "nigiri", 6.0, 2),
        ("salmon", "sashimi", 6.0, 2),
        ("maguro", "sashimi", 9.0, 3),
    ]


def test_a_platter_is_not_a_heading_and_tataki_is_sliced(reader: MenuReader) -> None:
    for platter in (
        "108pcs (Nigiri, Sashimi & 6 Rolls)",
        "Sushi & Sashimi Combo",
        "Sushi, Sashimi & Roll",
    ):
        assert found(reader, f"{platter}\nSalmon $6") == []
    assert found(reader, "Sushi or Sashimi\nTuna Tataki $12") == [("maguro", "sashimi", 12.0, None)]


def test_a_sentence_about_one_dish_is_not_a_heading(reader: MenuReader) -> None:
    menu = "Sashimi (3 pcs)\nEscolar $12\navailable as nigiri or sashimi.\nSalmon $15"
    assert found(reader, menu)[-1] == ("salmon", "sashimi", 15.0, 3)


def test_a_plate_count_does_not_reach_the_next_heading(reader: MenuReader) -> None:
    menu = "Nigiri sushi (5 pcs)\nSashimi\nSalmon $13.95"
    assert found(reader, menu) == [("salmon", "sashimi", 13.95, None)]


def test_a_second_name_belongs_to_the_dish_above(reader: MenuReader) -> None:
    menu = "Nigiri (2 pcs)\nEel\nUnagi\n$8\nTuna Maguro\nfresh bluefin tuna\n$9"
    assert found(reader, menu) == [("unagi", "nigiri", 8.0, 2), ("maguro", "nigiri", 9.0, 2)]


def test_two_kinds_of_one_fish_stay_two_dishes(reader: MenuReader) -> None:
    menu = "Nigiri\nTuna\nFatty Tuna\n$9\nSalmon\nSeared Salmon\n$8"
    assert found(reader, menu) == [
        ("toro-any", "nigiri", 9.0, None),
        ("salmon", "nigiri", 8.0, None),
    ]


def test_a_vague_first_name_gives_way_to_the_second(reader: MenuReader) -> None:
    lines = read(reader, "Nigiri\nEgg\nTamago\n$5\nEel\nUnagi\n$8").lines
    assert [(x.name, x.price) for x in lines] == [("Tamago", 5.0), ("Eel", 8.0)]


def test_an_item_count_overrides_both_section_counts(reader: MenuReader) -> None:
    menu = (
        "Nigiri (2 pcs) or Sashimi (3 pcs)\n"
        "Sweet Shrimp (Botan Ebi) $7.99 (2 pcs only)\nSalmon $5.75"
    )
    assert found(reader, menu) == [
        ("amaebi", "nigiri", 7.99, 2),
        ("amaebi", "sashimi", 7.99, 2),
        ("salmon", "nigiri", 5.75, 2),
        ("salmon", "sashimi", 5.75, 3),
    ]


def test_crab_with_a_conflicting_description_waits_for_review(reader: MenuReader) -> None:
    result = read(reader, "Nigiri (2 pcs)\nKani $6\nimitation crab\nTuna $7")
    assert [(x.cut, x.price) for x in result.lines] == [("maguro", 7)]
    assert len(result.doubts) == 1
    assert "imitation crab" in result.doubts[0].why
    # An explicitly named imitation-crab item remains searchable as such.
    assert found(reader, "Nigiri (2 pcs)\nImitation crab $6") == [
        ("kanikama", "nigiri", 6, 2),
    ]


def test_an_unpriced_crab_conflict_is_still_sent_to_review(reader: MenuReader) -> None:
    result = read(reader, "Nigiri\nKani\nimitation crab")
    assert result.lines == []
    assert len(result.doubts) == 1
    assert result.doubts[0].price is None


@pytest.mark.parametrize("count", ["~15 slices", "≈15 slices", "about 15 pieces", "approx. 15 pcs"])
def test_approximate_portions_do_not_get_exact_piece_prices(reader: MenuReader, count: str) -> None:
    result = read(reader, f"Sashimi\nBluefin Otoro $72 - 8 oz - {count}")
    assert len(result.lines) == 1
    assert result.lines[0].price == 72
    assert result.lines[0].pieces is None
    assert result.lines[0].per_piece is None


def test_cached_menu_facts_keep_their_own_observation_date(reader: MenuReader) -> None:
    from sushifinder.menus.crawl import Site
    from sushifinder.menus.run import read_site

    home = Page("https://sushi.example", "text/plain", b"Test Sushi Norfolk", "2026-12-21")
    menu = Page(
        "https://sushi.example/menu", "text/plain", b"Nigiri (2 pcs)\nSalmon $6", "2026-12-01"
    )
    menus, _ = read_site([place()], Site("read", pages=[home, menu]), reader, "2026-12-21")
    assert menus[0].read_on == "2026-12-01"
    assert menus[0].lines[0].read_on == "2026-12-01"
    assert add_prices([], menus)[0].seen_on == "2026-12-01"


def test_cache_dates_survive_metadata_file_timestamp_changes(tmp_path: Path) -> None:
    import os

    from sushifinder.menus.crawl import Cache

    url = "https://sushi.example/menu"
    cache = Cache(tmp_path, 36500)
    fresh = cache.get(url, lambda _: Page(url, "text/plain", b"Nigiri\nSalmon $6"))
    original_day = fresh.fetched_on
    assert original_day == date.today().isoformat()
    (about,) = tmp_path.glob("*.json")
    os.utime(about, (1_600_000_000, 1_600_000_000))

    def no_request(_: str) -> Page:
        raise AssertionError("A cached page must not be fetched")

    assert cache.get(url, no_request).fetched_on == original_day
    assert cache.fetched_on(url) == original_day
