"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { OpenNow } from "@/components/places/open-now";
import { Pick } from "@/components/places/pick";
import { WhereField } from "@/components/places/where-field";
import { ApiError } from "@/lib/api";
import { formatAgo, formatPrice, plural } from "@/lib/format";
import { linePrice, townOf, type PlaceSearch } from "@/lib/places";
import { toast, undoable } from "@/lib/toast";
import { useApi } from "@/lib/use-api";
import { visitorApi } from "@/lib/visitor";
import { markFindsRead, MILES, PRICES, refreshFinds, useFinds, watchNote, type Find, type Watch } from "@/lib/watches";

const EXAMPLES = ["Otoro", "Hokkaido uni", "Bluefin tuna", "Salmon belly"];
const KEYS = ["near", "mi", "pc", "style"] as const;
const messageOf = (error: unknown) => (error instanceof ApiError ? (error.offline ? "The service is not running, so alerts cannot be saved right now." : error.message) : "Something went wrong. Try again.");

export function WatchView() {
  const search = useSearchParams();
  const [query, setQuery] = useState(() => search.get("q") ?? "");
  const [params, setParams] = useState<Record<string, string>>(() => Object.fromEntries(KEYS.flatMap((k) => (search.get(k) && search.get(k) !== "any" ? [[k, search.get(k)!]] : []))));
  const [watches, setWatches] = useState<Watch[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void visitorApi<Watch[]>("/watches").then(setWatches, () => setOffline(true));
    void refreshFinds();
  }, []);

  const change = (patch: Record<string, string | null>) => {
    setProblem(null);
    setParams((now) => Object.fromEntries(Object.entries({ ...now, ...patch }).filter((pair): pair is [string, string] => Boolean(pair[1]))));
  };

  const written = query.trim();
  const today = useApi<PlaceSearch>(written ? `/places/search?${new URLSearchParams({ q: written, mode: "alacarte", ...params })}` : null, 250);
  const matching = today.data?.results.filter((r) => r.match !== "related").length ?? 0;

  // An area like a county is watched as a whole, so there is nothing to measure from.
  const area = today.data?.where?.kind === "area";

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setProblem(null);
    try {
      const watch = await visitorApi<Watch>("/watches", "POST", { query: written, params: area ? { ...params, mi: undefined } : params });
      setWatches([watch, ...(watches ?? [])]);
      heading.current?.focus({ preventScroll: true });
      setQuery("");
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setSaving(false);
    }
  }

  async function remove(watch: Watch) {
    try {
      await visitorApi(`/watches/${watch.id}`, "DELETE");
    } catch (error) {
      // Said where the eye is, not under the form at the top of the page, which may be out of view.
      toast(`The alert for “${watch.query}” was not removed. ${messageOf(error)}`);
      return;
    }
    heading.current?.focus({ preventScroll: true });
    setWatches((now) => now?.filter((w) => w.id !== watch.id) ?? null);
    void refreshFinds();
    undoable(`Removed the alert for “${watch.query}”`, async () => {
      const back = await visitorApi<Watch>(`/watches/${watch.id}/restore`, "POST");
      setWatches((now) => [...(now ?? []), back].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      void refreshFinds();
    });
  }

  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display max-w-[12ch] text-page">Know when it lands</h1>
      <p className="quiet mt-6 max-w-[44ch] text-lead!">Save a craving. You see it here when a real menu adds it, or charges less than before.</p>

      {/* The place field is a form of its own, so this one ends after the craving and the button refers to it. */}
      <div className="mt-12 max-w-3xl">
        <form id="alert" onSubmit={save}>
        <label htmlFor="watch" className="text-muted">
          What should it watch for?
        </label>
        <input
          ref={field}
          id="watch"
          required
          autoComplete="off"
          maxLength={200}
          spellCheck={false}
          placeholder="Otoro"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setProblem(null);
          }}
          className="display w-full border-b-2 border-soy bg-transparent py-2 text-section leading-none outline-none placeholder:text-example focus:border-glaze"
        />
        </form>
        {written ? (
          <p className="mt-4 min-h-6" aria-live="polite">
            {today.data
              ? !today.data.craving.length
                ? "Name a fish or a cut, so there is something to watch for."
                : matching
                  ? `On ${plural(matching, "menu")} already${today.data.total > today.data.results.length ? " or more" : ""}. You hear about new ones and lower prices.`
                  : "On no menu we have read yet"
              : today.loading && "Checking the menus"}
          </p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <button key={example} type="button" className="chip min-h-11" onClick={() => {
                  // The examples give way to a note once there is a craving, so focus goes to the field it filled in.
                  setQuery(example);
                  field.current?.focus();
                }}>
                {example}
              </button>
            ))}
          </div>
        )}
        <div className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          {/* Only a named place is saved. Where the visitor is stays in the browser. */}
          <WhereField near={params.near ?? ""} label={today.data?.where?.label ?? null} located={false} onNear={(near) => change({ near, mi: near ? (params.mi ?? "10") : null })} named />
          <Pick label="Distance" value={area ? "" : (params.mi ?? "")} disabled={!params.near || area} why={area ? "The whole area is watched" : "Name a town to set one"} none={area ? "Whole area" : "Any"} options={MILES.map((mi) => [mi, `${mi} miles`])} onPick={(mi) => change({ mi })} />
          <Pick label="Most for a piece" value={params.pc ?? ""} none="Any price" options={PRICES.map((pc) => [pc, `$${pc}`])} onPick={(pc) => change({ pc })} />
        </div>
        <p role="status" className="mt-4 font-medium text-akami empty:hidden">
          {offline ? "The service is not running, so alerts cannot be saved right now." : problem}
        </p>
        <button type="submit" form="alert" className="btn mt-6" disabled={offline} aria-disabled={saving}>
          {saving ? "Saving" : "Save alert"}
        </button>
      </div>

      <div className="mt-20 grid gap-16 lg:grid-cols-2 lg:gap-20">
        <section aria-labelledby="saved">
          <h2 ref={heading} id="saved" tabIndex={-1} className="border-b border-soy pb-4 text-xl font-light outline-none">
            {watches?.length ? `Watching for ${plural(watches.length, "craving")}` : watches ? "No alerts yet" : offline ? "Saved alerts" : "Loading your alerts"}
          </h2>
          <ul>
            {watches?.map((watch) => (
              <li key={watch.id} className="flex items-start justify-between gap-6 border-b border-line py-5">
                <div className="min-w-0">
                  <h3 className="display text-card wrap-anywhere">{watch.query}</h3>
                  <p className="mt-2 text-muted">
                    {watchNote(watch.params)}.{" "}
                    {watch.matchingNow ? (
                      <Link href={`/search?${new URLSearchParams({ q: watch.query, ...watch.params })}`} className="link text-soy">
                        {plural(watch.matchingNow, "dish", "dishes")} on menus now
                      </Link>
                    ) : (
                      "On no menu yet"
                    )}
                  </p>
                </div>
                <button type="button" className="chip min-h-11 shrink-0" aria-label={`Remove the alert for ${watch.query}`} onClick={() => void remove(watch)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-6 max-w-md text-sm text-muted">Kept for this browser only. Nothing is emailed or texted. Menus are not read on a schedule yet, so news comes after the next reading.</p>
        </section>
        <FoundList />
      </div>
      <p className="mt-16 text-muted">
        Want to see one go off?{" "}
        <Link href="/demo/alerts" className="link">
          Try it on sample menus
        </Link>
      </p>
    </div>
  );
}

function FoundList() {
  const found = useFinds();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section aria-labelledby="inbox">
      <div className="flex items-baseline justify-between gap-4 border-b border-soy pb-4">
        <h2 ref={heading} id="inbox" tabIndex={-1} className="scroll-mt-24 text-xl font-light outline-none">
          {found?.unread ? `${found.unread} new` : "Found for you"}
        </h2>
        {found && found.unread > 0 && (
          <button
            type="button"
            className="link min-h-8"
            onClick={() => {
              // The button goes once everything is seen, so focus stays with the list it changed.
              heading.current?.focus({ preventScroll: true });
              void markFindsRead();
            }}
          >
            Mark as seen
          </button>
        )}
      </div>
      {found?.finds.length ? (
        <ul>
          {found.finds.map((find) => (
            <FindRow key={find.id} find={find} />
          ))}
        </ul>
      ) : (
        <p className="mt-5 text-muted">Nothing yet. What is on menus today does not count as news.</p>
      )}
    </section>
  );
}

function FindRow({ find: { place, line, reason, before, query, foundAt, read } }: { find: Find }) {
  return (
    <li className={`flex items-baseline justify-between gap-6 border-b border-line py-4 ${read ? "" : "border-l-4 border-l-akami pl-4"}`}>
      <div className="min-w-0 wrap-anywhere">
        <p className="text-lg">
          {!read && <span className="sr-only">New: </span>}
          {line.name}
        </p>
        <p className="text-sm text-muted">
          <Link href={`/places/${place.id}`} className="link">
            {place.name}
          </Link>
          , {townOf(place)}
          <OpenNow hours={place.hours} />. For “{query}”, {formatAgo(foundAt, new Date())}
        </p>
      </div>
      <p className="tabular shrink-0 text-right">
        <span className={line.price == null ? "text-sm text-muted" : "font-medium text-akami"}>{linePrice(line)}</span>
        <span className="block text-sm text-muted">{reason === "cheaper" && before != null ? `Was ${formatPrice(before)}` : "New on the menu"}</span>
      </p>
    </li>
  );
}
