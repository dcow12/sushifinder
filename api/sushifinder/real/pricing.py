"""Asks the C# service in pricing/ what a plate costs, when SUSHI_PRICING_URL is set.

It gets one request with the menu lines of every restaurant in reach. When it is down,
slow or answers something odd, the caller uses the same rules in order.py instead.
"""

from __future__ import annotations

import logging
import urllib.request
from http.client import HTTPException

from ..schemas import Model
from .models import PlaceCard, PlaceLine, PlacePackage
from .order import OrderItem, Quote, State, cheapest

log = logging.getLogger(__name__)

#: Seconds. It runs next to this service and answers in milliseconds.
TIMEOUT = 1.0


class PlateItem(Model):
    cut: str
    pieces: int


class MenuLine(Model):
    id: str
    cut: str
    style: str
    price: float | None
    pieces: int | None


class Restaurant(Model):
    id: str
    miles: float | None
    lines: list[MenuLine]


class PriceRequest(Model):
    plate: list[PlateItem]
    restaurants: list[Restaurant]


class PricedItem(Model):
    cut: str
    pieces: int
    state: State
    line: str | None
    orders: int | None
    cost: float | None


class PricedPlate(Model):
    restaurant: str
    items: list[PricedItem]
    total: float | None
    complete: bool


class PriceResponse(Model):
    quotes: list[PricedPlate]


class PricingService:
    def __init__(self, url: str, timeout: float = TIMEOUT) -> None:
        self._url = url.rstrip("/") + "/quotes"
        self._timeout = timeout
        # The service is on this machine or network, so a proxy for the web is not asked.
        self._open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open

    def quotes(
        self,
        want: dict[str, int],
        cards: dict[str, PlaceCard],
        lines: dict[str, list[PlaceLine]],
        packages: dict[str, list[PlacePackage]],
    ) -> list[Quote] | None:
        """The same answer as order.quotes_for. None when the service cannot give one."""
        body = PriceRequest(
            plate=[PlateItem(cut=cut, pieces=pieces) for cut, pieces in want.items()],
            restaurants=[
                Restaurant(
                    id=place,
                    miles=cards[place].distance_mi,
                    lines=[
                        MenuLine(id=r.id, cut=r.cut, style=r.style, price=r.price, pieces=r.pieces)
                        for r in rows
                    ],
                )
                for place, rows in lines.items()
            ],
        )
        try:
            answer = PriceResponse.model_validate_json(self._post(body.model_dump_json().encode()))
            # The service only knows ids. The rest of each card and line is added here.
            by_id = {row.id: row for rows in lines.values() for row in rows}
            return [
                Quote(
                    place=cards[plate.restaurant],
                    items=[
                        OrderItem(
                            cut=item.cut,
                            pieces=item.pieces,
                            state=item.state,
                            line=by_id[item.line] if item.line is not None else None,
                            orders=item.orders,
                            cost=item.cost,
                        )
                        for item in plate.items
                    ],
                    total=plate.total,
                    complete=plate.complete,
                    package=cheapest(packages.get(plate.restaurant, [])),
                )
                for plate in answer.quotes
            ]
        # Down or slow, not HTTP, not the expected JSON, or an id that was never sent.
        except (OSError, HTTPException, ValueError, KeyError) as error:
            log.warning("The pricing service gave no answer, so Python prices this: %r", error)
            return None

    def _post(self, body: bytes) -> bytes:
        request = urllib.request.Request(
            self._url, data=body, headers={"Content-Type": "application/json"}
        )
        with self._open(request, timeout=self._timeout) as response:
            return response.read()
