"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { midSentence } from "@/lib/format";
import type { ApiSearchResponse } from "@/lib/api";
import { describeFilters, listCuts, netaFor, summarizeResults, type FilterKey } from "@/lib/describe";
import { facetsOf } from "@/lib/facets";
import { DEFAULT_FILTERS, search } from "@/lib/search";
import { readSearchState, writeSearchParams } from "@/lib/search-params";
import type { Filters, Sort } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { useCatalog } from "@/lib/use-catalog";
import { Exclusions } from "./exclusions";
import { FilterPanel } from "./filter-panel";
import { ResultRow } from "./result-row";

const SORTS: [Sort, string][] = [
  ["match", "Best match"],
  ["price", "Lowest price"],
  ["distance", "Nearest"],
  ["verified", "Last verified"],
];

const SUGGESTED: { label: string; patch: Partial<Filters>; off: (f: Filters) => boolean }[] = [
  { label: "Within 15 miles", patch: { maxDistance: 15 }, off: (f) => f.maxDistance === null },
  { label: "Under $10 a piece", patch: { maxPiecePrice: 10 }, off: (f) => f.maxPiecePrice === null && f.mode !== "ayce" },
  { label: "AYCE", patch: { mode: "ayce" }, off: (f) => f.mode === "any" },
  { label: "Nigiri", patch: { style: "nigiri" }, off: (f) => f.style === null },
];

const PAGE = 20;

/** Offered when nothing matches. All three work from the craving map alone, without the service. */
const TRY_INSTEAD = ["Otoro", "Salmon belly under $6", "Unlimited bluefin within 20 miles"];

export function SearchView() {
  const params = useSearchParams();
  const { query, parsed, filters } = useMemo(() => readSearchState(params), [params]);
  const local = useMemo(() => search(parsed, filters), [parsed, filters]);
  const remote = useApi<ApiSearchResponse>(`/search?${writeSearchParams(query, filters)}`, 180);

  // The craving map answers at once. The service then takes over, because it
  // also knows imported menus and can search by meaning.
  const waiting = remote.loading;
  const needsMeaning = parsed.unknown.length > 0;
  const { results, exclusions } = !waiting && remote.data ? remote.data : local;
  // The same craving without any filter, so the panel can show what each one leaves.
  const open = useMemo(() => search(parsed, DEFAULT_FILTERS).results, [parsed]);
  const remoteOpen = useApi<ApiSearchResponse>(`/search?${writeSearchParams(query, DEFAULT_FILTERS)}`, 180);
  const facets = facetsOf(!remoteOpen.loading && remoteOpen.data ? remoteOpen.data.results : open, filters);
  // An alert only helps when some menu line could answer this one day.
  const answerable = !waiting && remote.data ? remote.data.answerable : parsed.cuts.length > 0;
  const meaning = !waiting && remote.data?.meaning.used ? remote.data.meaning : null;

  const { ayceTiers } = useCatalog();
  const withPackages = useMemo(() => new Set(ayceTiers.map((t) => t.restaurantId)), [ayceTiers]);

  // The tab, the history list and a bookmark then say what was searched for.
  useEffect(() => {
    document.title = query ? `${query} | Search | SushiFinder` : "Sample search | SushiFinder";
  }, [query]);

  const [draft, setDraft] = useState(query);
  const [lastQuery, setLastQuery] = useState(query);
  const [shown, setShown] = useState(PAGE);
  const [panelOpen, setPanelOpen] = useState(false);
  const chipRow = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  /** These buttons go away when pressed, so focus stays with the row of filters. */
  const swap = (change: () => void) => {
    chipRow.current?.focus({ preventScroll: true });
    change();
  };
  /** Reading goes on at the first new line, not back at the top of the page. */
  const showMore = () => {
    flushSync(() => setShown(shown + PAGE));
    (list.current?.children[shown] as HTMLElement | undefined)?.focus({ preventScroll: true });
  };
  if (query !== lastQuery) {
    // The address changed, either from typing or from outside (a link, the back button).
    setLastQuery(query);
    setShown(PAGE);
    if (draft.trim() !== query) setDraft(query);
  }

  const go = (nextQuery: string, nextFilters: Filters) => {
    const next = writeSearchParams(nextQuery, nextFilters);
    window.history.replaceState(null, "", next ? `?${next}` : window.location.pathname);
  };
  const update = (patch: Partial<Filters>) => go(query, { ...filters, ...patch });
  const clear = (key: FilterKey) => update({ [key]: DEFAULT_FILTERS[key] });

  const answered = parsed.cuts.filter((id) => results.some((r) => r.cut.id === id));
  const chips = describeFilters(filters);
  const firstRelated = results.findIndex((r) => r.match === "related");
  const visible = results.slice(0, shown);

  return (
    <div className="wrap pb-28 pt-8 md:pt-12">
      <h1 className="font-medium text-muted">Sample search, on invented menus. <Link href="/search" className="link">Search real restaurants</Link></h1>
      <form
        role="search"
        action="/demo/search"
        onSubmit={(event) => {
          event.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <label htmlFor="q" className="mt-6 block text-muted">
          What are you craving?
        </label>
        <div className="relative">
          <input
            ref={field}
            id="q"
            name="q"
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={200}
            spellCheck={false}
            placeholder="Bluefin fatty tuna"
            value={draft}
            onChange={(event) => {
              const text = event.target.value;
              setDraft(text);
              go(text, { ...DEFAULT_FILTERS, ...parseFilters(text), ...setByHand(filters, parsed.filters) });
            }}
            className="display w-full border-b-2 border-soy bg-transparent py-2 pr-14 text-section leading-none outline-none placeholder:text-example focus:border-glaze focus:shadow-[0_4px_0_var(--color-glaze)] [&::-webkit-search-cancel-button]:appearance-none"
          />
          {draft && (
            <button
              type="button"
              aria-label="Clear the search"
              onClick={() => {
                setDraft("");
                go("", { ...DEFAULT_FILTERS, ...setByHand(filters, parsed.filters) });
                field.current?.focus();
              }}
              className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-3xl leading-none text-muted transition-colors hover:bg-blush hover:text-soy"
            >
              <span aria-hidden="true">×</span>
            </button>
          )}
        </div>
      </form>

      <div
        ref={chipRow}
        role="group"
        aria-label="Filters"
        tabIndex={-1}
        className="mt-5 flex flex-wrap items-center gap-2 outline-none"
      >
        {chips.map((chip) => (
          <button key={chip.key} type="button" className="chip" data-on="true" onClick={() => swap(() => clear(chip.key))}>
            {chip.label}
            <span aria-hidden="true">×</span>
            <span className="sr-only">, remove filter</span>
          </button>
        ))}
        {chips.length > 1 && (
          <button
            type="button"
            className="link min-h-10 px-2 font-medium"
            onClick={() => swap(() => go(query, { ...DEFAULT_FILTERS, sort: filters.sort }))}
          >
            Clear all<span className="sr-only"> {chips.length} filters</span>
          </button>
        )}
        {SUGGESTED.filter((s) => s.off(filters)).map((s) => (
          <button key={s.label} type="button" className="chip" onClick={() => swap(() => update(s.patch))}>
            <span aria-hidden="true">+</span>
            {s.label}
          </button>
        ))}
        <button
          type="button"
          className="chip lg:hidden"
          aria-expanded={panelOpen}
          aria-controls="filters"
          onClick={() => setPanelOpen(!panelOpen)}
        >
          {panelOpen ? "Hide filters" : "All filters"}
        </button>
      </div>

      <div className="mt-10 grid gap-12 md:mt-12 lg:grid-cols-[16rem_1fr] lg:gap-16">
        <FilterPanel filters={filters} facets={facets} open={panelOpen} neta={netaFor(parsed)} onChange={update} />

        <section aria-label="Results">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-soy pb-4">
            <div aria-live="polite" className="max-w-2xl wrap-anywhere">
              <p className="text-xl font-light">
                {results.length ? summarizeResults(results) || "Only close matches" : waiting && needsMeaning ? "Looking by meaning" : "No matches"}
                {answered.length > 0 && <> for {listCuts(answered, 4)}</>}
              </p>
              {parsed.corrected.length > 0 && (
                <p className="mt-1 text-muted">
                  Read {parsed.corrected.map(({ typed, name }) => `“${typed}” as ${name}`).join(" and ")}
                </p>
              )}
              {parsed.terms[0]?.note && <p className="mt-1 text-muted">{parsed.terms[0].note}.</p>}
              {parsed.absent.length > 0 && results.length > 0 && (
                <p className="mt-1 text-muted">
                  No sample menu lists {midSentence(parsed.absent.join(" or "))}. These are the closest.
                </p>
              )}
              {parsed.excluded.length > 0 && (
                <p className="mt-1 text-muted">
                  Left out: {listCuts(parsed.excluded, 7)}. This goes by name only, so ask the restaurant about
                  allergies.
                </p>
              )}
              {meaning && meaning.cuts.length > 0 && results.length > 0 && parsed.terms.length === 0 && (
                <p className="mt-1 text-muted">Matched by meaning, not by name. Closest: {listCuts(meaning.cuts, 5)}.</p>
              )}
              {meaning && meaning.understood.length > 0 && (
                <p className="mt-1 text-muted">Also read as: {meaning.understood.join(", ")}</p>
              )}
              {!meaning?.understood.length && parsed.unknown.length > 0 && results.length > 0 && results[0].match !== "meaning" && !(waiting && needsMeaning) && (
                <p className="mt-1 text-muted">Ignored, not on the craving map: {parsed.unknown.join(", ")}</p>
              )}
              {remote.offline && (
                <p className="mt-1 text-muted">
                  The search service is not running, so only names on the craving map work right now.
                </p>
              )}
              {remote.error && !remote.offline && (
                <p className="mt-1 text-muted">
                  The search service ran into a problem, so these come from the craving map only. Search by meaning
                  is back when it recovers.
                </p>
              )}
            </div>
            <label className="flex max-w-full flex-wrap items-center gap-2 text-muted">
              Sort
              <select
                value={filters.sort}
                onChange={(event) => update({ sort: event.target.value as Sort })}
                className="rounded-md border border-soy bg-otoro py-2 pl-3 pr-8 font-medium text-soy"
              >
                {SORTS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {results.length === 0 && waiting && needsMeaning ? (
            <Placeholder />
          ) : results.length === 0 ? (
            <Empty
              unknown={parsed.cuts.length ? [] : parsed.unknown}
              absent={parsed.cuts.length ? [] : parsed.absent}
              hasFilters={chips.length > 0}
              onReset={() => swap(() => go(query, DEFAULT_FILTERS))}
            />
          ) : (
            <ol ref={list}>
              {visible.map((result, index) => (
                <ResultRow
                  key={result.id}
                  result={result}
                  rank={index + 1}
                  heading={index === firstRelated ? "Close, but a different cut" : undefined}
                  hasPackages={result.kind === "ayce" || withPackages.has(result.restaurant.id)}
                />
              ))}
            </ol>
          )}
          {query && answerable && filters.mode !== "ayce" && !(waiting && needsMeaning) && (
            <p className="mt-8 text-lg font-light">
              Not what you hoped for?{" "}
              <Link href={`/demo/alerts?${writeSearchParams(query, filters)}`} className="link font-medium">
                Get an alert when a new line answers this
              </Link>
            </p>
          )}
          {results.length > shown && (
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <button type="button" className="btn" onClick={showMore}>
                Show {Math.min(PAGE, results.length - shown)} more
              </button>
              <p className="tabular text-muted">
                Showing {shown} of {results.length}
              </p>
            </div>
          )}
          <Exclusions exclusions={exclusions} />
        </section>
      </div>
    </div>
  );
}

const parseFilters = (text: string) => readSearchState(new URLSearchParams({ q: text })).parsed.filters;

/** Filters the visitor set by hand survive a new sentence. The old sentence's do not. */
function setByHand(current: Filters, fromSentence: Partial<Filters>): Partial<Filters> {
  return Object.fromEntries(
    Object.entries(current).filter(([name, value]) => {
      const key = name as keyof Filters;
      return value !== DEFAULT_FILTERS[key] && value !== fromSentence[key];
    }),
  );
}

function Empty({
  unknown,
  absent,
  hasFilters,
  onReset,
}: {
  unknown: string[];
  absent: string[];
  hasFilters: boolean;
  onReset: () => void;
}) {
  const name = midSentence(absent.join(" or "));
  return (
    <div className="py-16">
      <p className="display text-5xl md:text-7xl">{unknown.length || absent.length ? "Not on the menu" : "Nothing fits"}</p>
      <p className="mt-5 max-w-lg wrap-anywhere text-lg font-light">
        {unknown.length
          ? `Nothing on these menus is close to “${unknown.join(" ")}”. Try a fish, a cut, or how it should taste, like “creamy but not briny”.`
          : absent.length
            ? `These sample menus list single dishes and AYCE packages, and none of them lists ${name}${hasFilters ? " with these filters" : ""}. Try a fish, a cut, or how it should taste.`
            : "No sample menu line meets all of these filters. Remove one, or clear them and start from the craving."}
      </p>
      {hasFilters && (
        <button type="button" className="btn mt-8" onClick={onReset}>
          Clear filters
        </button>
      )}
      {(unknown.length > 0 || absent.length > 0) && (
        <div className="mt-8">
          <p className="text-muted">Try one of these</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {TRY_INSTEAD.map((example) => (
              <li key={example}>
                <Link href={`/demo/search?q=${encodeURIComponent(example)}`} className="chip">
                  {example}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Stand-ins for result rows while the service searches by meaning. The summary above says so in words. */
function Placeholder() {
  return (
    <div aria-hidden="true" className="min-h-64 animate-pulse">
      {[0, 1, 2].map((row) => (
        <div
          key={row}
          className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-x-3 border-b border-line py-7 sm:grid-cols-[2.25rem_7.5rem_1fr_auto] sm:gap-x-6"
        >
          <span className="hidden sm:block" />
          <span className="aspect-[3/2] rounded-full bg-blush" />
          <span>
            <span className="block h-9 w-3/4 max-w-80 rounded bg-blush" />
            <span className="mt-3 block h-4 w-1/2 max-w-48 rounded bg-blush" />
          </span>
          <span className="block h-9 w-16 rounded bg-blush" />
        </div>
      ))}
    </div>
  );
}
