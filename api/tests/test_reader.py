"""The menu reader on menus written for this project."""

from __future__ import annotations

import io
import json
from itertools import pairwise

import numpy as np
import pytest
from PIL import Image, ImageDraw, ImageFont

from sushifinder.config import REPO_DIR
from sushifinder.ontology import Ontology
from sushifinder.reader import Draft, MenuReader, SourceLine
from sushifinder.reader.leaders import erase_leaders
from sushifinder.reader.page import read_page
from sushifinder.reader.photo import UnreadableImage, prepare, read_photo, tidy, turn_upright

SOURCES = REPO_DIR / "data" / "sample-sources"


@pytest.fixture(scope="module")
def reader(ontology: Ontology) -> MenuReader:
    return MenuReader(ontology)


def read(reader: MenuReader, text: str) -> Draft:
    return reader.read([SourceLine(line) for line in text.strip().splitlines()])


def rows(draft: Draft) -> list[tuple]:
    return [(i.cut, i.style, i.price, i.pieces) for i in draft.items if i.keep]


def test_printed_menu_photographed_at_an_angle(reader: MenuReader) -> None:
    draft = reader.read(read_photo(prepare((SOURCES / "menu-photo.jpg").read_bytes())))
    assert draft.title == "Harbor Counter"
    assert rows(draft) == [
        ("otoro", "nigiri", 19.5, 2),
        ("chutoro", "nigiri", 15, 2),
        ("akami", "nigiri", 10.5, 2),
        ("salmon-belly", "nigiri", 9, 2),
        ("hamachi", "nigiri", 8, 2),
        ("hotate", "nigiri", 8.5, 2),
        ("ikura", "nigiri", 10, 2),
        ("unagi", "nigiri", 8, 2),
        ("tamago", "nigiri", 5, 2),
        ("hokkaido-uni", "nigiri", 18, 1),
        ("kinmedai", "nigiri", 11, 1),
        ("nodoguro", "nigiri", 14, 1),
        ("salmon", "sashimi", 15, 5),
        ("tai", "sashimi", 17, 5),
        ("otoro", "sashimi", 38, 5),
        ("negitoro", "roll", 12, 6),
        ("salmon", "roll", 9.5, 6),
        ("spicy-tuna", "roll", 9, 6),
    ]
    by_name = {i.name: i for i in draft.items}
    aburi = by_name["Salmon Belly Aburi"]
    assert (aburi.preparation, aburi.ingredients) == ("torched", ["sea salt", "yuzu kosho"])
    assert by_name["Kinmedai"].seasonal and not by_name["Salmon"].seasonal
    assert by_name["Nodoguro"].preparation is None
    assert by_name["Bluefin Toro"].options == ["otoro", "chutoro", "toro-any"]
    assert all(i.box and 0 <= i.box[0] < 1 for i in draft.items)


def test_the_home_page_shows_what_the_reader_reads(reader: MenuReader) -> None:
    shown = json.loads((SOURCES / "menu-photo.json").read_text(encoding="utf-8"))
    draft = reader.read(read_photo(prepare((SOURCES / "menu-photo.jpg").read_bytes())))
    assert draft.title == shown["title"]
    for item, expected in zip(draft.items, shown["items"], strict=True):
        found = item.model_dump(by_alias=True)
        assert found["box"] == pytest.approx(expected.pop("box"), abs=0.02)
        assert found["drop"] == pytest.approx(expected.pop("drop"), abs=0.004)
        assert {field: found[field] for field in expected} == expected


DISHES = {
    "Bluefin Otoro": ("otoro", 22),
    "Salmon Belly": ("salmon-belly", 9.5),
    "Hamachi": ("hamachi", 8),
    "Hotate": ("hotate", 8.5),
    "Hokkaido Uni": ("hokkaido-uni", 24),
    "Unagi": ("unagi", 8),
    "Kinmedai": ("kinmedai", 14),
    "Tamago": ("tamago", 5),
}


def dotted_menu(
    width: int = 1200, turn: int = 0, mark: str = ".", apart: int = 15, angled: bool = False
) -> bytes:
    """A menu with dotted lines between names and prices, drawn for the test."""
    page = Image.new("RGB", (1200, 1000), "white")
    draw, font = ImageDraw.Draw(page), ImageFont.load_default(44)
    draw.text((90, 60), "NIGIRI (2 pc)", font=font, fill="black")
    for row, (name, (_, price)) in enumerate(DISHES.items()):
        y, amount = 180 + row * 92, f"{price:.2f}"
        draw.text((90, y), name, font=font, fill="black")
        draw.text((1110, y), amount, font=font, fill="black", anchor="ra")
        start = 104 + draw.textlength(name, font=font)
        stop = 1096 - draw.textlength(amount, font=font)
        for x in range(int(start), int(stop), apart):
            draw.text((x, y), mark, font=font, fill="black")
    page = page.resize((width, width * 1000 // 1200), Image.Resampling.LANCZOS)
    if angled:  # The corners of a page photographed from its lower left.
        corners = (-96, -24, 0, 1000, 1200, 1024, 1262, 0)
        page = page.transform(page.size, Image.Transform.QUAD, corners, fillcolor="sienna")
    out = io.BytesIO()
    page.rotate(turn, expand=True).save(out, "JPEG", quality=85)
    return out.getvalue()


@pytest.mark.parametrize(("width", "turn"), [(1200, 0), (600, 0), (1200, 180), (1200, 90)])
def test_dotted_lines_small_photos_and_turned_photos(
    reader: MenuReader, width: int, turn: int
) -> None:
    draft = reader.read(read_photo(turn_upright(prepare(dotted_menu(width, turn)))))
    assert rows(draft) == [(cut, "nigiri", price, 2) for cut, price in DISHES.values()]


def test_dashed_lines_and_a_page_at_an_angle(reader: MenuReader) -> None:
    expected = [(cut, "nigiri", price, 2) for cut, price in DISHES.values()]
    for photo in (dotted_menu(mark="-", apart=30), dotted_menu(angled=True)):
        assert rows(reader.read(read_photo(prepare(photo)))) == expected


def test_marks_follow_the_slope_of_the_text(reader: MenuReader) -> None:
    items = reader.read(read_photo(prepare(dotted_menu(angled=True)))).items
    assert all(-0.04 < item.drop < -0.01 for item in items)  # It climbs to the right.
    for item, below in pairwise(items):
        # Under the first letters of one dish, and above those of the next.
        assert item.box[1] + item.box[3] < below.box[1] + abs(below.drop) + 0.01
    assert all(abs(item.drop) < 0.004 for item in reader.read(read_photo(dotted_menu())).items)


def test_a_mark_grows_with_a_description(reader: MenuReader) -> None:
    dish = SourceLine("Hotate 2 pc   7.50", 1, (0.1, 0.2, 0.8, 0.12), 0.08)
    note = SourceLine("seared with miso butter", 1, (0.1, 0.26, 0.4, 0.07), 0.04)
    item = reader.read([dish, note]).items[0]
    assert (item.box, item.drop) == (pytest.approx((0.1, 0.2, 0.8, 0.17)), pytest.approx(0.08))


def test_a_photo_is_turned_only_when_it_has_to(reader: MenuReader) -> None:
    upright = prepare(dotted_menu())
    assert turn_upright(upright) == upright
    assert turn_upright(b := prepare(dotted_menu(turn=270))) != b


def test_erasing_dotted_lines_leaves_other_photos_alone() -> None:
    photo = np.asarray(Image.open(SOURCES / "menu-photo.jpg").convert("RGB"))[:, :, ::-1].copy()
    assert np.array_equal(erase_leaders(photo), photo)


def test_chalkboard(reader: MenuReader) -> None:
    draft = reader.read(read_photo(prepare((SOURCES / "menu-board.jpg").read_bytes())))
    assert rows(draft) == [
        ("akami", "nigiri", 5, 1),
        ("chutoro", "nigiri", 7.5, 1),
        ("kampachi", "nigiri", 5.5, 1),
        ("aji", "nigiri", 4.5, 1),
        ("saba", "nigiri", 4, 1),
        ("ebi", "nigiri", 3.5, 1),
        ("a5-wagyu", "nigiri", 12, 1),
        ("negitoro", "handroll", 8, 1),
        ("unagi", "handroll", 7, 1),
        ("kani", "handroll", 9, 1),
    ]


def test_web_page(reader: MenuReader) -> None:
    title, lines = read_page((SOURCES / "menu-page.html").read_text())
    draft = reader.read(lines)
    assert title == "Tidewater Sushi, sample menu page"
    assert [(i.cut, i.price, i.pieces) for i in draft.items if i.keep] == [
        ("salmon", 7.5, 2),
        ("salmon-belly", 9, 2),
        ("akami", 11, 2),
        ("hamachi-belly", 10.5, 2),
        ("anago", 9.5, 2),
        ("amaebi", 12, 2),
        ("kampachi", 19, 5),
        ("tai", 18, 5),
        ("tako", 14, 4),
    ]
    everything = " ".join([i.source for i in draft.items] + draft.skipped)
    assert "never be read" not in everything and "Uni special" not in everything
    assert len(draft.tiers) == 1


def test_structured_data(reader: MenuReader) -> None:
    page = """<title>Menu</title><script type="application/ld+json">{"@type": "Restaurant",
    "hasMenu": {"@type": "Menu", "hasMenuSection": [{"@type": "MenuSection", "name": "Sashimi",
    "hasMenuItem": [{"@type": "MenuItem", "name": "Chutoro, 5 slices", "description": "Sea salt",
    "offers": {"@type": "Offer", "price": "28.00"}}]}]}}</script><p>Otoro $1</p>"""
    draft = reader.read(read_page(page)[1])
    assert rows(draft) == [("chutoro", "sashimi", 28, 5)]
    assert draft.items[0].ingredients == ["sea salt"]


@pytest.mark.parametrize(
    ("line", "expected"),
    [
        ("Otoro nigiri (2)  19.00", ("otoro", "nigiri", 19, 2)),
        ("SALMON BELLY ........ $8.5 / 2pc", ("salmon-belly", "nigiri", 8.5, 2)),
        ("Hamachi S7.00 ea", ("hamachi", "nigiri", 7, 1)),
        ("Uni, Hokkaido 1 pc 18", ("hokkaido-uni", "nigiri", 18, 1)),
        ("Ikura gunkan, two pieces, 9", ("ikura", "nigiri", 9, 2)),
        ("Saba x2 7", ("saba", "nigiri", 7, 2)),
        ("Toro sashimi 5 slices 32", ("otoro", "sashimi", 32, 5)),
        ("Negitoro temaki 8,50 each", ("negitoro", "handroll", 8.5, 1)),
        ("Kinmedal nigiri 1pc $11", ("kinmedai", "nigiri", 11, 1)),
        ("lka nigiri 1pc 3.50", ("ika", "nigiri", 3.5, 1)),
        ("Iorse Mackerel nigiri 1pc 6", ("aji", "nigiri", 6, 1)),
        ("IIokkaido Uni nigiri 1pc 12", ("hokkaido-uni", "nigiri", 12, 1)),
        ("Λnago nigiri 1pc   .7.50", ("anago", "nigiri", 7.5, 1)),
        ("Blue Mackerel nigiri 1pc - - 5", ("saba", "nigiri", 5, 1)),
        ("King Salmon 2 for 9", ("salmon", "nigiri", 9, 2)),
        ("Botan ebi (sweet shrimp) x2 ... 14.00", ("amaebi", "nigiri", 14, 2)),
    ],
)
def test_single_lines(reader: MenuReader, line: str, expected: tuple) -> None:
    assert rows(read(reader, line)) == [expected]


def test_two_price_columns(reader: MenuReader) -> None:
    draft = read(reader, "NIGIRI (2 pc) / SASHIMI (5 pc)\nAkami 9 / 16\nTai 8 / 15")
    assert rows(draft) == [
        ("akami", "nigiri", 9, 2),
        ("akami", "sashimi", 16, 5),
        ("tai", "nigiri", 8, 2),
        ("tai", "sashimi", 15, 5),
    ]


def test_columns_with_and_without_cents(reader: MenuReader) -> None:
    draft = read(reader, "Nigiri | Sashimi\nSalmon 3.50 | 9\nTuna 4 | 11")
    assert [i.price for i in draft.items] == [3.5, 9, 4, 11]


def test_table_header(reader: MenuReader) -> None:
    draft = read(reader, "Item  Nigiri (2pcs)  Sashimi (5pcs)\nHamachi  7.50  15.00")
    assert rows(draft) == [("hamachi", "nigiri", 7.5, 2), ("hamachi", "sashimi", 15, 5)]


def test_two_dishes_side_by_side(reader: MenuReader) -> None:
    draft = read(
        reader,
        "NIGIRI 2PC\nKing Salmon   13   Squid   16.5\n"
        "Hamachi   21   Amaebi   9\nSaba   4.5   Aji   8",
    )
    assert rows(draft) == [
        ("salmon", "nigiri", 13, 2),
        ("ika", "nigiri", 16.5, 2),
        ("hamachi", "nigiri", 21, 2),
        ("amaebi", "nigiri", 9, 2),
        ("saba", "nigiri", 4.5, 2),
        ("aji", "nigiri", 8, 2),
    ]


def test_several_fish_for_one_price(reader: MenuReader) -> None:
    draft = read(reader, "Ebi, salmon, yellowtail - $4 each\nSake / salmon 2 pc 7")
    assert rows(draft) == [
        ("ebi", "nigiri", 4, 1),
        ("salmon", "nigiri", 4, 1),
        ("hamachi", "nigiri", 4, 1),
        ("salmon", "nigiri", 7, 2),
    ]


def test_name_description_and_price_on_three_lines(reader: MenuReader) -> None:
    draft = read(
        reader,
        "NIGIRI 2 pc\nSalmon\nFresh from Norway, lightly cured\n6\nToro\nMarket price\nHotate\n"
        "Seared with miso butter\n7.5",
    )
    assert rows(draft) == [("salmon", "nigiri", 6, 2), ("hotate", "nigiri", 7.5, 2)]
    assert [i.preparation for i in draft.items] == ["cured", None, "torched"]
    assert "Market price" in draft.items[1].issues
    assert draft.skipped == []


def test_fish_under_other_headings_are_not_kept(reader: MenuReader) -> None:
    draft = read(
        reader,
        "COLD APPETIZERS\nTuna tataki 14\nNIGIRI\nEbi 1 pc 5\nLunch 11:30-2:30  Dinner 5-10",
    )
    assert rows(draft) == [("ebi", "nigiri", 5, 1)]
    assert "Listed under another kind of food" in draft.items[0].issues
    assert draft.skipped == ["Lunch 11:30-2:30  Dinner 5-10"]


@pytest.mark.parametrize("line", ["Otoro 1pc 12 / 2pc 22", "Otoro $12 (1 pc) / $22 (2 pc)"])
def test_two_sizes_of_one_dish(reader: MenuReader, line: str) -> None:
    draft = read(reader, line)
    assert rows(draft) == [("otoro", "nigiri", 12, 1), ("otoro", "nigiri", 22, 2)]
    assert [i.name for i in draft.items] == ["Otoro", "Otoro"]


def test_names_lose_list_numbers_and_stray_marks(reader: MenuReader) -> None:
    draft = read(reader, "1. Bluefin Tuna (Akami) $5.50 ea\n5. Kinmedai $9.00 ea, lightly torched")
    assert [i.name for i in draft.items] == ["Bluefin Tuna (Akami)", "Kinmedai, lightly torched"]


def test_other_currencies_are_not_kept(reader: MenuReader) -> None:
    item = read(reader, "Maguro €4,50").items[0]
    assert item.name == "Maguro"
    assert "The price is not in dollars" in item.issues
    assert not item.keep


def test_extras_and_package_prices_are_not_dishes(reader: MenuReader) -> None:
    draft = read(
        reader,
        "All You Can Eat\nAdults $32.95, Kids (under 10) $16.95\nOtoro 2 pc 19\nAdd quail egg +2\n"
        "Phone 555-0199",
    )
    assert rows(draft) == [("otoro", "nigiri", 19, 2)]
    assert [t.price for t in draft.tiers] == [32.95]
    assert draft.skipped == ["Add quail egg +2", "Phone 555-0199"]


def test_a_phone_number_alone_is_contact_detail(reader: MenuReader) -> None:
    assert read(reader, "Otoro 2 pc 19\nCall us 555-0199").skipped == ["Call us 555-0199"]


def test_price_on_the_next_line(reader: MenuReader) -> None:
    assert rows(read(reader, "Menu\nHotate, 2 pc\n$8.50\nEbi, 2 pc\n6")) == [
        ("hotate", "nigiri", 8.5, 2),
        ("ebi", "nigiri", 6, 2),
    ]


def test_doubts_are_shown_and_not_kept(reader: MenuReader) -> None:
    draft = read(
        reader,
        "Counter\nUni  MP\nChicken katsu 14\nDragon roll 8\nPhiladelphia roll 12\nSake 9\n"
        "NIGIRI 2 pc\nSake 6",
    )
    by_source = {i.source: i for i in draft.items}
    assert "Market price" in by_source["Uni  MP"].issues
    assert not by_source["Uni  MP"].keep
    assert not by_source["Chicken katsu 14"].keep
    assert "Philadelphia" in by_source["Philadelphia roll 12"].issues[0]
    assert not by_source["Sake 9"].keep
    assert by_source["Sake 6"].cut == "salmon"
    assert by_source["Sake 6"].issues == ["Sake can also be rice wine"]


def test_text_around_the_menu(reader: MenuReader) -> None:
    draft = read(
        reader,
        "Nami\nTamago 2 pc 5\nOpen Mon to Sat 5 pm to 10 pm\n20% gratuity for parties of 6\n"
        "Call 555 010 0000\n12 Bay Street\nDrinks\nHot sake 9\nAYCE 45 per person, 90 min",
    )
    assert rows(draft) == [("tamago", "nigiri", 5, 2)]
    assert len(draft.tiers) == 1
    assert len(draft.skipped) == 5


def test_bad_uploads() -> None:
    for data in (b"", b"GIF89a", b"not an image", b"\xff\xd8\xff\xe0broken"):
        with pytest.raises(UnreadableImage):
            prepare(data)


@pytest.mark.parametrize(
    ("read", "meant"),
    [
        ("Gold - 4o per person (1oo min)", "Gold - 40 per person (100 min)"),
        (
            "Everything inClassic plus A5wagyu (2 pes)",
            "Everything in Classic plus A5 wagyu (2 pcs)",
        ),
        ("Deluxe AYCE34.95", "Deluxe AYCE 34.95"),
        ("AYCESUSHI Silver", "AYCE SUSHI Silver"),
        ("McSushi Bar 2oz", "McSushi Bar 2oz"),
    ],
)
def test_lost_spaces_and_zeros_read_as_letters(read: str, meant: str) -> None:
    assert tidy(read) == meant
