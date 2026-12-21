# Real restaurants

Everything in this folder is about real places in Virginia, Maryland and Washington, D.C. The invented samples live one folder up and are never mixed in.

| File | What it holds |
| --- | --- |
| `places.jsonl` | One restaurant per line. `sources` names each record it was built from, with its license, when the source last touched it and when we last read it. `facts` says which source each fact came from. |
| `coverage.json` | Counts by state, county and city, the counties with none, and how much the sources overlap. Definitions are in the file. |
| `review.json` | What a person should decide: possible duplicates, doubtful names, places that may have closed. |
| `menus.jsonl` | One entry per restaurant whose site was visited: how that went, the dishes and AYCE offers that were recognized, each with the menu's own words, its page and the day it was read. |
| `prices.jsonl` | One row per dish and day it was read. A day without a row was not checked. |
| `menu-review.json` | Menu lines the reader was not sure of. They are not published. |
| `menu-decisions.json` | What a person said about such lines on the admin page. Those given a style are published by the next menu import, marked as checked. A decided line leaves the admin page after that import, so take a decision back by deleting it from this file. |
| `runs.json` | The last runs of the menu reader, once there is one. |
| `centers.json` | Centers of ZIP codes and towns, from the Census Gazetteer (public domain). |

Refresh the places with `python -m sushifinder.discovery` and the menus with `python -m sushifinder.menus`. Menus are facts read from restaurants' own sites. No photos, logos or page copies are kept here.

## Licenses

| Source | License | What that asks of us |
| --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | ODbL 1.0 | Credit "© OpenStreetMap contributors". This list is a derived database, so whoever publishes it must offer it under the ODbL too. |
| [Overture Maps places](https://docs.overturemaps.org/attribution/) | CDLA Permissive 2.0, some records Apache 2.0 or CC0 | Keep the license text with the data. |
| [D.C. Basic Business Licenses](https://opendata.dc.gov/datasets/basic-business-licenses) | CC BY 4.0 | Credit the D.C. government. |

A field that no source gives stays empty. Ratings are empty on purpose: Google and Yelp only allow them through paid or restricted APIs.

## Check an import

Run `python -m sushifinder.real.audit` from `api/` after either import. It reads
only the local JSONL files, makes no requests and changes nothing. JSON output
includes count definitions and file consistency errors; exit status is nonzero
when errors occur. Use `--folder /path/to/import` to check a staged import.

It checks restaurant and menu references, duplicate identifiers and price
observations, source attribution, dates, prices, piece counts, menu evidence and
same-day price snapshots. Historical items may have left the latest menu.
Serving variants and distinct source lines are counted separately: one source
line offering nigiri or sashimi can produce two entries. Passing this check
does not verify a restaurant, a menu, permission to collect it, or coverage.

Menu entries and price observations use the fetch date of their own source page,
not the homepage's date or the day an offline parser runs. New raw-cache metadata
persists `fetchedOn`; legacy cache records fall back to their metadata file date.
Copying or touching new cache metadata does not renew its observation date.
