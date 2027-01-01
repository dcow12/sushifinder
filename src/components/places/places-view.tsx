"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Choice, Slider } from "@/components/search/filter-panel";
import { listCuts, STYLE_LABELS } from "@/lib/describe";
import { formatPriceShort, midSentence, plural } from "@/lib/format";
import { OrderingLine } from "./ordering";
import {
  cleared,
  KINDS,
  placeChips,
  alertParams,
  searchPath,
  sharedParams,
  townOf,
  wantsNearby,
  withParams,
  type PlaceResult,
  type PlaceSearch,
  type SharedKey,
} from "@/lib/places";
import { toast } from "@/lib/toast";
import type { Mode, Sort, Style } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { useSpot } from "@/lib/use-spot";
import { visitorApi } from "@/lib/visitor";
import { OpenNow } from "./open-now";
import { PlaceMap, PointPreview } from "./place-map";
import { PlaceRow } from "./place-row";
import { UnreadList } from "./unread-list";
import { WhereField } from "./where-field";

const SORTS: [Sort, string][] = [
  ["match", "Best match"],
  ["price", "Lowest price"],
  ["distance", "Nearest"],
  ["verified", "Last read"],
];

const MODES: [Mode | "both", string][] = [
  ["any", "Any"],
  ["both", "Both"],
  ["alacarte", "By the piece"],
  ["ayce", "AYCE"],
];

/** The end of "sells it ...". */
const WAYS: Record<string, string> = { both: "both ways", alacarte: "by the piece", ayce: "as all you can eat", any: "this way" };

/** Shown while nothing is searched for. Each one is answered by menus that were read. */
const TRY = ["Otoro under $15", "AYCE sushi under $40", "Uni in Northern Virginia", "Aburi salmon", "Yellowtail and fatty tuna near Richmond"];

type Patch = Partial<Record<SharedKey, string | null>>;

export function PlacesView() {
  const params = useSearchParams();
  const spot = useSpot();
  const query = params.get("q") ?? "";
  const boxed = params.has("box");
  const onMap = params.get("view") === "map";
  const path = searchPath(params, spot);
  const { data, loading, offline, error } = useApi<PlaceSearch>(path, 200);

  const [draft, setDraft] = useState(query);
  const [lastQuery, setLastQuery] = useState(query);
  const [panelOpen, setPanelOpen] = useState(false);
  const [more, setMore] = useState<{ path: string; results: PlaceResult[] }>({ path, results: [] });
  const [fetching, setFetching] = useState(false);
  const [pointed, setPointed] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const chipRow = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);

  if (query !== lastQuery) {
    setLastQuery(query);
    if (draft.trim() !== query) setDraft(query);
  }

  useEffect(() => {
    document.title = query ? `${query} | Search | SushiFinder` : "Search | SushiFinder";
  }, [query]);

  const go = (patch: Patch) => {
    const next = withParams(params, patch);
    window.history.replaceState(null, "", next ? `?${next}` : window.location.pathname);
  };
  const swap = (change: () => void) => {
    chipRow.current?.focus({ preventScroll: true });
    change();
  };

  const filters = data?.filters;
  const results = useMemo(
    () => [...(data?.results ?? []), ...(more.path === path ? more.results : [])],
    [data, more, path],
  );
  const chips = filters ? placeChips(filters, boxed) : [];
  const asked = data?.craving ?? [];
  const browsing = data !== null && data.answerable && asked.length === 0;
  const cut = asked.length ? midSentence(listCuts(asked, 2)) : "what you asked for";
  const firstRelated = results.findIndex((r) => r.match === "related");
  const active = pointed ?? chosen;
  const chosenPoint = data?.points.find((p) => p.id === chosen) ?? null;
  const chosenResult = results.find((r) => r.place.id === chosen);

  const showMore = async () => {
    const from = results.length;
    setFetching(true);
    try {
      const next = await visitorApi<PlaceSearch>(searchPath(params, spot, from));
      flushSync(() => setMore({ path, results: [...(more.path === path ? more.results : []), ...next.results] }));
      (list.current?.children[from] as HTMLElement | undefined)?.focus({ preventScroll: true });
    } catch {
      toast("The next places could not be loaded. Try again in a moment.");
    } finally {
      setFetching(false);
    }
  };

  const copyLink = async () => {
    const shared = sharedParams(params).toString();
    const link = `${location.origin}${location.pathname}${shared ? `?${shared}` : ""}`;
    try {
      await navigator.clipboard.writeText(link);
      toast(spot && !params.has("near") ? "Link copied. Your location is not in it." : "Link copied");
    } catch {
      toast(`Copying is blocked here. The link is ${link}`);
    }
  };

  const choose = (id: string | null) => {
    setChosen(id);
    // A script's smooth scroll ignores the page's reduced-motion rule, so it asks for itself.
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (id) document.getElementById(`place-${id}`)?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  };

  const panel = filters && (
    <div
      id="filters"
      className={`grid gap-8 sm:grid-cols-2 ${onMap ? "lg:grid-cols-3" : "lg:sticky lg:top-20 lg:-mx-2 lg:max-h-[calc(100dvh-6rem)] lg:grid-cols-1 lg:gap-7 lg:self-start lg:overflow-y-auto lg:px-2 lg:py-1"} ${panelOpen ? "" : onMap ? "hidden" : "max-lg:hidden"}`}
    >
      <Choice legend="Ordering" name="mode" value={filters.mode ?? "any"} options={MODES} onChange={(mode) => go({ mode })} />
      {(data.where?.kind === "point" || spot) && (
        <Slider
          label="Distance"
          value={filters.maxDistance ?? null}
          grains={(data.spread.miles ?? []).map((at) => ({ at, ayce: false }))}
          note="A grain is one restaurant."
          min={1}
          max={50}
          format={(v) => `${v} mi`}
          onChange={(mi) => go({ mi: mi === null ? "any" : String(mi) })}
        />
      )}
      <Slider
        label="Price of one piece"
        value={filters.maxPiecePrice ?? null}
        grains={(data.spread.pieces ?? []).map((at) => ({ at, ayce: false }))}
        min={1}
        max={20}
        format={formatPriceShort}
        disabled={filters.mode === "ayce"}
        note="A menu that gives no piece count is judged by the price of the order."
        onChange={(pc) => go({ pc: pc === null ? "any" : String(pc) })}
      />
      <Slider
        label="AYCE price per person"
        value={filters.maxAycePrice ?? null}
        grains={(data.spread.packages ?? []).map((at) => ({ at, ayce: true }))}
        ayce
        min={10}
        max={100}
        step={5}
        format={formatPriceShort}
        disabled={filters.mode === "alacarte"}
        onChange={(pp) => go({ pp: pp === null ? "any" : String(pp) })}
      />
      <Choice
        legend="Style"
        name="style"
        value={(filters.style as Style | null) ?? "any"}
        options={[["any", "Any"], ...(Object.entries(STYLE_LABELS) as [Style, string][])]}
        onChange={(style) => go({ style })}
      />
      <Choice
        legend="Kind of place"
        name="kind"
        value={filters.kind ?? "any"}
        options={[["any", "Any"], ...KINDS.map((kind): [string, string] => [kind, kind])]}
        onChange={(kind) => go({ kind })}
      />
    </div>
  );

  return (
    <div className="wrap pb-28 pt-8 md:pt-12">
      <h1 className="sr-only">Search real sushi restaurants by craving</h1>
      <form
        role="search"
        action="/search"
        onSubmit={(event) => {
          event.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <label htmlFor="q" className="text-muted">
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
            placeholder="Bluefin tuna in Arlington"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              go({ q: event.target.value });
            }}
            className="display w-full border-b-2 border-soy bg-transparent py-2 pr-14 text-section leading-none outline-none placeholder:text-example focus:border-glaze focus:shadow-[0_4px_0_var(--color-glaze)] [&::-webkit-search-cancel-button]:appearance-none"
          />
          {draft && (
            <button
              type="button"
              aria-label="Clear the search"
              onClick={() => {
                setDraft("");
                go({ q: null });
                field.current?.focus();
              }}
              className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-3xl leading-none text-muted transition-colors hover:bg-blush hover:text-soy"
            >
              <span aria-hidden="true">×</span>
            </button>
          )}
        </div>
      </form>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <WhereField
          near={params.get("near") ?? ""}
          label={data?.where?.label ?? null}
          located={spot !== null && !params.has("near")}
          onNear={(near) => go({ near, box: null })}
        />
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Show the results as" className="flex">
            {(["list", "map"] as const).map((view, index) => (
              <button
                key={view}
                type="button"
                className={`chip ${index ? "-ml-px rounded-l-none" : "rounded-r-none"}`}
                data-on={onMap === (view === "map")}
                aria-pressed={onMap === (view === "map")}
                onClick={() => {
                  setChosen(null);
                  go({ view: view === "map" ? "map" : null });
                }}
              >
                {view === "map" ? "Map" : "List"}
              </button>
            ))}
          </div>
          <button type="button" className="chip" onClick={copyLink}>
            Copy link
          </button>
          {query && (
            <Link href={`/alerts?${alertParams(params)}`} className="chip">
              Alert me
            </Link>
          )}
        </div>
      </div>

      <div ref={chipRow} role="group" aria-label="Filters" tabIndex={-1} className="mt-5 flex flex-wrap items-center gap-2 outline-none">
        {chips.map((chip) => (
          <button key={chip.key} type="button" className="chip" data-on="true" onClick={() => swap(() => go({ [chip.key]: cleared(chip.key) }))}>
            {chip.label}
            <span aria-hidden="true">×</span>
            <span className="sr-only">, remove filter</span>
          </button>
        ))}
        {chips.length > 1 && (
          <button
            type="button"
            className="link min-h-10 px-2 font-medium"
            onClick={() => swap(() => go(Object.fromEntries(chips.map((chip) => [chip.key, cleared(chip.key)]))))}
          >
            Clear all<span className="sr-only"> {chips.length} filters</span>
          </button>
        )}
        <button
          type="button"
          className={`chip ${onMap ? "" : "lg:hidden"}`}
          aria-expanded={panelOpen}
          aria-controls="filters"
          onClick={() => setPanelOpen(!panelOpen)}
        >
          {panelOpen ? "Hide filters" : "All filters"}
        </button>
      </div>

      {onMap && <div className="mt-8">{panel}</div>}

      <div className={`mt-10 grid gap-12 md:mt-12 ${onMap ? "lg:grid-cols-[minmax(22rem,2fr)_3fr] lg:gap-8" : "lg:grid-cols-[16rem_1fr] lg:gap-16"}`}>
        {!onMap && (panel || <div className="max-lg:hidden" />)}

        <section aria-label="Results" aria-busy={loading || fetching} className={onMap ? "min-w-0 max-lg:order-2" : "min-w-0"}>
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-soy pb-4">
            <div aria-live="polite" className="max-w-2xl wrap-anywhere">
              {data ? <Summary data={data} browsing={browsing} loading={loading} /> : <p className="text-xl font-light">{offline || error ? "No results" : "Reading the menus"}</p>}
              {wantsNearby(query) && !data?.where && !spot && (
                <p className="mt-1 text-muted">Name a town, or press “Use my location”, to sort these by distance.</p>
              )}
            </div>
            <label className="flex max-w-full flex-wrap items-center gap-2 text-muted">
              Sort
              <select
                value={filters?.sort ?? "match"}
                onChange={(event) => go({ sort: event.target.value })}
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

          {!data && (offline || error) ? (
            <div className="py-16">
              <p className="display text-5xl md:text-7xl">Kitchen’s closed</p>
              <p className="mt-5 max-w-lg text-lg font-light">
                {offline
                  ? "The search service is not running, so real restaurants cannot be looked up right now."
                  : error}
              </p>
            </div>
          ) : !data ? (
            <Placeholder />
          ) : results.length === 0 ? (
            <Nothing data={data} chips={chips.length} alert={query ? `/alerts?${alertParams(params)}` : null} onReset={() => swap(() => go(Object.fromEntries(chips.map((c) => [c.key, cleared(c.key)]))))} onTry={(q) => swap(() => go({ q, near: null, box: null }))} />
          ) : (
            <ol ref={list} className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
              {results.map((result, index) => (
                <PlaceRow
                  key={result.place.id}
                  result={result}
                  rank={index + 1}
                  compact={onMap}
                  heading={index === firstRelated ? "Close, but a different cut" : undefined}
                  active={onMap && active === result.place.id}
                  onPoint={onMap ? setPointed : undefined}
                />
              ))}
            </ol>
          )}
          {data && results.length < data.total && (
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <button type="button" className="btn" onClick={fetching ? undefined : showMore} aria-disabled={fetching}>
                {fetching ? "Loading" : `Show ${Math.min(30, data.total - results.length)} more`}
              </button>
              <p className="tabular text-muted">
                Showing {results.length} of {data.total}
              </p>
            </div>
          )}
          {data && !browsing && <UnreadList places={data.unread} total={data.unreadTotal} cut={cut} without={data.without} />}
          {data && browsing && data.unreadTotal > 0 && (
            <UnreadList places={data.unread} total={data.unreadTotal} cut="a package that fits" without={0} />
          )}
        </section>

        {onMap && (
          <PlaceMap
            points={data?.points ?? []}
            chosen={active}
            boxed={boxed}
            className="h-[62dvh] max-lg:order-1 lg:sticky lg:top-20 lg:h-[calc(100dvh-6rem)] lg:self-start"
            onChoose={choose}
            onArea={([south, north, west, east]) =>
              go({ box: [south, north, west, east].map((edge) => edge.toFixed(3)).join(","), near: null })
            }
            preview={
              chosenPoint && (
                <PointPreview point={chosenPoint} onClose={() => setChosen(null)}>
                  <p>
                    {[
                      chosenPoint.kind === "unread" && "Serves sushi. We have no menu for it yet.",
                      chosenResult && townOf(chosenResult.place),
                      chosenResult?.lines?.[0]?.name,
                      chosenPoint.perPiece != null && `${formatPriceShort(chosenPoint.perPiece)} a piece`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                    {chosenResult && <OpenNow hours={chosenResult.place.hours} />}
                  </p>
                  <OrderingLine formats={chosenPoint.formats} className="mt-1" />
                </PointPreview>
              )
            }
          />
        )}
      </div>
    </div>
  );
}

function Summary({ data, browsing, loading }: { data: PlaceSearch; browsing: boolean; loading: boolean }) {
  const { total, craving, where } = data;
  const direct = data.points.filter((p) => p.kind === "match").length;
  const cousins = total - direct;
  const place = where ? ` ${where.label === "your location" ? "near you" : where.kind === "point" ? `near ${where.label}` : `in ${where.label}`}` : "";
  return (
    <>
      <p className="text-xl font-light">
        {!data.answerable
          ? "No matches"
          : browsing
            ? `${plural(total, "restaurant")}${place}`
            : total === 0
              ? `No menu we read lists it${place}`
              : direct
                ? `${plural(direct, "restaurant")}${place} with ${listCuts(craving, 4)}${data.preparation ? `, ${data.preparation}` : ""} on the menu${cousins ? `, and ${cousins} with something close` : ""}`
                : `Only close matches${place}`}
        {loading && <span className="sr-only">, updating</span>}
      </p>
      {total > 0 && (
        <p className="mt-1 text-muted">
          Menus are read by software from each restaurant’s own site. Prices change, so check before you go.
        </p>
      )}
      {(data.unconfirmed ?? 0) > 0 && (
        <p className="mt-1 text-muted">
          We do not know whether {plural(data.unconfirmed!, "more sushi place")} here {data.unconfirmed === 1 ? "sells" : "sell"} it {WAYS[data.filters.mode ?? "any"]}, so {data.unconfirmed === 1 ? "it is" : "they are"} left out.
        </p>
      )}
      {data.allOf && <p className="mt-1 text-muted">Each of these menus lists all of them.</p>}
      {data.absent.length > 0 && <p className="mt-1 text-muted">Menus here are not searched for {midSentence(data.absent.join(" or "))}. These are the closest.</p>}
      {data.excluded.length > 0 && (
        <p className="mt-1 text-muted">Left out: {listCuts(data.excluded, 7)}. This goes by name only, so ask the restaurant about allergies.</p>
      )}
      {(data.understood ?? []).length > 0 && <p className="mt-1 text-muted">Also read as: {data.understood!.join(", ")}</p>}
      {data.unknown.length > 0 && data.answerable && <p className="mt-1 text-muted">Ignored, not on the craving map: {data.unknown.join(", ")}</p>}
    </>
  );
}

function Nothing({ data, chips, alert, onReset, onTry }: { data: PlaceSearch; chips: number; alert: string | null; onReset: () => void; onTry: (query: string) => void }) {
  return (
    <div className="py-14">
      <p className="display text-5xl md:text-7xl">{data.answerable ? "Nothing fits yet" : "Not on the menu"}</p>
      <p className="mt-5 max-w-lg text-lg font-light wrap-anywhere">
        {!data.answerable
          ? "That is not a fish, a cut or a place we know. Try a fish, how it should taste, or a town."
          : data.without > 0
            ? `We read ${plural(data.without, "menu")} here and none lists it${chips ? " with these filters" : ""}. That does not mean nobody has it.`
            : "We have not read a menu here that answers this."}
      </p>
      {chips > 0 && (
        <button type="button" className="btn mt-8" onClick={onReset}>
          Clear filters
        </button>
      )}
      {/* Nobody has it today, but a menu may add it, and an alert is the way to hear about that. */}
      {data.answerable && alert && (
        <p className="mt-6">
          <Link href={alert} className="link text-lg">
            Tell me when a menu has it
          </Link>
        </p>
      )}
      <div className="mt-8">
        <p className="text-muted">Try one of these</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {TRY.map((example) => (
            <li key={example}>
              <button type="button" className="chip text-left" onClick={() => onTry(example)}>
                {example}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Placeholder() {
  return (
    <div aria-hidden="true" className="min-h-dvh animate-pulse">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="grid grid-cols-[1fr_auto] gap-x-6 border-b border-line py-7">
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
