"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { areas, type AreaKind, type Coverage } from "@/lib/coverage";
import { plural } from "@/lib/format";

const FIRST = 25;

/** Counts by county or city, to look a place up in. */
export function AreaTable({ coverage }: { coverage: Coverage }) {
  const id = useId();
  const [kind, setKind] = useState<AreaKind>("counties");
  const [state, setState] = useState("");
  const [text, setText] = useState("");
  const [all, setAll] = useState(false);
  const found = areas(coverage, kind, state, text);
  const shown = all ? found : found.slice(0, FIRST);
  const body = useRef<HTMLTableSectionElement>(null);

  return (
    <div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div role="group" aria-label="Count by" className="flex gap-2">
          {(["counties", "cities"] as const).map((k) => (
            <button key={k} type="button" className="chip min-h-11" data-on={kind === k} aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k === "counties" ? "Counties" : "Cities"}
            </button>
          ))}
        </div>
        <div role="group" aria-label="State" className="flex gap-2">
          {coverage.states.map((s) => (
            <button
              key={s.state}
              type="button"
              className="chip min-h-11"
              data-on={state === s.state}
              aria-pressed={state === s.state}
              onClick={() => setState(state === s.state ? "" : s.state)}
            >
              {/* The name starts with the letters on screen, so saying "click VA" works with voice control. */}
              {s.state}
              <span className="sr-only"> ({s.name})</span>
            </button>
          ))}
        </div>
        <div className="min-w-48 flex-1">
          <label htmlFor={id} className="text-sm text-muted">
            {kind === "counties" ? "Find a county or independent city" : "Find a city"}
          </label>
          <input
            id={id}
            type="search"
            enterKeyHint="search"
            value={text}
            autoComplete="off"
            onChange={(event) => setText(event.target.value)}
            className="block min-h-11 w-full border-b-2 border-soy bg-transparent text-lg outline-none focus:border-glaze"
          />
        </div>
      </div>
      <p className="mt-4 text-sm text-muted" aria-live="polite">
        {plural(found.length, "area")}, {found.filter((a) => !a.sushi).length} with no sushi place found
      </p>
      <table className="mt-3 w-full border-t border-soy text-left">
        {/* Screen readers announce a table by its caption when they reach it, so it says what is counted and where. */}
        <caption className="sr-only">
          Sushi places by {kind === "counties" ? "county or independent city" : "city"}
          {state ? ` in ${coverage.states.find((s) => s.state === state)?.name ?? state}` : ""}
        </caption>
        <thead>
          <tr className="text-sm text-muted">
            <th scope="col" className="py-2 font-normal">{kind === "counties" ? "County or independent city" : "Postal city"}</th>
            <th scope="col" className="py-2 pl-4 text-right font-normal">Sushi</th>
            <th scope="col" className="py-2 pl-4 text-right font-normal">Other Japanese</th>
          </tr>
        </thead>
        <tbody ref={body}>
          {/* An empty table under its headings reads as still loading, so it says that nothing matches. */}
          {found.length === 0 && (
            <tr className="border-t border-line">
              <td colSpan={3} className="py-4 text-muted">
                {text.trim() ? `No ${kind === "counties" ? "county or independent city" : "city"} matches “${text.trim()}”${state ? ` in ${state}` : ""}.` : "No areas to show."}
              </td>
            </tr>
          )}
          {shown.map((area) => (
            <tr key={`${area.state}${area.name}`} className="border-t border-line">
              <th scope="row" className="py-2.5 font-normal">
                <Link href={`/search?near=${encodeURIComponent(`${area.name}, ${area.state}`)}`} className="link">
                  {area.name}
                </Link>
                , {area.state}
              </th>
              <td className={`tabular py-2.5 pl-4 text-right font-medium ${area.sushi ? "" : "text-muted"}`}>{area.sushi || "None found"}</td>
              <td className="tabular py-2.5 pl-4 text-right text-muted">{area.japanese}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {found.length > shown.length && (
        <button
          type="button"
          className="chip mt-5 min-h-11"
          onClick={() => {
            // The button goes once everything shows, so reading carries on at the first new row.
            flushSync(() => setAll(true));
            body.current?.rows[FIRST]?.querySelector("a")?.focus();
          }}
        >
          Show all {found.length}
        </button>
      )}
    </div>
  );
}
