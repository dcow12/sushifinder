# Real restaurants

Everything in this folder is about real places in Virginia, Maryland and Washington, D.C. The invented samples live one folder up and are never mixed in.

| File | What it holds |
| --- | --- |
| `places.jsonl` | One restaurant per line. `sources` names each record it was built from, with its license, when the source last touched it and when we last read it. `facts` says which source each fact came from. |
| `coverage.json` | Counts by state, county and city, the counties with none, and how much the sources overlap. Definitions are in the file. |
| `review.json` | What a person should decide: possible duplicates, doubtful names, places that may have closed. |
| `centers.json` | Centers of ZIP codes and towns, from the Census Gazetteer (public domain). |

Refresh it with `python -m sushifinder.discovery`, see `api/sushifinder/discovery`.

## Licenses

| Source | License | What that asks of us |
| --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | ODbL 1.0 | Credit "© OpenStreetMap contributors". This list is a derived database, so whoever publishes it must offer it under the ODbL too. |
| [Overture Maps places](https://docs.overturemaps.org/attribution/) | CDLA Permissive 2.0, some records Apache 2.0 or CC0 | Keep the license text with the data. |
| [D.C. Basic Business Licenses](https://opendata.dc.gov/datasets/basic-business-licenses) | CC BY 4.0 | Credit the D.C. government. |

A field that no source gives stays empty. Ratings are empty on purpose: Google and Yelp only allow them through paid or restricted APIs.
