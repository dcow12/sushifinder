from __future__ import annotations

import numpy as np

from sushifinder.config import REPO_DIR
from sushifinder.geo import haversine_miles
from sushifinder.store import Store


def test_seeding_happens_once(store: Store) -> None:
    assert len(store.items()) == 81
    assert store.seed(REPO_DIR / "data") is False
    assert len(store.items()) == 81
    assert len(store.tiers()) == 6


def test_distance_search_matches_the_listed_distances(store: Store) -> None:
    origin = store.origin()
    everything = store.restaurants_near(origin.lat, origin.lng, None)
    assert {r.id: r.distance_mi for r in everything} | {"a": 2.3, "b": 4.1, "c": 5.2} == {
        r.id: r.distance_mi for r in everything
    }
    near = store.restaurants_near(origin.lat, origin.lng, 5.2)
    assert [r.id for r in near] == ["d", "a", "b", "c"]
    assert store.restaurants_near(origin.lat, origin.lng, 1) == []


def test_distance_search_around_another_point(store: Store) -> None:
    target = next(r for r in store.restaurants_near(0, 0, None) if r.id == "l")
    near = store.restaurants_near(target.lat, target.lng, 12)
    assert near[0].id == "l"
    assert near[0].distance_mi == 0
    for r in near:
        assert haversine_miles(target.lat, target.lng, r.lat, r.lng) <= 12.05


def test_item_filters(store: Store) -> None:
    items = store.items(cuts=["otoro"], style="nigiri", max_piece_price=9)
    assert {i.id for i in items} == {"a-otoro-nigiri", "h-otoro-nigiri", "k-otoro-nigiri"}
    assert store.items(cuts=[]) == []


def test_nearest_vectors(store: Store) -> None:
    def unit(index: int) -> np.ndarray:
        vector = np.zeros(384, dtype=np.float32)
        vector[index] = 1
        return vector

    for index, cut in enumerate(["otoro", "uni", "tamago"]):
        store.save_cut_vector("test", cut, f"hash-{cut}", unit(index))
    store.save_cut_vector("another-model", "ikura", "h", unit(1))
    query = (0.8 * unit(1) + 0.6 * unit(0)).astype(np.float32)
    found = store.nearest_cuts("test", query, 2)
    assert [cut for cut, _ in found] == ["uni", "otoro"]
    assert np.allclose([score for _, score in found], [0.8, 0.6], atol=1e-5)

    store.save_cut_vector("test", "uni", "changed", unit(5))
    assert store.cut_hashes("test")["uni"] == "changed"
    assert store.nearest_cuts("test", query, 1)[0][0] == "otoro"
