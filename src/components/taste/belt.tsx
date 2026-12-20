"use client";

import { useMemo, useRef } from "react";
import { Nigiri } from "@/components/art/nigiri";
import { cuts, pricePerPiece } from "@/lib/catalog";
import { formatPriceShort } from "@/lib/format";
import type { Taste } from "@/lib/taste";
import type { CutId } from "@/lib/types";
import { useCatalog } from "@/lib/use-catalog";
import { rate } from "@/lib/use-taste";

/** Plates people know come round first, spread over the kinds of fish. */
const FIRST: CutId[] = ["salmon", "akami", "otoro", "unagi", "hamachi", "ebi", "uni", "salmon-belly", "ikura", "tai", "tamago", "hotate"];
const ORDER = [...cuts].sort((a, b) => {
  const at = (id: CutId) => (FIRST.includes(id) ? FIRST.indexOf(id) : FIRST.length);
  return at(a.id) - at(b.id);
});

/** Belt restaurants price by the colour of the plate, so the rims here do too. */
const RIMS = [
  { upTo: 4, name: "pink", color: "var(--color-chutoro)" },
  { upTo: 8, name: "red", color: "var(--color-akami)" },
  { upTo: Infinity, name: "gold", color: "#c9973f" },
];

export function Belt({ taste }: { taste: Taste }) {
  const { items } = useCatalog();
  const belt = useRef<HTMLUListElement>(null);
  const from = useMemo(() => {
    const lowest = new Map<CutId, number>();
    for (const item of items) lowest.set(item.cut, Math.min(lowest.get(item.cut) ?? Infinity, pricePerPiece(item)));
    return lowest;
  }, [items]);

  const turn = (direction: 1 | -1) =>
    belt.current?.scrollBy({ left: direction * belt.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <section aria-label="Plates to rate" className="on-dark mt-10 bg-soy text-blush md:mt-14">
      <ul ref={belt} className="belt" tabIndex={-1}>
        {ORDER.map((cut) => {
          const price = from.get(cut.id);
          const rim = RIMS.find((r) => (price ?? 0) < r.upTo)!;
          const verdict = taste.ratings[cut.id];
          return (
            <li key={cut.id} className="belt-slot" data-verdict={verdict}>
              <div className="belt-plate" style={{ "--rim": rim.color } as React.CSSProperties}>
                <Nigiri neta={cut.neta} simple className="relative w-[86%]" />
              </div>
              <h2 className="mt-5 text-xl font-medium">{cut.label}</h2>
              <p className="mt-0.5 min-h-12 text-[0.9375rem] leading-snug text-chutoro">{cut.note}</p>
              <div className="mt-3 flex justify-center gap-1.5">
                <button
                  type="button"
                  className="chip min-h-11"
                  aria-pressed={verdict === "love"}
                  data-on={verdict === "love"}
                  aria-label={`I love ${cut.label}`}
                  onClick={() => rate(cut.id, "love")}
                >
                  Love it
                </button>
                <button
                  type="button"
                  className="chip min-h-11"
                  aria-pressed={verdict === "no"}
                  data-on={verdict === "no"}
                  aria-label={`I pass on ${cut.label}`}
                  onClick={() => rate(cut.id, "no")}
                >
                  Pass
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="wrap flex flex-wrap items-center justify-between gap-x-8 gap-y-4 pb-6">
        <p className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.9375rem] text-chutoro">
          Lowest price a piece:
          {RIMS.map((rim, index) => (
            <span key={rim.name} className="flex items-center gap-2">
              <span
                className="size-4 rounded-full border-4 bg-shari"
                style={{ borderColor: rim.color }}
                aria-hidden="true"
              />
              {index === RIMS.length - 1
                ? `${formatPriceShort(RIMS[index - 1].upTo)} and up`
                : `under ${formatPriceShort(rim.upTo)}`}
            </span>
          ))}
        </p>
        <div className="flex gap-1.5 max-sm:hidden">
          {([-1, 1] as const).map((direction) => (
            <button
              key={direction}
              type="button"
              className="chip chip-dark size-11 justify-center p-0"
              aria-label={direction === 1 ? "Next plates" : "Previous plates"}
              onClick={() => turn(direction)}
            >
              <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d={direction === 1 ? "m6 2 6 6-6 6" : "M10 2 4 8l6 6"} />
              </svg>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
