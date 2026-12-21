"use client";

import { useRef, useState } from "react";
import { formatDate, formatPrice } from "@/lib/format";
import { blindSpots, compareCheck, runs, type Axis, type Check } from "@/lib/rare";

/**
 * Every look at one menu, as a dot that can be tapped. A tap picks the closest
 * dot, because a finger is wider than the space between two of them.
 */
export function Track({ checks, axis, name }: { checks: Check[]; axis: Axis; name: string }) {
  const [at, setAt] = useState<number | null>(null);
  const dots = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = at === null ? null : checks[at];

  const nearest = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const gap = (check: Check) => Math.abs(axis.at(check.date) - x);
    setAt(checks.reduce((best, check, index) => (gap(check) < gap(checks[best]) ? index : best), 0));
  };
  const move = (event: React.KeyboardEvent) => {
    const from = at ?? checks.length - 1;
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: checks.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    dots.current[Math.max(0, Math.min(checks.length - 1, to))]?.focus();
  };

  return (
    <div className="sightings-line min-w-0">
      <div
        role="group"
        aria-label={`Checks of the menu at ${name}`}
        className="sightings-track"
        onPointerDown={nearest}
        onPointerMove={(event) => event.buttons > 0 && nearest(event)}
        onKeyDown={move}
      >
        {axis.months.map(({ label, at: left }) => (
          <i key={label} style={{ left: `${left * 100}%` }} />
        ))}
        {runs(checks).map(([from, to]) => (
          <b key={from} style={{ left: `${axis.at(from) * 100}%`, right: `${(1 - axis.at(to)) * 100}%` }} />
        ))}
        {blindSpots(checks).map(([from, to]) => (
          <u key={from} style={{ left: `${axis.at(from) * 100}%`, right: `${(1 - axis.at(to)) * 100}%` }} />
        ))}
        {checks.map((check, index) => (
          <button
            key={check.date}
            ref={(node) => {
              dots.current[index] = node;
            }}
            type="button"
            tabIndex={index === (at ?? checks.length - 1) ? 0 : -1}
            aria-pressed={index === at}
            aria-label={`${formatDate(check.date)}: ${check.perPiece ? `${formatPrice(check.perPiece)} a piece` : "not on the menu"}`}
            className="sighting-hit"
            data-side={axis.at(check.date) > 0.7 ? "left" : axis.at(check.date) < 0.3 ? "right" : "middle"}
            style={{ left: `${axis.at(check.date) * 100}%` }}
            onFocus={() => setAt(index)}
          >
            <span className="sighting-dot" data-missing={!check.onMenu} />
            <span className="sighting-tip" aria-hidden="true">
              {formatDate(check.date)}
              <strong>{check.perPiece ? `${formatPrice(check.perPiece)} a piece` : "Not on the menu"}</strong>
            </span>
          </button>
        ))}
      </div>
      <p aria-live="polite" className="tabular min-h-6 text-base">
        {chosen ? (
          <>
            <time dateTime={chosen.date} className="font-medium">
              {formatDate(chosen.date)}
            </time>
            , {compareCheck(checks, at!)}
          </>
        ) : (
          <span className="text-muted">Tap a dot for its date and price</span>
        )}
      </p>
    </div>
  );
}
