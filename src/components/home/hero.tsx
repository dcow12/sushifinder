"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { Nigiri } from "@/components/art/nigiri";
import { describeFilters, listCuts, netaFor, summarizeResults } from "@/lib/describe";
import { parseQuery } from "@/lib/parse-query";
import { DEFAULT_FILTERS, search } from "@/lib/search";

const EXAMPLE = "Bluefin fatty tuna";
const SUGGESTIONS = ["Uni under $10", "Salmon belly nigiri", "Unlimited bluefin within 20 miles for under $70"];

/** Mid-sentence case that leaves AYCE alone. */
const lowerFirst = (text: string) =>
  text.startsWith("AYCE") ? text : text[0].toLowerCase() + text.slice(1);

export function Hero({ stats }: { stats: { value: number; label: string }[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const query = useDeferredValue(text.trim() || EXAMPLE);

  const { parsed, reading, outcome } = useMemo(() => {
    const parsed = parseQuery(query);
    const filters = { ...DEFAULT_FILTERS, ...parsed.filters };
    const { results } = search(parsed, filters);
    return {
      parsed,
      reading: [listCuts(parsed.cuts), ...describeFilters(filters).map((c) => lowerFirst(c.label))].filter(Boolean),
      outcome: summarizeResults(results),
    };
  }, [query]);

  const neta = netaFor(parsed);

  return (
    <section className="relative flex min-h-[calc(100svh-6.25rem)] flex-col overflow-hidden">
      <div className="wrap relative flex flex-1 flex-col pt-6 md:pt-8">
        <h1 className="display relative z-10 text-[clamp(3.9rem,min(13.4vw,23svh),13rem)]">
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
              placeholder={EXAMPLE}
              value={text}
              onChange={(event) => setText(event.target.value)}
              className="min-w-0 flex-1 bg-transparent px-3 text-lg outline-none placeholder:text-muted sm:px-4 sm:text-xl"
            />
            <button type="submit" className="btn max-xs:px-5">
              Search
            </button>
          </form>
          <p className="mt-4 min-h-[3.25rem] text-[1.0625rem] leading-relaxed" aria-live="polite">
            {outcome ? (
              <>
                Reads as {reading.join(", ") || "everything on the menu"}.{" "}
                <span className="text-akami">{outcome}.</span>
              </>
            ) : (
              <>Nothing in the sample menus matches that yet. Try a fish, a cut or a price.</>
            )}
          </p>
        </div>

        <div
          className="pointer-events-none relative z-0 -mr-[12vw] ml-auto mt-2 w-[92vw] max-w-[25rem] self-end md:absolute md:bottom-[-1.2%] md:right-[-5vw] md:m-0 md:w-[min(56vw,98svh)] md:max-w-[62rem]"
        >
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
          <dl className="flex gap-8 lg:text-right">
            {stats.map((stat) => (
              <div key={stat.label} className="flex flex-col-reverse">
                <dt className="text-sm text-muted">{stat.label}</dt>
                <dd className="display tabular text-[2.5rem] text-akami">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
