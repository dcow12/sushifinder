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
| `formats.jsonl` | How a restaurant sells sushi: all you can eat, by the piece, by the plate. Also corrected web addresses, likely duplicates and doubts. Researched one restaurant at a time and joined to the places when the data is loaded, so neither import overwrites it. |
| `runs.json` | The last runs of the menu reader, once there is one. |
| `centers.json` | Centers of ZIP codes and towns, from the Census Gazetteer (public domain). |

Refresh the places with `python -m sushifinder.discovery` and the menus with `python -m sushifinder.menus`. Before committing menus, run `python -m sushifinder.menus.check`. It lists the changes since the last commit and fails when an import looks broken, such as a tenth of the menus gone at once. Menus are facts read from restaurants' own sites. No photos, logos or page copies are kept here.

## How restaurants sell sushi

All you can eat and by the piece are two separate claims in `formats.jsonl`. A page that proves one says nothing about the other. Each claim holds the words of the page, its address and the day it was read, plus any limit such as dine-in only or Sunday brunch.

- **All you can eat** needs a page that says so, or a buffet at one price per person that includes sushi. A name, a review or another branch is not proof.
- **By the piece** needs nigiri or sashimi with its own price, or the words "à la carte" for sushi. Rolls alone do not count.
- The page has to belong to that branch, shown by its address or phone number.
- `source` is `ordering` for the restaurant's online ordering page that its own site links to, and `social` for its own social media page, read without signing in. Both are read only where robots.txt and the platform's terms allow it.
- `source` is `press` when the restaurant's own site cannot be read and local news or a city guide says it. Press is not the restaurant's own word, and never overrides its own page.
- A claim that is missing is not known. `suspended` means the restaurant says it stopped for now.

`site` corrects a web address. Without a `url`, the old address is no longer the restaurant's and no other was found. `sameAs` and `doubt` go to `review.json`. Nothing is deleted.

Most restaurants have no confirmed claim yet. `python -m sushifinder.real.audit` prints the counts.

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

## AYCE evidence review

From the repository root, with the API installed locally, regenerate the queue safely.

```sh
api/.venv/bin/python -m sushifinder.real.audit --review --as-of 2026-12-25 > data/real/ayce-review.tmp && mv data/real/ayce-review.tmp data/real/ayce-review.json
```

Omit `--review` for the usual inventory. Use `--folder` to check a staging import.
Exit 0 allows unresolved evidence, 1 indicates integrity errors and 2 means
unreadable input or bad arguments. Only replace the snapshot after success.

Each active open sushi branch appears at most once. Counts by reason overlap.
Evidence paths start at the restaurant object. A null axis means no evidence.
Missing axes are checked independently, including on plate-only listings.
Opposing claims with uncertain scope or dates require review. A check date
alone does not establish when an offer ended. Inactive anomalies are separate.

Real package `includes` records membership only. Optional `allowances` uses
included cut IDs as keys, for example
`{"salmon":{"state":"unlimited","excerpt":"Unlimited salmon"}}`.
A capped entry requires a positive integer `limit` for the whole meal per person.
Use the package URL, text and dates for provenance. Never infer unlimited
service from a missing cap, serving size or time limit. Verify the exact branch
and service restrictions before changing a claim.
