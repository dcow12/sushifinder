# SushiFinder

Search sushi by craving: type "bluefin fatty tuna" or "unlimited bluefin within 20 miles for under $70" and compare one piece with one piece.

![SushiFinder home page with the search field and a drawn piece of otoro nigiri](docs/home.png)

> **Sample data only.** Every restaurant, menu, price and date in this repository is invented. Restaurants are named "Sushi Restaurant A" to "L" so nobody mistakes them for real ones.

## What works today

| Feature | What it does | Where |
| --- | --- | --- |
| Craving search | A hand-written map links names, cuts and species, so "fatty tuna", "toro" and "otoro" find each other. "No shellfish" leaves cuts out, a slip like "ottoro" is still read as otoro, and 大トロ finds it too. | `src/lib/parse-query.ts`, `data/ontology.json` |
| Sentence queries | Distances, prices, ranges ("$4-6"), styles and AYCE words become visible filters you can remove. | `src/lib/parse-query.ts` |
| Filters that show what is there | Each slider carries one rice grain per menu line, so you see what a limit would cost you. Every option has its count. | `src/lib/facets.ts`, `src/components/search/grains.tsx` |
| Search by meaning | Words the map does not know ("creamy but not briny") are matched by a local embedding model against a description of each cut. Off-topic queries find nothing. | `api/sushifinder/semantic.py`, `facets.py` |
| Price per piece | Orders are divided down to one piece before they are compared. | `src/lib/search.ts` |
| AYCE coverage | Shows whether a package includes the cut, its piece limit, and which packages leave it out. | `src/lib/search.ts` |
| AYCE or à la carte | Compares a planned order with every package at a restaurant, including caps, excluded cuts and break-even. | `src/lib/ayce.ts` |
| AYCE optimizer | Builds the most valuable plate each package allows for your appetite, then ranks packages by what you gain. Shows the piece that pays it off and why others are ruled out. | `src/lib/optimizer.ts` |
| Menu citations | Every result shows the menu line behind it and when it was last checked. | `data/sample-menus.json` |
| Taste profile | Love or pass on a few plates, or ask for traits by hand. Unrated cuts are ranked by fattiness, texture, flavor, preparation and ingredients, and every pick names the plates it rests on. Kept in the browser. | `src/lib/taste.ts`, `src/components/taste` |
| Rare finds | Follows Hokkaido uni, kinmedai, nodoguro and Japanese A5 wagyu from menu to menu: where each is, where it was, every check on a time axis, and the months it is in season. New and imported menu lines count as checks. | `api/sushifinder/routes/rare.py`, `src/components/rare` |
| Menu reader | Reads a menu photo, a link or pasted text into cuts, prices, pieces, preparation and ingredients, and AYCE packages into what is unlimited, capped or left out. You check every line next to the photo before it joins your search. | `api/sushifinder/reader`, `src/components/reader` |
| Alerts and inbox | A saved craving is checked against every new menu line, in a background job. Matches appear on the site. Nothing is emailed or texted. | `api/sushifinder/alerts.py`, `src/components/alerts` |

**How the price filter treats AYCE:** "under $10" caps the price of one à la carte piece and never hides AYCE packages, which have no price per piece. Packages have their own cap. In a sentence, a dollar amount next to "AYCE" or "unlimited" is read as the package price.

## Planned

- Scheduled checks of public menus, within each site's access rules
- Menus built by scripts, which need a real browser to read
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

| Command | Checks |
| --- | --- |
| `npm run lint` | ESLint, and that the generated API types are current |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit tests |
| `npm run build` | Production build |
| `npm run api:types` | Regenerates `src/lib/api-schema.ts` after an API change |
| `cd api && .venv/bin/pytest` | Service tests on SQLite. Set `TEST_POSTGRES_URL` and `TEST_REDIS_URL` to include those paths |

## Architecture

```
Next.js site  ──/api──▶  FastAPI service  ──▶  SQLite, or PostgreSQL with PostGIS and pgvector
                              │
                              ├── gte-small embeddings on ONNX Runtime (no GPU, no API key)
                              └── background jobs: threads, or Celery with Redis
```

The default setup needs no accounts and no servers. Each default stands in for a production piece, behind one interface:

| Local default | Production piece | How the production path is tested |
| --- | --- | --- |
| SQLite, R*Tree distance search, vector scan in NumPy | PostgreSQL, PostGIS, pgvector (`SUSHI_DATABASE_URL`) | The same test suite runs on PostgreSQL in CI |
| Jobs on threads in the service | Celery with Redis (`SUSHI_REDIS_URL`) | One end-to-end alert test with a real worker in CI |
| RapidOCR for menu photos | A vision model (`SUSHI_VISION_KEY`) | Against a local stand-in only |
| Plain page fetch | Playwright for pages built by scripts | Not built |
| gte-small as a quantized ONNX file | Sentence Transformers with the same model | Not used. ONNX Runtime avoids installing PyTorch |
| Runs on your machine | Vercel and Railway | Not deployed |

Supabase is PostgreSQL with these extensions, but this project has not been run on it.

### How the taste profile works

There is no trained model, because there are no users to learn from. Each trait a rated cut has moves a leaning between -1 and 1, where a trait asked for by hand counts as 1 and one ruled out removes the cut. A piece scores 3 parts fattiness, 3 texture, 3 flavor, 1.5 preparation, 1.5 kind of fish and 1 for what it is served with. Those weights are a judgement, not a measurement. A pick needs at least one trait in common with something you love, or it is not shown.

### How the menu reader works

A photo is turned upright, shrunk and stripped of its metadata, cleared of the dotted lines between names and prices, then read by RapidOCR on your machine. A photo taken sideways or upside down is turned until it reads well. The text is straightened, split into columns and matched to the craving map. Anything doubtful is marked: a name that could be two cuts, a market price, a missing piece count. A line that is not on the map is left unticked.

A link is fetched once by the service, and only if it is safe and welcome. Addresses that lead to a private or local network are refused, also after a redirect. `robots.txt` is obeyed. A page may take 15 seconds and 2 MB. Scripts are not run, so a menu built by JavaScript comes back empty and the page says so. All of this is tested against local pages written for the purpose. It has not been tried on real restaurant sites.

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
  semantic-cases.json  Descriptions with the cuts they should find
  sample-drops.json    Invented deliveries for trying out alerts
  sample-sources/      A printed menu, a chalkboard and a web page made for the menu reader
api/
  sushifinder/         Query reader, search by meaning, alerts, jobs, routes
  sushifinder/reader/  Menu photos, pages and text into lines to review
  sushifinder/store/   One storage interface for SQLite and PostgreSQL
  tests/
src/
  app/                 Routes: home, search, ayce, ayce/optimizer, taste, rare, menu-reader, alerts, roadmap
  components/          UI, with the drawn artwork in components/art
  lib/                 Search, pricing and AYCE logic, free of UI code, with tests
```

## Data and verification policy

- Nothing is crawled. A page is read once, when someone gives its link, and only if the site's robots.txt allows it.
- A price is stored together with the menu line it was read from.
- Each line shows when it was last verified. After 45 days it is flagged as old. The samples age like real menus would: they were written in December 2026, so from February 2027 every sample line carries the flag.
- Anything read by a machine is reviewed by a person before it is saved.

## Credits

Artwork is drawn in code for this project. Typefaces are [Truculenta](https://fonts.google.com/specimen/Truculenta) and [Albert Sans](https://fonts.google.com/specimen/Albert+Sans), both under the SIL Open Font License and self-hosted. Truculenta is cut down to the one width and weight the site uses, with its license in `src/app/fonts`. Search by meaning uses [gte-small](https://huggingface.co/thenlper/gte-small) (MIT), downloaded on setup and not part of this repository.
