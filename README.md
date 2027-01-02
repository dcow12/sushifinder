# SushiFinder

Search sushi by craving: type "bluefin fatty tuna" or "unlimited bluefin within 20 miles for under $70" and compare one piece with one piece.

![SushiFinder home page with the search field and a drawn piece of otoro nigiri](docs/home.png)

> **Two sets of data, never mixed.** Search, order pricing, comparison, coverage and what's new cover real restaurants in Virginia, Maryland and Washington, D.C. So do the AYCE tools. The menu reader still runs on invented menus, from "Sushi Restaurant A" to "L", and so do the pages under `/demo`. A strip on every page says which one you are looking at.

## Real restaurants

| Feature | What it does | Where |
| --- | --- | --- |
| Restaurant list | Merges OpenStreetMap, Overture Maps and D.C. business licenses. Each fact names its source, license and last check. Counts are in `data/real/coverage.json`. | `api/sushifinder/discovery`, `data/real` |
| Ways of ordering | AYCE, by the piece or both, for restaurants where a page confirms it, with the words, the link and the day. Everything else says it is not confirmed. | `data/real/formats.jsonl`, `api/sushifinder/real/formats.py`, `src/lib/ordering.ts` |
| Craving search | A restaurant matches only when its own menu names the fish. Sushi places whose menu nobody has read are listed apart. Understands towns, counties, areas, ZIP codes and "both X and Y". | `api/sushifinder/real`, `src/components/places` |
| Map and list | Clustered markers that follow the list, search in the visible area, and links to share that never hold where you are. | `src/components/places/place-map.tsx` |
| Menus | Reads restaurants' own sites, within robots.txt and their terms, a few pages at a time. PDFs and pages that need a browser work too. Lines it is not sure of wait for a person. | `api/sushifinder/menus` |
| Scheduled menu checks | Every week GitHub Actions reads a fifth of the menus again that could be read before, asks sites once more that failed for now, and opens a pull request with what changed. Sites that refused are left alone. An import that lost too much is refused, nothing goes to main without a person, and no site is read while an update waits. | `.github/workflows/menus.yml`, `api/sushifinder/menus/check.py` |
| Offline Java audit | Checks serving prices, explicit piece counts, AYCE allowances and same-day price history without changing data or fetching pages. Unknowns stay explicit. | [Java audit guide](java-audit/README.md) |
| Build your omakase | Fill a plate, then add it up at one named restaurant, or see where all you can eat has it. A fish on the menu is not taken as proof that the set price covers it. | `api/sushifinder/real/ayce.py`, `src/lib/omakase.ts`, `src/components/omakase` |
| Price an order | The same order at every restaurant in reach. A price without a number of pieces is shown but never added up. | `pricing`, `api/sushifinder/real/order.py`, `src/components/order` |
| Taste profile | Love or pass on fish and get explained picks from real menus, with budget and area limits. Preferences stay in the browser. | `src/components/taste`, `src/lib/taste.ts` |
| Rare finds | Real menus naming uncommon cuts, with serving prices, source dates and season notes. The historical sightings tracker remains a demo. | `src/components/rare/on-menus.tsx`, `/demo/rare` |
| Exact craving | One fish, how it is served, a budget and a distance. Near misses stay in, with what is off about each. | `api/sushifinder/real/crave.py`, `src/components/crave` |
| Alerts | A craving, a price limit and an area. When menus are read again, new dishes and lower prices show up as finds. | `api/sushifinder/real/watch.py`, `src/components/watch` |
| Set prices next to an order | Real all-you-can-eat prices in the same area, held against the cheapest full quote. | `api/sushifinder/real/order.py` |
| AYCE or à la carte | A real set price next to the same order by the piece: on the restaurant's own menu when it prints piece prices, else on the nearest menu that does, by name. Missing prices stay missing, and it never says the set price covers a fish unless the menu does. | `api/sushifinder/real/worth.py`, `src/lib/worth.ts`, `src/components/ayce/real-calculator.tsx` |
| AYCE optimizer | How many pieces of the fish you like it takes to pay off each real set price, filtered by meal, day, budget and distance. Each count names the menu whose prices it uses, and set prices that do not fit say why. | `src/lib/payoff.ts`, `src/components/ayce/real-optimizer.tsx` |
| Compare | Up to four restaurants you kept, side by side, by the piece. | `src/components/compare` |
| What's new | Rare cuts on menus now, and price changes, new dishes and new places since the first import. | `api/sushifinder/real/feed.py` |
| Reports | Visitors can report prices, closures and mistakes. Nothing shows before a person approves it. | `api/sushifinder/real/desk.py` |
| Admin | Coverage, menu failures, missing facts, costs and the review queues. Closed unless `SUSHI_ADMIN_SECRET` is set. The next import acts on decisions about duplicates, closures and doubtful names. | `api/sushifinder/routes/admin.py`, `src/components/admin` |

Real menus were read by software and not checked by a person, and every page that shows one says so.

## On sample menus

| Feature | What it does | Where |
| --- | --- | --- |
| Craving search | A hand-written map links names, cuts and species, so "fatty tuna", "toro" and "otoro" find each other. "No shellfish" leaves cuts out, a slip like "ottoro" is still read as otoro, and 大トロ finds it too. | `src/lib/parse-query.ts`, `data/ontology.json` |
| Sentence queries | Distances, prices, ranges ("$4-6"), styles and AYCE words become visible filters you can remove. | `src/lib/parse-query.ts` |
| Filters that show what is there | Each slider carries one rice grain per menu line, so you see what a limit would cost you. Every option has its count. | `src/lib/facets.ts`, `src/components/search/grains.tsx` |
| Search by meaning | Words the map does not know ("creamy but not briny") are matched by a local embedding model against a description of each cut. Off-topic queries find nothing. | `api/sushifinder/semantic.py`, `facets.py` |
| Price per piece | Orders are divided down to one piece before they are compared. | `src/lib/search.ts` |
| AYCE coverage | Shows whether a package includes the cut, its piece limit, and which packages leave it out. | `src/lib/search.ts` |
| Sample AYCE calculator | Compares a planned order with every package at a restaurant, including caps, excluded cuts and break-even. No real menu states those yet, so this one stays at `/demo/ayce`. | `src/lib/ayce.ts` |
| Sample AYCE optimizer | At `/demo/ayce/optimizer`. Builds the most valuable plate each package allows for your appetite, then ranks packages by what you gain. Shows the piece that pays it off and why others are ruled out. | `src/lib/optimizer.ts` |
| Menu citations | Every result shows the menu line behind it and when it was last checked. | `data/sample-menus.json` |
| Sightings demo | Tracks invented earlier sightings of Hokkaido uni, kinmedai, nodoguro and Japanese A5 wagyu. Real menus have one observation day, so the historical tracker stays at `/demo/rare`. | `api/sushifinder/routes/rare.py`, `src/components/rare` |
| Menu reader | Reads a menu photo, a link or pasted text into cuts, prices, pieces, preparation and ingredients, and AYCE packages into what is unlimited, capped or left out. You check every line next to the photo before it joins your search. | `api/sushifinder/reader`, `src/components/reader` |
| Sample alerts | A saved craving is checked against every new menu line, in a background job. Matches appear on the site. Nothing is emailed or texted. | `api/sushifinder/alerts.py`, `src/components/alerts` |

**How the price filter treats AYCE:** "under $10" caps the price of one à la carte piece and never hides AYCE packages, which have no price per piece. Packages have their own cap. In a sentence, a dollar amount next to "AYCE" or "unlimited" is read as the package price.

## Planned

- Accounts, so alerts and taste follow you to another browser

The site lists the same at `/roadmap`, from `src/lib/roadmap.ts`.

## Quick start

Requires Node 22 or newer and Python 3.11 or newer.

```bash
# The service: search by meaning, alerts, storage
python3 -m venv api/.venv
api/.venv/bin/pip install -e "api[dev]"
api/.venv/bin/python -m sushifinder.fetch_model   # 34 MB, checked against a pinned hash
npm run api                                       # http://localhost:8000/docs

# The site, in a second terminal
npm install
npm run dev                                       # http://localhost:3000
```

The site also runs without the service. It then searches names only and says so. Set `API_URL` if the service is not on port 8000.

### The pricing service

`pricing/` is a small C# service on ASP.NET Core. It takes a plate, which is a list of fish with a number of pieces, and the menu lines of the restaurants in reach. It returns the total at each restaurant, best first. The omakase page and "Price an order" use it.

It is optional and needs the .NET SDK, version 10 or newer (`brew install dotnet` on a Mac).

```bash
npm run pricing                                        # http://127.0.0.1:5080
SUSHI_PRICING_URL=http://127.0.0.1:5080 npm run api    # in a second terminal
```

Without `SUSHI_PRICING_URL`, or when the service gives no answer within a second, Python prices the plate by the same rules. So a rule lives in two places: `pricing/SushiPricing/PlatePricer.cs` and `api/sushifinder/real/order.py`. Both test suites run `data/pricing-cases.json`, and CI compares both on every real menu.

| Command | Checks |
| --- | --- |
| `npm run lint` | ESLint, and that the generated API types are current |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit tests |
| `npm run pricing:test` | C# tests of the pricing service |
| `npm run audit:java` | Offline real-menu pricing and piece-count audit; requires JDK 21 or newer, no npm dependencies |
| `npm run audit:java:test` | Java decimal, parser, audit and read-only regression tests |
| `npm run build` | Production build |
| `cd api && .venv/bin/python -m sushifinder.discovery` | Builds the restaurant list again |
| `cd api && .venv/bin/python -m sushifinder.menus` | Reads all menus again, about 25 minutes. `--stale 30` only old ones, `--part 2/5` a fixed share of the sites, `--retry` only failed ones, `--render` only those that need a browser |
| `cd api && .venv/bin/python -m sushifinder.menus.check` | Compares menus just read with the last commit, lists what changed, and fails when too much is gone at once |
| `npm run api:types` | Regenerates `src/lib/api-schema.ts` after an API change |
| `cd api && .venv/bin/pytest` | Service tests on SQLite. Set `TEST_POSTGRES_URL` and `TEST_REDIS_URL` to include those paths |

## Architecture

```
Next.js site  ──/api──▶  FastAPI service  ──▶  SQLite, or PostgreSQL with PostGIS and pgvector
                              │
                              ├── C# pricing service, optional (Python has the same rules)
                              ├── gte-small embeddings on ONNX Runtime (no GPU, no API key)
                              └── background jobs: threads, or Celery with Redis
```

The default setup needs no accounts and no servers. Each default stands in for a production piece, behind one interface:

| Local default | Production piece | How the production path is tested |
| --- | --- | --- |
| SQLite, R*Tree distance search, vector scan in NumPy | PostgreSQL, PostGIS, pgvector (`SUSHI_DATABASE_URL`) | The same test suite runs on PostgreSQL in CI |
| Jobs on threads in the service | Celery with Redis (`SUSHI_REDIS_URL`) | One end-to-end alert test with a real worker in CI |
| RapidOCR for menu photos | A vision model (`SUSHI_VISION_KEY`) | Against a local stand-in only |
| Plain page fetch, then the installed Chrome for empty pages | The same | Unit tests with a stand-in browser, and one run over 128 real sites |
| gte-small as a quantized ONNX file | Sentence Transformers with the same model | Not used. ONNX Runtime avoids installing PyTorch |
| Runs on your machine | Vercel and Railway | Not deployed |

Supabase is PostgreSQL with these extensions, but this project has not been run on it.

### How the taste profile works

There is no trained model, because there are no users to learn from. Each trait a rated cut has moves a leaning between -1 and 1, where a trait asked for by hand counts as 1 and one ruled out removes the cut. A piece scores 3 parts fattiness, 3 texture, 3 flavor, 1.5 preparation, 1.5 kind of fish and 1 for what it is served with. Those weights are a judgement, not a measurement. A pick needs at least one trait in common with something you love, or it is not shown.

### How the menu reader works

A photo is turned upright, shrunk and stripped of its metadata, cleared of the dotted lines between names and prices, then read by RapidOCR on your machine. A photo taken sideways or upside down is turned until it reads well. The text is straightened, split into columns and matched to the craving map. Anything doubtful is marked: a name that could be two cuts, a market price, a missing piece count. A line that is not on the map is left unticked.

A link is fetched once by the service, and only if it is safe and welcome. Addresses that lead to a private or local network are refused, also after a redirect. `robots.txt` is obeyed. A page may take 15 seconds and 2 MB. Scripts are not run for a link you give, so a menu built by JavaScript comes back empty and the page says so. All of this is tested against local pages written for the purpose. The same fetcher reads the real menus in `data/real`.

Imported menus are visible only to the browser that brought them in.

**Optional: Claude reads the photos.** Install `api[vision]` and set `SUSHI_VISION_KEY` to an Anthropic API key. Photos are then sent to Anthropic, the page says so before one is chosen, and a failed call falls back to the local reader. The request and every failure are tested against a local stand-in. It has never been run against the real service, because this project has no key.

There are no accounts. Alerts and imported menus belong to a random id kept in the browser, which is a convenience and not a security boundary.

## Project structure

```
data/
  ontology.json        Cuts, aliases, groups, season and taste attributes
  sample-menus.json    Invented restaurants, menu lines and AYCE packages
  sample-sightings.json Earlier checks of the rare cuts, also invented
  query-cases.json     Expected readings of example queries, run by both test suites
  pricing-cases.json   Plates with what they should cost, run by the C# and Python tests
  semantic-cases.json  Descriptions with the cuts they should find
  sample-drops.json    Invented deliveries for trying out alerts
  real/                Real restaurants, menus, prices and coverage, with their licenses
  sample-sources/      A printed menu, a chalkboard and a web page made for the menu reader
api/
  sushifinder/         Query reader, search by meaning, alerts, jobs, routes
  sushifinder/reader/  Menu photos, pages and text into lines to review
  sushifinder/discovery/ Real restaurants from open data
  sushifinder/menus/   Real menus from restaurants' own sites
  sushifinder/real/    Search, orders, feed and review over the real list
  sushifinder/store/   One storage interface for SQLite and PostgreSQL
  tests/
pricing/
  SushiPricing/        C# service that prices a plate at each restaurant
  SushiPricing.Tests/
java-audit/            Dependency-free Java 21 audit of menu pricing, pieces and snapshots
src/
  app/                 Routes: home, search, places, order, compare, feed, coverage, admin, demo/search, demo/ayce, demo/ayce/optimizer, ayce, ayce/optimizer, taste, rare, menu-reader, alerts, roadmap
  components/          UI, with the drawn artwork in components/art
  lib/                 Search, pricing and AYCE logic, free of UI code, with tests
```

## Data and verification policy

- Only restaurants' own sites are read, never review or delivery sites. robots.txt and crawl delays are obeyed, and a site whose terms rule out automated reading is left alone.
- Real and invented restaurants never share a list.
- Ratings are left empty, because Google and Yelp do not allow copying theirs.
- A price is stored together with the menu line it was read from.
- Each line shows when it was last verified. After 45 days it is flagged as old. The samples age like real menus would: they were written in December 2026, so from February 2027 every sample line carries the flag.
- A menu a visitor brings in is checked by that visitor before it is saved. Real menus read by software are published as "not checked by a person", and doubtful lines are held back.

## Credits

Restaurants come from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0), the [Overture Maps Foundation](https://docs.overturemaps.org/attribution/) (CDLA Permissive 2.0, some records Apache 2.0 or CC0) and the [D.C. government](https://opendata.dc.gov/datasets/basic-business-licenses) (CC BY 4.0). The merged list in `data/real` is a derived database under the ODbL. Map tiles are from [OpenFreeMap](https://openfreemap.org), with data by [OpenMapTiles](https://openmaptiles.org) and OpenStreetMap, drawn by [MapLibre GL](https://maplibre.org) (BSD-3).

Artwork is drawn in code for this project. Typefaces are [Truculenta](https://fonts.google.com/specimen/Truculenta) and [Albert Sans](https://fonts.google.com/specimen/Albert+Sans), both under the SIL Open Font License and self-hosted. Truculenta is cut down to the one width and weight the site uses, with its license in `src/app/fonts`. Search by meaning uses [gte-small](https://huggingface.co/thenlper/gte-small) (MIT), downloaded on setup and not part of this repository.
