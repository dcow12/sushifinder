from __future__ import annotations

from fastapi.testclient import TestClient


def get(client: TestClient, **params: str) -> dict:
    response = client.get("/api/search", params=params)
    assert response.status_code == 200
    return response.json()


def test_health(client: TestClient) -> None:
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["model"] == "gte-small"


def test_project_description_rows(client: TestClient) -> None:
    rows = {r["id"]: r for r in get(client, q="bluefin tuna")["results"]}
    assert rows["a-otoro-nigiri"]["perPiece"] == 8.5
    assert rows["a-otoro-nigiri"]["restaurant"]["distanceMi"] == 2.3
    assert rows["b-chutoro-nigiri"]["perPiece"] == 6
    assert rows["c-premium"]["tier"]["price"] == 65
    assert rows["c-premium"]["title"] == "Bluefin akami AYCE"


def test_unlimited_bluefin_sentence(client: TestClient) -> None:
    body = get(client, q="Find unlimited bluefin tuna within 20 miles for under $70.")
    assert body["filters"] == {
        "maxDistance": 20,
        "maxPiecePrice": None,
        "maxAycePrice": 70,
        "mode": "ayce",
        "style": None,
        "sort": "match",
    }
    assert [r["id"] for r in body["results"]] == ["c-premium", "k-weekend"]
    assert body["meaning"]["used"] is False


def test_packages_that_leave_it_out(client: TestClient) -> None:
    ruled_out = [e["tier"]["id"] for e in get(client, q="otoro ayce")["exclusions"]]
    assert "c-premium" in ruled_out
    assert "h-reserve" not in ruled_out


def test_descriptions_are_answered_by_meaning(client: TestClient) -> None:
    body = get(client, q="little orange balls that burst when you bite")
    assert body["meaning"]["used"]
    assert body["results"][0]["cut"]["id"] == "ikura"
    assert body["results"][0]["match"] == "meaning"
    assert body["results"][0]["reason"]


def test_meaning_respects_filters(client: TestClient) -> None:
    body = get(client, q="creamy ocean custard under $9", mi="6")
    assert body["results"]
    for r in body["results"]:
        assert r["restaurant"]["distanceMi"] <= 6
        if r["kind"] == "piece":
            assert r["perPiece"] <= 9


def test_constraints_narrow_a_named_craving(client: TestClient) -> None:
    cuts = {r["cut"]["id"] for r in get(client, q="shellfish, nothing raw")["results"]}
    assert cuts == {"ebi", "tako"}


def test_names_after_a_negation_are_left_out(client: TestClient) -> None:
    for query in ("no shellfish please", "creamy, but I'm allergic to shellfish"):
        body = get(client, q=query)
        assert "uni" in body["excluded"]
        assert body["results"]
        pieces = [r for r in body["results"] if r["kind"] == "piece"]
        assert all(r["cut"]["family"] != "shellfish" for r in pieces)


def test_names_no_menu_lists(client: TestClient) -> None:
    body = get(client, q="california roll")
    assert body["absent"] == ["California roll"]
    assert {r["match"] for r in body["results"]} <= {"related"}


def test_close_cousins_never_lead(client: TestClient) -> None:
    for sort in ("match", "price", "distance", "verified"):
        kinds = [r["match"] == "related" for r in get(client, q="otoro", sort=sort)["results"]]
        assert kinds[0] is False, sort
        assert kinds == sorted(kinds), sort


def test_best_match_follows_closeness(client: TestClient) -> None:
    body = get(client, q="something light and clean")
    pieces = [r["cut"]["id"] for r in body["results"] if r["kind"] == "piece"]
    order = [cut for cut in body["meaning"]["cuts"] if cut in pieces]
    assert list(dict.fromkeys(pieces)) == order


def test_aburi_means_torched(client: TestClient) -> None:
    cuts = get(client, q="aburi")["meaning"]["cuts"]
    assert "kinmedai" in cuts
    assert "akami" not in cuts


def test_not_cured_goes_by_the_menu_line(client: TestClient) -> None:
    # Mackerel is cured unless a menu says otherwise, so only its cousins are left.
    body = get(client, q="mackerel but not cured")
    assert body["meaning"]["understood"] == ["not cured"]
    assert "saba" not in {r["cut"]["id"] for r in body["results"]}
    # Sea bream is usually raw, and one menu cures it.
    every = {r["id"] for r in get(client, q="sea bream")["results"] if r["match"] == "direct"}
    kept = {
        r["id"] for r in get(client, q="sea bream, not cured")["results"] if r["match"] == "direct"
    }
    assert every - kept == {"i-tai-nigiri"}


def test_ayce_with_unknown_words_lists_packages(client: TestClient) -> None:
    results = get(client, q="ayce with no time limit")["results"]
    assert len(results) == 6
    assert get(client, q="vegan ayce")["results"] == []


def test_typing_mistakes(client: TestClient) -> None:
    assert get(client, q="ottoro")["results"][0]["cut"]["id"] == "otoro"
    assert get(client, q="salmn")["results"][0]["cut"]["id"] == "salmon"


def test_vegan_finds_nothing(client: TestClient) -> None:
    body = get(client, q="vegan")
    assert body["results"] == []
    assert body["meaning"]["understood"] == ["vegan"]


def test_off_topic(client: TestClient) -> None:
    body = get(client, q="pepperoni pizza")
    assert body["results"] == []
    assert body["meaning"]["offTopic"] is True


def test_empty_query_lists_everything(client: TestClient) -> None:
    assert len(get(client)["results"]) == 87


def test_sort_by_last_verified(client: TestClient) -> None:
    dates = [r["lastVerified"] for r in get(client, q="tuna", sort="verified")["results"]]
    assert dates == sorted(dates, reverse=True)


def test_long_queries_are_refused(client: TestClient) -> None:
    assert client.get("/api/search", params={"q": "x" * 201}).status_code == 422


def test_catalog(client: TestClient) -> None:
    body = client.get("/api/catalog").json()
    assert len(body["restaurants"]) == 12
    assert len(body["items"]) == 81
    assert body["ayceTiers"][0]["includes"][0] == {"cut": "salmon", "limit": None}


def test_quantity_words(client: TestClient) -> None:
    for word in ("UNLIMITED", "Bottomless", "endless"):
        for sort in ("match", "price", "distance"):
            rows = get(client, q=f"{word}, bluefin!", sort=sort)["results"]
            reserve = [r for r in rows if r["id"] == "h-reserve"]
            assert [[i["cut"] for i in r["inclusions"]] for r in reserve] == [["akami"]]
            assert all(r["match"] != "related" for r in rows)
        assert "h-reserve" not in {r["id"] for r in get(client, q=f"{word} otoro")["results"]}
    assert "e-all" in {r["id"] for r in get(client, q="bluefin AYCE")["results"]}
    assert not get(client, q="unlimited bluefin", mode="alacarte")["results"]


def test_strict_parser_and_regular_tiers(client, ontology):
    from sushifinder.query import QueryReader

    reader = QueryReader(ontology)
    assert reader.parse("Endless! bluefin").unlimited
    assert not reader.parse("unlimited time AYCE bluefin").unlimited
    assert not reader.parse("bluefin buffet").unlimited
    rows = {r["id"]: r for r in get(client, q="bluefin AYCE")["results"]}
    assert rows["h-reserve"]["inclusions"] == [
        {"cut": "akami", "limit": None},
        {"cut": "otoro", "limit": 2},
        {"cut": "chutoro", "limit": 4},
    ]
    assert not get(client, q="unlimited bluefin under $1")["results"]
    assert all(
        r["id"] != "h-reserve" for r in get(client, q="unlimited bluefin without akami")["results"]
    )
