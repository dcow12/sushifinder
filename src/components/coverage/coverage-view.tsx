"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Contribute } from "@/components/places/contribute";
import type { Coverage } from "@/lib/coverage";
import { formatDate } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { AreaTable } from "./area-table";

const n = (value: number) => value.toLocaleString("en-US");

export function CoverageView() {
  const { data, error, offline } = useApi<Coverage>("/places/coverage");
  const [adding, setAdding] = useState(false);
  const tell = useRef<HTMLButtonElement>(null);
  if (!data)
    return (
      <div className="wrap min-h-[60dvh] py-20">
        <h1 className="display text-section">Where we have looked</h1>
        <p role="status" className="mt-5 text-lg font-light">
          {offline ? "The service is not running, so the counts cannot be shown right now." : error ? `The counts could not be loaded. ${error}` : "Counting"}
        </p>
      </div>
    );
  const { totals, overlap } = data;
  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display max-w-[14ch] text-page">Where we have looked</h1>
      <p className="quiet mt-6 max-w-[44ch] text-lead!">
        {n(totals.sushi)} sushi places in Virginia, Maryland and D.C. The list is not complete: there are probably {n(Math.round(overlap.estimatedTotal / 100) * 100)} or more.
      </p>

      <dl className="mt-14 grid gap-8 border-t border-soy pt-8 sm:grid-cols-3">
        {data.states.map((state) => (
          <div key={state.state}>
            <dt className="text-lg">{state.name}</dt>
            <dd>
              <span className="display tabular mb-2 block text-section">{n(state.sushi)}</span>
              <span className="text-muted">
                {state.counties === 1
                  ? "sushi places in the city"
                  : `sushi places. ${state.countiesWithNone} of ${state.counties} ${state.state === "VA" ? "counties and independent cities" : "counties and Baltimore city"} have none that we found`}
              </span>
            </dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="areas" className="mt-20">
        <h2 id="areas" className="mb-6 text-xl font-light">
          Look up an area
        </h2>
        <AreaTable coverage={data} />
      </section>

      <div className="mt-20 grid gap-12 lg:grid-cols-2 lg:gap-20">
        <section aria-labelledby="how">
          <h2 id="how" className="text-xl font-light">
            How it is counted
          </h2>
          <dl className="mt-5 grid gap-4">
            <Row label="Sushi place" text={data.definitions.sushi} />
            <Row label="Other Japanese" text={`${data.definitions.japanese}. There are ${n(totals.japanese)}.`} />
            <Row label="Not counted" text={`${totals.unsure} places that may have closed, and ${totals.closed} that did.`} />
            <Row
              label="Likely total"
              text={`${n(overlap.openstreetmap)} places are in OpenStreetMap, ${n(overlap.overture)} in Overture Maps and ${n(overlap.both)} in both. ${overlap.note}`}
            />
            <Row label="Counted on" text={formatDate(data.asOf)} />
          </dl>
        </section>
        <section aria-labelledby="gaps">
          <h2 id="gaps" className="text-xl font-light">
            What is likely missing
          </h2>
          <ul className="mt-5 grid gap-3">
            {data.knownGaps.map((gap) => (
              <li key={gap} className="border-b border-line pb-3">
                {gap}
              </li>
            ))}
          </ul>
          {adding ? (
            <Contribute
              kind="missing"
              onDone={() => {
                // The form goes with focus inside it, so focus goes to the button that comes back in its place.
                flushSync(() => setAdding(false));
                tell.current?.focus();
              }}
            />
          ) : (
            <button ref={tell} type="button" className="btn mt-8" onClick={() => setAdding(true)}>
              Tell us about a place
            </button>
          )}
        </section>
      </div>
    </div>
  );
}

const Row = ({ label, text }: { label: string; text: string }) => (
  <div>
    <dt className="font-medium">{label}</dt>
    <dd className="mt-0.5 text-muted">{text}</dd>
  </div>
);
