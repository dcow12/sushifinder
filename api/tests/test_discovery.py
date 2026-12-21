"""The restaurant import, on records made up for these tests."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

import pytest

from sushifinder.config import REPO_DIR
from sushifinder.discovery.build import Place, ReviewItem, build
from sushifinder.discovery.classify import classify, kind_of
from sushifinder.discovery.decisions import Decided, Decisions, collect
from sushifinder.discovery.gazetteer import centers
from sushifinder.discovery.match import compare, group, name_score, street_key
from sushifinder.discovery.records import (
    Record,
    clean_city,
    clean_phone,
    clean_street,
    clean_website,
)
from sushifinder.discovery.regions import Regions
from sushifinder.discovery.sources import dc_licenses, osm, overture
from sushifinder.real.desk import Desk
from sushifinder.store import open_store

TODAY = date(2026, 12, 21)


def square(geoid: str, name: str, state: str, west: float, south: float, size: float = 1.0) -> dict:
    east, north = west + size, south + size
    ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
    return {
        "properties": {"GEOID": geoid, "NAME": name, "STATE": state},
        "geometry": {"type": "Polygon", "coordinates": [ring]},
    }


def with_hole(outer: dict, inner: dict) -> dict:
    outer["geometry"]["coordinates"].append(inner["geometry"]["coordinates"][0])
    return outer


CITY = square("51600", "Test city", "51", -77.6, 38.4, 0.2)
REGIONS = Regions(
    [
        with_hole(square("51059", "Test County", "51", -78, 38), CITY),
        CITY,
        square("11001", "District of Columbia", "11", -77, 38),
        square("24001", "Empty County", "24", -79, 39),
    ]
)


def record(name: str = "Umi Sushi", source: str = "osm", **given) -> Record:
    base = {"id": f"{source}-{name}", "lat": 38.2, "lng": -77.8, "status": "open"}
    if source == "overture":
        base |= {"confidence": 0.9, "categories": ["sushi_restaurant"]}
    return Record(**{"source": source, "name": name, **base, **given})  # type: ignore[arg-type]


def run(*records: Record, licenses=(), previous=(), decided=()):
    return build(records, list(licenses), REGIONS, TODAY, previous, Decisions(list(decided)))


def test_a_city_inside_a_county_is_its_own_region() -> None:
    assert REGIONS.county_at(38.5, -77.5).name == "Test city"
    assert REGIONS.county_at(38.2, -77.8).name == "Test County"
    assert REGIONS.county_at(41, -77.5) is None


@pytest.mark.parametrize(
    ("name", "categories", "level"),
    [
        ("Umi Sushi", [], "sushi"),
        ("Tachibana", ["sushi_restaurant"], "sushi"),
        ("Sakura", ["japanese", "restaurant"], "japanese"),
        ("Poke Sushi Bowl", ["poke_restaurant"], "japanese"),
        ("Pho 75", ["vietnamese_restaurant"], None),
        ("Moto Sushi Cycles", ["restaurant"], None),
        ("Failed Restaurant", ["sushi_restaurant"], None),
        ("Sakura Massage", ["massage_therapy"], None),
        ("Lotus Fusion", ["asian_fusion_restaurant"], None),
    ],
)
def test_sushi_is_only_claimed_when_a_source_says_so(name, categories, level) -> None:
    assert classify(record(name, categories=categories)).level == level


def test_a_name_that_disagrees_with_its_category_goes_to_a_person() -> None:
    result = run(record("Hayashi Sushi", categories=["contractor"]))
    assert result.places == []
    assert [i.kind for i in result.review] == ["doubt"]


def test_kinds_come_from_words_not_guesses() -> None:
    assert kind_of(["Kura Revolving Sushi Bar"], set()) == "Revolving sushi"
    assert kind_of(["SNOWFOX Sushi"], {"sushi_restaurant"}) == "Counter in a store"
    assert kind_of(["Sushi Taro"], {"sushi_restaurant"}) is None


def test_names_match_without_the_words_every_sushi_place_uses() -> None:
    assert name_score("Kaz Sushi Bistro", "KAZ") > 0.9
    assert name_score("Umi Sushi", "Yama Sushi") < 0.8
    assert street_key("1915 I Street NW, Suite 2") == street_key("1915 I St NW")
    assert street_key("Tysons Corner") is None


def test_sources_that_know_the_same_place_are_merged() -> None:
    a = record(hours="Mo-Su 11:00-22:00", street="10 Main Street")
    b = record("UMI Sushi & Grill", "overture", lat=38.2003, phone="+17035550100")
    result = run(a, b)
    (place,) = result.places
    assert place.name == "Umi Sushi"
    assert place.phone == "+17035550100"
    assert place.facts["phone"] == "overture" and place.facts["hours"] == "osm"
    assert [s.source for s in place.sources] == ["osm", "overture"]
    assert result.coverage["overlap"]["both"] == 1


def test_two_branches_of_a_chain_stay_apart() -> None:
    groups, _ = group([record(id="1"), record(id="2", lat=38.25)])
    assert len(groups) == 2


def test_a_near_miss_is_reported_and_not_merged() -> None:
    a, b = record("Hiro", street="5 Oak Rd"), record("Toro", street="5 Oak Road", id="x")
    assert compare(a, b) == (False, "Same address, different name")


def said(item: ReviewItem, decision: str) -> Decided:
    return Decided(
        id=item.id, kind=item.kind, decision=decision, records=item.records, names=item.names
    )


def test_a_person_can_join_two_places_or_keep_them_apart() -> None:
    pair = (
        record("Hiro Sushi", street="5 Oak Rd"),
        record("Hiro Sushi", source="overture", street="5 Oak Rd"),
        record("Toro Sushi", source="overture", street="5 Oak Road"),
    )
    first = run(*pair)
    [item] = [i for i in first.review if i.kind == "duplicate"]
    joined = run(*pair, previous=first.places, decided=[said(item, "approved")])
    assert [p.name for p in joined.places] == ["Hiro Sushi"]
    assert len(joined.places[0].sources) == 3
    assert not [i for i in joined.review if i.kind == "duplicate"]
    # And again, when the list it starts from is already joined.
    again = run(*pair, previous=joined.places, decided=[said(item, "approved")])
    assert [p.id for p in again.places] == [p.id for p in joined.places]
    apart = run(*pair, previous=first.places, decided=[said(item, "rejected")])
    assert len(apart.places) == 2
    assert not [i for i in apart.review if i.kind == "duplicate"]


def test_a_person_settles_doubtful_names_and_closures() -> None:
    doubtful = record("Hayashi Sushi", categories=["contractor"])
    [item] = run(doubtful).review
    yes = run(doubtful, decided=[said(item, "approved")])
    assert (yes.places[0].level, yes.review) == ("sushi", [])
    assert yes.places[0].evidence == ["A person confirmed it serves sushi"]
    no = run(doubtful, previous=yes.places, decided=[said(item, "rejected")])
    assert (no.places, no.review) == ([], [])

    weak = record(source="overture", status="unknown", confidence=0.2)
    [item] = run(weak).review
    assert run(weak, decided=[said(item, "approved")]).places[0].status == "closed"
    still = run(weak, decided=[said(item, "rejected")])
    assert (still.places[0].status, still.review) == ("open", [])


def test_an_address_from_elsewhere_goes_to_a_person() -> None:
    centers = {"towns": [["Fairfax", "VA", 38.2, -77.8]]}

    def listed(**given):
        records = [record(**given)]
        return build(records, [], REGIONS, TODAY, [], Decisions(), centers)

    far = listed(city="San Francisco", postcode="22203", phone="+14155550100")
    assert (far.places, [i.kind for i in far.review]) == ([], ["doubt"])
    assert not listed(city="Fairfax", postcode="33908").places
    # A phone kept from another state is common, and so is a village no list has.
    assert listed(city="Fairfax", phone="+14155550100").places
    assert listed(city="Nowhere", phone="+17035550100").places


def test_clicks_are_kept_in_the_file(tmp_path: Path) -> None:
    [item] = run(record(source="overture", status="unknown", confidence=0.2)).review
    (tmp_path / "review.json").write_text(json.dumps([item.model_dump(by_alias=True)]))
    with open_store(str(tmp_path / "a.db")) as store:
        store.migrate()
        assert collect(tmp_path, store) == []
        Desk(store, tmp_path).settle(item.id, "approved")
        [kept] = collect(tmp_path, store)
    assert (kept.decision, kept.records) == ("approved", item.records)


def test_closed_and_disputed_places() -> None:
    gone = run(record(source="overture", status="closed")).places[0]
    assert gone.status == "closed"
    disputed = run(record(), record(source="overture", status="closed"))
    assert disputed.places[0].status == "unsure"
    assert "status" in {i.kind for i in disputed.review}
    weak = run(record(source="overture", status="unknown", confidence=0.2)).places[0]
    assert weak.status == "unsure"


def test_ids_and_first_seen_survive_a_refresh() -> None:
    before = run(record()).places[0].model_copy(update={"first_seen": "2026-01-01"})
    after = run(record("Umi Sushi and Bar", id="osm-Umi Sushi"), previous=[before]).places[0]
    assert (after.id, after.first_seen) == (before.id, "2026-01-01")


def test_a_place_that_vanishes_is_doubted_before_it_is_closed() -> None:
    seen = run(record()).places[0]
    recent = seen.model_copy(update={"last_checked": "2026-12-01"})
    old = seen.model_copy(update={"last_checked": "2026-06-01"})
    assert run(previous=[recent]).places[0].status == "unsure"
    assert run(previous=[old]).places[0].status == "closed"


def test_a_license_counts_for_the_place_only_under_its_name() -> None:
    rows = [
        {
            "CUSTOMERNUMBER": "1",
            "ENTITYTRADENAME": "UMI SUSHI",
            "PREMISEADDRESS": "10 MAIN ST NW, WASHINGTON, DC",
            "LICENSESTATUS": "Cancelled",
            "LICENSEENDDATE": 1_600_000_000_000,
        }
    ]
    place = record(lng=-76.5, street="10 Main Street NW")
    lapsed = run(place, licenses=dc_licenses.parse(rows)).places[0]
    assert lapsed.status == "unsure"
    grocer = {**rows[0], "CUSTOMERNUMBER": "2", "ENTITYTRADENAME": "GROCER"}
    rows.append({**grocer, "LICENSESTATUS": "Active"})
    around = run(place, licenses=dc_licenses.parse(rows)).places[0]
    assert around.status == "open"
    assert around.evidence[-1] == "A D.C. food license is active at this address"


def test_coverage_names_the_counties_with_nothing() -> None:
    result = run(record(), record("Far Away Sushi", lat=45))
    empty = [c["name"] for c in result.coverage["counties"] if not c["sushi"]]
    assert empty == ["District of Columbia", "Empty County", "Test city"]
    assert result.coverage["leftOut"]["Outside Virginia, Maryland and D.C."] == 1


def test_contact_details_are_cleaned() -> None:
    assert clean_phone("(703) 555-0100") == "+17035550100"
    assert clean_phone("+963 969 919 004") is None
    assert clean_website("umi.example.com/?utm_source=x&a=1") == "https://umi.example.com/?a=1"
    assert clean_website("https://www.yelp.com/biz/umi") is None
    assert clean_website("http://https//broken") is None
    full = "1025 North Fillmore Street, Arlington, VA 22201"
    assert clean_street(full) == "1025 North Fillmore Street"
    assert clean_street("10 Main St, Suite 4") == "10 Main St, Suite 4"
    assert clean_city("SILVER SPRING, MD") == "Silver Spring"


def test_openstreetmap_tags_become_a_record() -> None:
    tags = {
        "name": "Umi",
        "amenity": "restaurant",
        "cuisine": "sushi;ramen",
        "addr:housenumber": "10",
        "addr:street": "Main Street",
        "addr:unit": "4",
        "takeaway": "yes",
        "check_date": "2026-11-02",
    }
    way = {"id": "way/1", "tags": tags, "timestamp": "2025-01-01 10:00:00+00:00", "nodes": [1, 2]}
    (placed,) = osm.place_ways([way], {1: (38.0, -77.0), 2: (38.2, -77.2)})
    found = osm.to_record(placed)
    assert (found.lat, found.lng) == (38.1, -77.1)
    assert (found.street, found.updated, found.takeout) == (
        "10 Main Street, #4",
        "2026-11-02",
        True,
    )
    assert osm.wanted(tags)
    assert not osm.wanted({"name": "Sushi Lane", "highway": "residential"})


def test_overture_rows_need_an_open_license_and_a_state_we_cover() -> None:
    row = {
        "id": "x",
        "name": "Umi",
        "lat": 38.2,
        "lng": -77.8,
        "confidence": 0.91,
        "addresses": [{"region": "US-VA", "locality": "FAIRFAX", "postcode": "22030-1234"}],
        "taxonomy": {"primary": "sushi_restaurant", "alternates": ["bar"]},
        "operating_status": "open",
        "sources": [
            {"property": "", "license": "Apache-2.0", "update_time": "2026-10-01T00:00:00Z"}
        ],
    }
    found = overture.to_record(json.loads(json.dumps(row)))
    assert (found.city, found.postcode, found.updated) == ("Fairfax", "22030", "2026-10-01")
    assert "bar" not in found.categories
    assert overture.to_record({**row, "sources": [{"property": "", "license": "Closed"}]}) is None
    assert overture.to_record({**row, "addresses": [{"region": "US-WV"}]}) is None


def test_centers_keep_only_this_region() -> None:
    zips = [
        {"GEOID": "22030", "INTPTLAT": "38.2", "INTPTLONG": "-77.8"},
        {"GEOID": "10001", "INTPTLAT": "40.7", "INTPTLONG": "-74.0"},
    ]
    towns = [{"NAME": "Tysons CDP", "USPS": "VA", "INTPTLAT": "38.9", "INTPTLONG": "-77.2"}]
    found = centers(zips, towns, REGIONS)
    assert list(found["zips"]) == ["22030"]
    assert found["towns"] == [["Tysons", "VA", 38.9, -77.2]]


# The files in the repository.


def test_the_committed_list_is_sound() -> None:
    folder = REPO_DIR / "data" / "real"
    with (folder / "places.jsonl").open(encoding="utf-8") as lines:
        places = [Place.model_validate_json(line) for line in lines]
    coverage = json.loads((folder / "coverage.json").read_text(encoding="utf-8"))
    assert len({p.id for p in places}) == len(places) > 1000
    records = [(s.source, s.record) for p in places for s in p.sources if s.source != "dc-bbl"]
    assert len(set(records)) == len(records)
    for place in places:
        assert place.state in ("VA", "MD", "DC") and place.sources and place.evidence
        assert all(s.license and s.checked for s in place.sources)
        given = place.model_dump(exclude_none=True)
        for fact in ("street", "city", "phone", "website", "hours", "postcode"):
            assert (fact in given) == (fact in place.facts), (place.id, fact)
    listed = [p for p in places if p.status == "open" and p.level == "sushi"]
    assert coverage["totals"]["sushi"] == len(listed)
    assert sum(c["sushi"] for c in coverage["counties"]) == len(listed)
    assert len(coverage["counties"]) == 158
