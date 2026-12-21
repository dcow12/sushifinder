# Map provider decision

Checked against the providers' published documentation on 2026-12-21. The site
uses MapLibre with OpenFreeMap; the restaurant list remains usable if tiles fail.
No account, payment method or paid API was enabled for this sprint.

| Option | Setup and cost exposure | Decision |
| --- | --- | --- |
| MapLibre + OpenFreeMap | Public instance advertises free commercial use, no key or registration, and no map-view/request quota. No availability guarantee. | Selected for the current regional product. [Provider](https://openfreemap.org/), [integration guide](https://openfreemap.org/quick_start/) |
| OSM standard raster tiles | Ordinary interactive viewing is allowed with attribution, correct headers and caching. Bulk downloading and offline prefetch are prohibited; access can be withdrawn. | Permitted use is broader than the initial sprint note suggested. Avoid relying on donated infrastructure for unbounded growth. [Policy](https://operations.osmfoundation.org/policies/tiles/) |
| Mapbox GL JS with Mapbox services | Requires an account-associated access token. | Not enabled under the no-new-accounts constraint. Evaluate its current commercial plan if requirements change. [Guide](https://docs.mapbox.com/mapbox-gl-js/guides/) |
| Google Maps JavaScript API | Production setup requires an API key and billing-enabled project. A no-cost demo key is limited to prototyping. | Not enabled under the no-billing constraint. [Setup](https://developers.google.com/maps/documentation/javascript/get-api-key) |

MapLibre is the renderer, not the tile host; changing libraries alone does not
remove a provider's terms or costs. Our choice assumes the free public host
continues to operate. Future self-hosting would require a measured bandwidth and
storage budget, which this sprint did not establish.

OpenFreeMap's [terms](https://openfreemap.org/tos/), updated December 19, require
the integrating person to be at least 18 and legally able to enter the agreement;
this does not restrict the age of visitors viewing an embedded map. Keep this
owner confirmation outstanding before public release. The required map-data
credits are OpenMapTiles and OpenStreetMap; the site also credits OpenFreeMap.
No offline tile-download feature was implemented. Any future one needs a fresh
terms review; absence of a map-view quota does not authorize unrestricted bulk
collection.

The decision concerns map display only. Restaurant discovery and menu evidence
come from the separately attributed datasets described in `data/real/README.md`.
