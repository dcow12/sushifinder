"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { Nigiri } from "@/components/art/nigiri";
import { describeFilters, listCuts, netaFor } from "@/lib/describe";
import { parseQuery } from "@/lib/parse-query";
import { formatPrice, lowerFirst, plural } from "@/lib/format";
import type { PlaceSearch } from "@/lib/places";
import { DEFAULT_FILTERS } from "@/lib/search";
import { useApi } from "@/lib/use-api";

const EXAMPLE = "Bluefin fatty tuna";
const SUGGESTIONS = ["Otoro in DC", "Uni in Northern Virginia", "AYCE sushi under $40"];

function outcomeOf({ total, points, spread, where }: PlaceSearch): string {
  const direct = points.filter((point) => point.kind === "match").length;
  const place = where ? ` ${where.kind === "point" ? "near" : "in"} ${where.label}` : "";
  if (!direct) return total ? `Only close matches${place}` : `On no menu we have read${place}`;
  const least = Math.min(...(spread.pieces ?? []));
  return `On ${plural(direct, "real menu")}${place}${Number.isFinite(least) ? `, from ${formatPrice(least)} a piece` : ""}`;
}

export function Hero({ stats }: { stats: { value: number; label: string }[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const query = useDeferredValue(text.trim() || EXAMPLE);

  const { parsed, filters } = useMemo(() => {
    const parsed = parseQuery(query);
    return { parsed, filters: { ...DEFAULT_FILTERS, ...parsed.filters } };
  }, [query]);

  // The fish shows at once. What real menus have follows from the service.
  const { data, loading, offline } = useApi<PlaceSearch>(`/places/search?q=${encodeURIComponent(query)}`, 220);
  const found = loading ? null : data;
  const cuts = parsed.cuts.length ? parsed.cuts : ((found?.craving ?? []) as typeof parsed.cuts);
  const reading = [listCuts(cuts), ...describeFilters(filters).map((c) => lowerFirst(c.label))].filter(Boolean);
  const outcome = found && outcomeOf(found);
  const neta = netaFor({ cuts });

  return (
    <section className="relative flex min-h-[calc(100svh-6.25rem)] flex-col overflow-hidden">
      <div className="wrap relative flex flex-1 flex-col pt-6 md:pt-8">
        <h1 className="display relative z-10 text-[clamp(4.6rem,min(13.4vw,23svh),13rem)]">
          Find exactly
          <br />
          what you&rsquo;re
          <br />
          craving
        </h1>

        <div className="relative z-10 mt-7 max-w-[35rem] md:mt-9">
          <form
            action="/search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              router.push(`/search?q=${encodeURIComponent(text.trim() || EXAMPLE)}`);
            }}
            className="flex rounded-lg bg-shari p-1.5 ring-1 ring-soy focus-within:ring-[3px] focus-within:ring-glaze"
          >
            <label htmlFor="craving" className="sr-only">
              What are you craving?
            </label>
            <input
              id="craving"
              name="q"
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              maxLength={200}
              spellCheck={false}
              placeholder={EXAMPLE}
              value={text}
              onChange={(event) => setText(event.target.value)}
              className="min-w-0 flex-1 bg-transparent px-3 text-lg outline-none placeholder:text-muted sm:px-4 sm:text-xl"
            />
            <button type="submit" className="btn max-sm:px-[min(1.75rem,5vw)]">
              Search
            </button>
          </form>
          <div className="mt-4 flex flex-col items-start gap-x-6 gap-y-3 md:pb-5 lg:flex-row lg:pb-1">
            <p className="min-h-[3.25rem] text-pretty md:max-lg:max-w-80 lg:min-h-[4.875rem] lg:flex-1 text-base leading-relaxed" aria-live="polite">
              {found && !found.answerable ? (
                <>That is not a fish, a cut or a place we know. Try how it should taste.</>
              ) : (
                <>
                  {reading.length > 0 && `Reads as ${reading.join(", ")}. `}
                  <span className="text-akami">{outcome ?? (loading ? "Asking real menus" : offline ? "The menus cannot be reached right now" : "")}</span>
                </>
              )}
            </p>
            <Link href="/omakase" className="chip min-h-[3.25rem] shrink-0 bg-chutoro px-5 font-semibold hover:bg-blush">
              Test omakase prices by area
            </Link>
          </div>
        </div>

        {/* Runs past the page margin on the right, and stops short of the search field on the left. */}
        <div className="pointer-events-none relative z-0 -mr-[12vw] ml-auto mt-2 w-[92vw] max-w-[25rem] self-end [--out:calc(5vw+max(0px,(100vw-88rem)/4))] md:absolute md:bottom-[-1.2%] md:right-[calc(-1*var(--out))] md:m-0 md:w-[min(56vw,98svh)] md:max-w-[62rem] lg:max-w-[min(62rem,calc(100%+var(--out)-38rem))]">
          <div key={neta} className="place">
            <Nigiri neta={neta} className="block w-full" />
          </div>
        </div>
      </div>

      <div className="wrap relative z-10 bg-otoro">
        <div className="flex flex-col gap-6 border-t border-soy py-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {SUGGESTIONS.map((suggestion) => (
              <Link key={suggestion} href={`/search?q=${encodeURIComponent(suggestion)}`} className="chip">
                {suggestion}
              </Link>
            ))}
          </div>
          <dl className="flex flex-wrap gap-x-[min(2rem,5vw)] gap-y-3 lg:text-right">
            {stats.map((stat) => (
              <div key={stat.label} className="flex flex-col-reverse">
                <dt className="text-sm text-muted">{stat.label}</dt>
                <dd className="display tabular text-[2.5rem] text-akami">{stat.value.toLocaleString("en-US")}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
