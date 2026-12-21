"use client";

import { useState } from "react";
import { getCut } from "@/lib/catalog";
import { formatPrice, formatPriceShort, midSentence } from "@/lib/format";
import type { PackagePlan } from "@/lib/optimizer";

/**
 * What the plate is worth after each piece, against the flat price. The slider
 * below doubles as the cursor, so mouse, touch and keyboard read the same values.
 */
export function PayoffChart({ plan }: { plan: PackagePlan }) {
  const { tier, plate, running, breakEvenAt } = plan;
  // Opens on the piece that pays off the package, when there is one.
  const [eaten, setEaten] = useState(
    breakEvenAt !== null && breakEvenAt <= running.length ? breakEvenAt : running.length,
  );
  if (running.length === 0) return <p className="text-lg font-light">Nothing left to order from this package.</p>;

  const cutAt = plate.flatMap((g) => Array.from({ length: g.pieces }, () => g.cut));
  const top = Math.max(tier.price, running[running.length - 1]) * 1.12;
  const worth = running[eaten - 1];
  const gap = Math.round((worth - tier.price) * 100) / 100;

  return (
    <figure>
      <figcaption>
        <p className="text-xl font-light">
          Stop after {eaten === 1 ? "one piece" : `${eaten} pieces`} and you have had{" "}
          <span className="tabular font-medium">{formatPrice(worth)}</span> worth,{" "}
          {gap >= 0 ? `${formatPrice(gap)} more than you paid` : `${formatPrice(-gap)} less than you paid`}
        </p>
        <p className="mt-1 text-muted">
          Piece {eaten} is {midSentence(getCut(cutAt[eaten - 1]).label)}
          {eaten === breakEvenAt && ", and it pays off the package"}
        </p>
      </figcaption>

      <div
        className="relative mt-6 flex h-64 items-end gap-0.5 border-b border-soy sm:h-80"
        aria-hidden="true"
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const index = Math.ceil(((event.clientX - box.left) / box.width) * running.length);
          setEaten(Math.min(running.length, Math.max(1, index)));
        }}
      >
        {running.map((total, index) => (
          <span
            key={index}
            className={`payoff-bar min-w-0 flex-1 rounded-t-[3px] transition-colors duration-150 ${index < eaten ? "bg-akami" : "bg-chutoro"}`}
            data-on={index < eaten}
            style={{ height: `${(total / top) * 100}%` }}
          />
        ))}
        <span
          className="pointer-events-none absolute inset-x-0 h-0.5 bg-glaze shadow-[0_0_0_2px_var(--color-otoro)]"
          style={{ bottom: `${(tier.price / top) * 100}%` }}
        />
        <span
          className="pointer-events-none absolute left-0 mb-2 bg-otoro pr-2 font-medium"
          style={{ bottom: `${(tier.price / top) * 100}%` }}
        >
          Package, {formatPriceShort(tier.price)}
        </span>
      </div>
      <label className="mt-2 block">
        <span className="sr-only">Pieces eaten</span>
        <input
          type="range"
          className="range"
          min={1}
          max={running.length}
          value={eaten}
          onChange={(event) => setEaten(Number(event.target.value))}
          aria-valuetext={`${eaten} pieces, worth ${formatPrice(worth)}`}
          style={{ "--at": `${((eaten - 1) / Math.max(1, running.length - 1)) * 100}%` } as React.CSSProperties}
        />
      </label>
      <p className="flex justify-between text-sm text-muted" aria-hidden="true">
        <span>First piece</span>
        <span>Piece {running.length}</span>
      </p>
    </figure>
  );
}
