"use client";

import { useId, useRef, useState } from "react";
import { formatDate, formatPrice, plural } from "@/lib/format";
import { GAP_DAYS, plot, type Seen } from "@/lib/timeline";

const HEIGHT = 120;
/** Room at both ends, so the outermost dots can be tapped in full. */
const EDGE = 24;

const words = ({ price, pieces, change, on }: Seen) =>
  `${formatPrice(price)}${pieces ? ` for ${plural(pieces, "piece")}` : ""} on ${formatDate(on)}` +
  (change === null ? "" : change === 0 ? ", the same as before" : `, ${change > 0 ? "up" : "down"} ${formatPrice(Math.abs(change))}`);

/**
 * What one dish cost on each day its menu was read. A dot is a reading. A dashed
 * stretch had none, so the price in between is not known.
 */
export function PriceTimeline({ seen, name }: { seen: Seen[]; name: string }) {
  const dots = plot(seen);
  const [at, setAt] = useState(dots.length - 1);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const current = dots[Math.min(at, dots.length - 1)];
  if (!current) return null;

  const step = (to: number) => {
    const next = Math.max(0, Math.min(dots.length - 1, to));
    setAt(next);
    buttons.current[next]?.focus();
  };
  const left = (x: number) => `calc(${EDGE}px + (100% - ${EDGE * 2}px) * ${x})`;
  const top = (y: number) => EDGE + y * (HEIGHT - EDGE * 2);

  /** A finger lands near a dot more often than on it, so the closest one answers. */
  const nearest = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left - EDGE) / Math.max(1, box.width - EDGE * 2);
    const best = dots.reduce((a, b, i) => (Math.abs(b.x - x) < Math.abs(dots[a].x - x) ? i : a), 0);
    setAt(best);
  };

  return (
    <figure className="max-w-xl">
      <figcaption id={id} className="sr-only">
        Price of {name} on each day its menu was read
      </figcaption>
      <p aria-live="polite" className="tabular font-medium">
        {words(current)}
      </p>
      <div
        role="group"
        aria-labelledby={id}
        className="relative mt-2 touch-pan-y select-none rounded-md bg-shari"
        style={{ height: HEIGHT }}
        onPointerDown={nearest}
        onPointerMove={(event) => event.buttons > 0 && nearest(event)}
        onKeyDown={(event) => {
          const move = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: dots.length - 1 }[event.key];
          if (move === undefined) return;
          event.preventDefault();
          step(move);
        }}
      >
        <svg aria-hidden="true" className="absolute inset-y-0 h-full" style={{ left: EDGE, width: `calc(100% - ${EDGE * 2}px)` }} viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none">
          {dots.slice(1).map((dot, index) => (
            <line
              key={dot.on}
              x1={dots[index].x * 100}
              y1={top(dots[index].y)}
              x2={dot.x * 100}
              y2={top(dot.y)}
              stroke="var(--color-akami)"
              strokeWidth="2"
              strokeDasharray={dot.gap > GAP_DAYS ? "3 6" : undefined}
              opacity={dot.gap > GAP_DAYS ? 0.55 : 1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {dots.map((dot, index) => (
          <button
            key={dot.on}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            tabIndex={index === at ? 0 : -1}
            aria-pressed={index === at}
            aria-label={words(dot)}
            className="group absolute grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center"
            style={{ left: left(dot.x), top: top(dot.y) }}
            onFocus={() => setAt(index)}
            onClick={() => setAt(index)}
          >
            <span className="size-3.5 rounded-full border-2 border-akami bg-shari transition-transform group-aria-pressed:scale-125 group-aria-pressed:bg-akami" />
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">
        {dots.length === 1
          ? "Read once so far. The line starts with the next reading."
          : dots.some((d) => d.gap > GAP_DAYS)
            ? "A dot is a day the menu was read. Dashed stretches had no reading."
            : "A dot is a day the menu was read."}
      </p>
    </figure>
  );
}
