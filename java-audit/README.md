# Offline Java menu audit

Check serving prices, explicit piece counts, AYCE allowances and same-day price
observations before reviewing a menu import. This is a command-line tool over the
existing `data/real/menus.jsonl` and `prices.jsonl` format. It does not run the site
or replace the Python real-data audit.

Requires a **JDK 21 or newer** (`java` and `javac` on PATH) and a POSIX shell.
There are no downloaded dependencies, Maven, Gradle, network requests, API keys
or database connections. Compilation uses a temporary directory that the runner
removes on exit. Node is optional.

From the repository root:

```sh
sh java-audit/run
sh java-audit/run --test
# Equivalent npm entry points; no npm install is needed for these commands:
npm run audit:java
npm run audit:java:test
```

The shell entry point also works by absolute path from another directory. The
default input folder is resolved relative to the runner, rather than your working
directory. An explicit relative `--folder` is relative to your working directory.
Both input files must exist. An empty price history is allowed; no usable menu
records is an error. Blank JSONL lines, duplicate JSON keys and malformed records
are errors, with later records still audited. Unreadable files and invalid UTF-8
are input failures, without a partial success report.

## Review an import

```sh
sh java-audit/run --folder /tmp/staged-real --format json > /tmp/menu-audit.json
sh java-audit/run --format json --details > /tmp/menu-audit-details.json
sh java-audit/run --strict --max-diagnostics 20
sh java-audit/run --help
```

Use `npm --silent run audit:java -- --format json` if piping npm output into a JSON
reader. Normal npm output includes its command banner.

| Exit | Meaning |
| --- | --- |
| 0 | No integrity errors; unresolved unknowns are allowed |
| 1 | Integrity errors, or any unknowns when `--strict` is set |
| 2 | Bad arguments, unreadable/missing files or invalid UTF-8 |

Text shows the first 50 diagnostics, with errors before unknowns. JSON includes
all diagnostics by default. `--max-diagnostics N` limits the displayed list in
either format, including zero for counts only. Validation, counts and exit status
always cover the entire input. `diagnosticsOmitted` makes truncation explicit.
`--details` requires JSON and adds normalized entries, menu evidence, source dates,
certainty and package restrictions. Nothing writes to either input file. Redirect
reports outside the dataset; the CLI has no output-file or correction option.

Each diagnostic includes `severity`, `code`, `file`, a 1-based physical `line`, a
JSON Pointer `path`, `place`, `item`, `message` and suggested `action`. A missing
identity stays null. Use the exact location to compare the record with its source.
Do not replace unknown fields with guessed prices or counts to make strict mode
pass. A source's URL is checked for HTTP(S) syntax only; it is never opened.

## Decimal and serving rules

- JSON number tokens become `BigDecimal` directly. No `double` conversion, money
  rounding, tax/tip addition or currency conversion occurs. Amounts use the input
  dataset's units; currency is not inferred or validated.
- Prices must be positive JSON numbers. Counts must be positive whole numbers up
  to 2,147,483,647. Missing or null values are **unknown**; strings, booleans, zero,
  negative values and fractional counts are **invalid**. An absent count never
  implies one, including nigiri and handrolls.
- `perListedPiece` is price divided by an explicit count, rounded to six decimal
  places with `HALF_UP`. Original serving prices are retained exactly as decimals.
  Extremely small unit amounts can round to zero at that display precision.
- `fishPerPiece` is available only for nigiri and sashimi with both numeric inputs
  known. A roll slice or handroll is not treated as a comparable piece of fish.
  Historical observations have no serving style and therefore no `fishPerPiece`.
- AYCE prices remain package prices. Package `piecesState` is `not_applicable`,
  `perListedPiece` and `fishPerPiece` are null, and `reason` is
  `package_not_per_piece`. Time limits, membership and round sizes never establish
  unlimited fish or a whole-meal cap per person. Missing inclusions or allowances
  generate unknown findings. Overlap, duplicate cuts, orphan allowances, invalid
  caps and contradictory unlimited/capped claims generate errors.
- JSON is deliberately strict: nesting is limited to 128, number tokens to 256
  characters and absolute decimal scale to 1,000. Unsupported numeric ranges are
  reported as invalid JSON. Unknown extra fields are tolerated for compatibility.

## Report contract and scope

JSON `schemaVersion: 1` has `scope`, `rounding`, `counts`, `diagnosticCounts`,
`diagnosticsOmitted`, `diagnostics` and optional `entries`. Reports contain no
current timestamp and have stable ordering, so identical inputs yield identical
output. Unknown counts are **field/coverage findings**, including repeated menu
and observation fields, not counts of unique restaurants or unverified menus.
Menu counts include readable JSON objects even when their contents have errors.

`sameDayComparisons` counts observations with a matching `(place, line, seenOn)`
menu entry, including erroneous duplicates. Prices compare by decimal value, so
`6` and `6.0` agree. Piece-count states must also agree. Historical dates and items
absent from the current menu are counted as `historicalOrUnmatchedObservations`,
not automatically rejected. A priced current line without a same-day observation
is an unknown `missing_snapshot`, never a synthesized observation.

The audit checks pricing, IDs, branch references within menus, evidence fields,
dates, serving styles, package allowances and same-day snapshots. It does not
validate the restaurant registry, ontology membership, format claims, collection
permissions, freshness or factual accuracy. Numeric calculations can be present
alongside evidence errors; they are arithmetic results, not approved offers.
Keep using `python -m sushifinder.real.audit` from `api/` for broader cross-file
checks and `python -m sushifinder.menus.check` for import-loss checks. A clean Java
report does not promote machine-read material to human-confirmed data.

CI runs all Java tests, audits the checked-in real data with unknowns allowed,
checks for data changes and attaches `java-menu-audit.json` for review. Tests use
invented fixtures in temporary directories; they never modify `data/real`.
