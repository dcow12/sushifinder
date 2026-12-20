"""Distances on a sphere."""

from __future__ import annotations

import math

EARTH_RADIUS_MI = 3958.7613
MILES_PER_DEGREE = math.radians(1) * EARTH_RADIUS_MI
METERS_PER_MILE = 1609.344


def haversine_miles(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    d_lat, d_lng = math.radians(lat2 - lat1), math.radians(lng2 - lng1)
    h = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lng / 2) ** 2
    )
    return 2 * EARTH_RADIUS_MI * math.asin(math.sqrt(h))


def bounding_box(lat: float, lng: float, miles: float) -> tuple[float, float, float, float]:
    """South, north, west, east. Slightly larger than the circle it holds."""
    d_lat = miles / MILES_PER_DEGREE * 1.001
    d_lng = d_lat / max(0.01, math.cos(math.radians(min(89.0, abs(lat) + d_lat))))
    return lat - d_lat, lat + d_lat, lng - d_lng, lng + d_lng
