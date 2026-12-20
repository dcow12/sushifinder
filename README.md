# SushiFinder

Search sushi by craving: type "bluefin fatty tuna" or "unlimited bluefin within 20 miles for under $70" and compare one piece with one piece.

![SushiFinder home page with the search field and a drawn piece of otoro nigiri](docs/home.png)

> **Sample data only.** Every restaurant, menu, price and date in this repository is invented. Restaurants are named "Sushi Restaurant A" to "L" so nobody mistakes them for real ones.

## What works today

| Feature | What it does | Where |
| --- | --- | --- |
| Craving search | A hand-written map links names, cuts and species, so "fatty tuna", "toro" and "otoro" find each other. Matching is deterministic, not machine learning. | `src/lib/parse-query.ts`, `data/ontology.json` |
| Sentence queries | Distances, prices, styles and AYCE words become visible filters you can remove. | `src/lib/parse-query.ts` |
| Price per piece | Orders are divided down to one piece before they are compared. | `src/lib/search.ts` |
| AYCE coverage | Shows whether a package includes the cut, its piece limit, and which packages leave it out. | `src/lib/search.ts` |
| AYCE or à la carte | Compares a planned order with every package at a restaurant, including caps, excluded cuts and break-even. | `src/lib/ayce.ts` |
| Menu citations | Every result shows the menu line behind it and when it was last checked. | `data/sample-menus.json` |

**How the price filter treats AYCE:** "under $10" caps the price of one à la carte piece and never hides AYCE packages, which have no price per piece. Packages have their own cap. In a sentence, a dollar amount next to "AYCE" or "unlimited" is read as the package price.

## Planned

Semantic search with embeddings, a FastAPI backend, a menu reader for photos and links, availability alerts, taste-based picks and a rare sushi tracker. The [roadmap page](src/lib/roadmap.ts) lists the current state.

## Quick start

Requires Node 22 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
```

| Command | Checks |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit tests |
| `npm run build` | Production build |

## Project structure

```
data/
  ontology.json        Cuts, aliases, groups, season and taste attributes
  sample-menus.json    Invented restaurants, menu lines and AYCE packages
  query-cases.json     Expected readings of example queries
src/
  app/                 Routes: home, search, ayce, roadmap
  components/          UI, with the drawn artwork in components/art
  lib/                 Search, pricing and AYCE logic, free of UI code, with tests
```

## Data and verification policy

- Menus will only be collected from publicly accessible pages, within each site's robots.txt and terms.
- A price is stored together with the menu line it was read from.
- Each line shows when it was last verified. After 45 days it is flagged as old.
- Anything read by a machine is reviewed by a person before it is saved.

## Credits

Artwork is drawn in code for this project. Typefaces are [Truculenta](https://fonts.google.com/specimen/Truculenta) and [Albert Sans](https://fonts.google.com/specimen/Albert+Sans), both under the SIL Open Font License and self-hosted at build time.
