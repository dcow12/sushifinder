"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Sushi } from "@/components/art/sushi";
import { ApiError, type ApiSearchResponse } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { getCut } from "@/lib/catalog";
import { describeFilters, listCuts, netaFor } from "@/lib/describe";
import { formatPrice, midSentence, plural } from "@/lib/format";
import { parseQuery } from "@/lib/parse-query";
import { search as searchMenus } from "@/lib/search";
import { readSearchState, writeSearchParams } from "@/lib/search-params";
import type { Filters } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { refreshInbox } from "@/lib/inbox";
import { toast, undoable } from "@/lib/toast";
import { visitorApi } from "@/lib/visitor";
import { Deliveries } from "./deliveries";
import { PreviewPlate } from "./preview-plate";

type Alert = components["schemas"]["Alert"];
type Params = Record<string, string>;

const EXAMPLES = ["Kinmedai within 15 miles", "Hokkaido uni", "Torched fish with crispy skin"];

/** Filters that came along from the search page. Only those a single dish can meet. */
const carried = (params: URLSearchParams): Params =>
  Object.fromEntries(["mi", "pc", "style"].flatMap((key) => (params.get(key) ? [[key, params.get(key)!]] : [])));

const stateFor = (query: string, params: Params) => readSearchState(new URLSearchParams({ q: query, ...params }));

const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : "Something went wrong. Try again.";

export function AlertsView() {
  const search = useSearchParams();
  const [query, setQuery] = useState(() => search.get("q") ?? "");
  const [params, setParams] = useState<Params>(() => carried(search));
  const [seasonalOnly, setSeasonalOnly] = useState(false);
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  /** For buttons that go away when pressed: carry on at the next thing to do. */
  const next = (change: () => void) => {
    submit.current?.focus({ preventScroll: true });
    change();
  };
  const [offline, setOffline] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = () =>
    visitorApi<Alert[]>("/alerts").then(
      (found) => {
        setAlerts(found);
        setOffline(false);
      },
      () => setOffline(true),
    );
  useEffect(() => void load(), []);

  const { parsed, filters } = stateFor(query, params);
  const packages = filters.mode === "ayce";
  const written = query.trim() !== "";
  const byMeaning = parsed.cuts.length === 0 && parsed.unknown.length > 0;
  // What menus already have, so nobody waits for something they could eat today. The map
  // answers at once, then the service, which also knows imported menus and meaning.
  const single: Filters = { ...filters, mode: "alacarte" };
  const remote = useApi<ApiSearchResponse>(
    written && !packages ? `/search?${writeSearchParams(query, single)}` : null,
    180,
  );
  const known = !remote.loading && remote.data ? remote.data.results : searchMenus(parsed, single).results;
  const lines = known.flatMap((r) =>
    r.kind === "piece" && r.match !== "related" && (!seasonalOnly || r.item.seasonal) ? [r] : [],
  );
  // Crab, for one, is on no cut of the map, so waiting for it would be waiting forever.
  const hopeless =
    written &&
    !packages &&
    (remote.loading || !remote.data ? parsed.cuts.length === 0 && parsed.absent.length > 0 : !remote.data.answerable);
  const status = hopeless
    ? "Nothing to wait for"
    : byMeaning && remote.loading
      ? "Looking by meaning"
      : lines.length
        ? `${plural(lines.length, "line")} on menus already, ${lines.length > 1 ? "from" : "at"} ${formatPrice(Math.min(...lines.map((r) => r.perPiece)))} a piece`
        : "Not on any menu yet";
  const plateName = parsed.cuts.length === 1 ? listCuts(parsed.cuts, 1) : (parsed.terms[0]?.label ?? query.trim());
  const notes = [
    ...describeFilters({ ...filters, mode: "any", maxAycePrice: null }).map((c) => c.label),
    ...(seasonalOnly ? ["Seasonal only"] : []),
  ];

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setProblem(null);
    try {
      const alert = await visitorApi<Alert>("/alerts", "POST", { query, params, seasonalOnly });
      setAlerts([alert, ...(alerts ?? [])]);
      heading.current?.focus({ preventScroll: true });
      setQuery("");
      setParams({});
      setSeasonalOnly(false);
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setSaving(false);
    }
  }

  async function remove(alert: Alert) {
    try {
      await visitorApi(`/alerts/${alert.id}`, "DELETE");
      // The row is about to go, and focus should not go with it.
      heading.current?.focus({ preventScroll: true });
      setAlerts((current) => current?.filter((a) => a.id !== alert.id) ?? null);
      void refreshInbox();
      undoable(`Removed the alert for “${alert.query}”`, async () => {
        const back = await visitorApi<Alert>(`/alerts/${alert.id}/restore`, "POST");
        // It returns to its old place in the list.
        setAlerts((current) => [...(current ?? []), back].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
        void refreshInbox();
      });
    } catch (error) {
      // Said where the eye is, not in the form at the top of the page, which may be out of view.
      toast(`The alert for “${alert.query}” was not removed. ${messageOf(error)}`);
    }
  }

  return (
    <>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-20">
        <div>
          <h1 className="display max-w-[12ch] text-page">Know when it lands</h1>
          <form onSubmit={save} className="mt-12 md:mt-16">
            <label htmlFor="watch" className="text-muted">
              What should it watch for?
            </label>
            <input
              id="watch"
              required
              autoComplete="off"
              maxLength={200}
              spellCheck={false}
              placeholder="Nodoguro under $15"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setProblem(null);
              }}
              className="display w-full border-b-2 border-soy bg-transparent py-2 text-section leading-none outline-none placeholder:text-example focus:border-glaze focus:shadow-[0_4px_0_var(--color-glaze)]"
            />
            <div className="mt-4 flex min-h-10 flex-wrap items-center gap-2">
              {written ? (
                <p className="mr-2" aria-live="polite">
                  {hopeless ? (
                    "No cut on the craving map fits that, so an alert would never match. Try a fish, a cut or a taste."
                  ) : (
                    <>
                      {parsed.cuts.length
                        ? `Watches for ${listCuts(parsed.cuts, 5)}`
                        : parsed.unknown.length
                          ? "Not a name on the craving map, so it is matched by meaning"
                          : "Watches every cut"}
                      {describeFilters({ ...filters, mode: "any", maxAycePrice: null }).map((c) => `, ${midSentence(c.label)}`)}
                      {!packages && `. ${status}`}
                    </>
                  )}
                </p>
              ) : (
                EXAMPLES.map((example) => (
                  <button key={example} type="button" className="chip" onClick={() => next(() => setQuery(example))}>
                    {example}
                  </button>
                ))
              )}
              {Object.keys(params).length > 0 && (
                <button type="button" className="chip" onClick={() => next(() => setParams({}))}>
                  Drop the filters from search
                </button>
              )}
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-4">
              <button ref={submit} type="submit" className="btn" disabled={packages || offline || hopeless} aria-disabled={saving}>
                {saving ? "Saving" : "Save alert"}
              </button>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={seasonalOnly}
                  onChange={(event) => setSeasonalOnly(event.target.checked)}
                  className="size-5 accent-akami"
                />
                Only when the menu marks it as seasonal
              </label>
            </div>
            <p role="status" className="mt-4 font-medium text-akami empty:hidden">
              {offline
                ? "The SushiFinder service is not running, so alerts cannot be saved right now."
                : packages
                  ? "Alerts watch single dishes, not AYCE packages. Leave out the AYCE part."
                  : problem}
            </p>
          </form>
        </div>
        <PreviewPlate
          name={written ? plateName : null}
          neta={parsed.cuts.length ? netaFor(parsed) : lines.length ? getCut(lines[0].cut.id).neta : null}
          style={filters.style ?? "nigiri"}
          notes={notes}
          status={status}
        />
      </div>

      <div className="mt-16 grid gap-16 md:mt-24 lg:grid-cols-[1.35fr_1fr] lg:gap-20">
        <section aria-label="Saved alerts">
          <h2 ref={heading} tabIndex={-1} className="border-b border-soy pb-4 text-xl font-light outline-none">
            {alerts?.length
              ? `Watching for ${plural(alerts.length, "craving")}`
              : alerts
                ? "No alerts yet"
                : offline
                  ? "Saved alerts"
                  : "Loading your alerts"}
          </h2>
          {alerts?.length === 0 && (
            <p className="mt-5 max-w-md text-lg font-light">
              Write it the way you would say it, with a price or a distance if that matters.
            </p>
          )}
          <ul>
            {alerts?.map((alert) => (
              <SavedAlert key={alert.id} alert={alert} onRemove={() => remove(alert)} />
            ))}
          </ul>
          <p className="mt-6 max-w-md text-sm text-muted">
            Kept for this browser only. Matches show up on the wall below and nothing is emailed or texted.
          </p>
        </section>
        <Deliveries disabled={offline} hasAlerts={Boolean(alerts?.length)} onDelivered={load} />
      </div>
    </>
  );
}

function SavedAlert({ alert, onRemove }: { alert: Alert; onRemove: () => void }) {
  const { filters } = stateFor(alert.query, alert.params);
  const notes = [
    ...describeFilters({ ...filters, mode: "any", maxAycePrice: null }).map((c) => c.label),
    ...(alert.seasonalOnly ? ["Seasonal only"] : []),
  ];
  return (
    <li className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-x-4 border-b border-line py-5 sm:gap-x-6">
      <Sushi neta={netaFor(parseQuery(alert.query))} style={filters.style ?? "nigiri"} />
      <div className="min-w-0">
        <h3 className="display text-card break-words">{alert.query}</h3>
        <p className="mt-2 text-muted">
          {notes.length > 0 && `${notes.join(", ")}. `}
          {alert.matchingNow > 0 ? (
            <Link href={`/demo/search?${new URLSearchParams({ q: alert.query, ...alert.params })}`} className="link text-soy">
              {plural(alert.matchingNow, "line")} on menus already
            </Link>
          ) : (
            "Not on any menu yet"
          )}
        </p>
      </div>
      <button type="button" className="chip" onClick={onRemove} aria-label={`Remove the alert for ${alert.query}`}>
        Remove
      </button>
    </li>
  );
}
