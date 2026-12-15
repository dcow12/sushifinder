"use client";

import Link from "next/link";
import { useMemo, useRef } from "react";
import { Nigiri } from "@/components/art/nigiri";
import { Blank } from "@/components/blank";
import { Citation } from "@/components/citation";
import { formatPrice, formatPriceShort, lowerFirst, plural } from "@/lib/format";
import { explain, hasTaste, recommend, type Limits, type Pick, type Taste, type Verdict } from "@/lib/taste";
import { useCatalog } from "@/lib/use-catalog";
import { rate } from "@/lib/use-taste";
import { useToday } from "@/lib/use-today";

const DISTANCES = [5, 10, 15, 20];
const PRICES = [4, 6, 8, 10, 15];

export function Picks({ taste, limits, onLimits }: { taste: Taste; limits: Limits; onLimits: (limits: Limits) => void }) {
  const catalog = useCatalog();
  const today = useToday();
  const heading = useRef<HTMLHeadingElement>(null);
  const picks = useMemo(() => recommend(catalog, taste, limits, today), [catalog, taste, limits, today]);
  if (!hasTaste(taste)) return null;

  return (
    <section className="mt-16 md:mt-24" aria-labelledby="picks">
      <h2 id="picks" ref={heading} tabIndex={-1} className="display text-[clamp(2.75rem,7vw,6rem)] outline-none">
        Try these next
      </h2>
      <p className="mt-5 text-xl font-light leading-loose">
        Within{" "}
        <Blank
          label="Distance"
          value={limits.maxDistance ?? ""}
          onChange={(v) => onLimits({ ...limits, maxDistance: v ? Number(v) : null })}
        >
          <option value="">any distance</option>
          {DISTANCES.map((n) => (
            <option key={n} value={n}>
              {n} miles
            </option>
          ))}
        </Blank>{" "}
        and for{" "}
        <Blank
          label="Price a piece"
          value={limits.maxPiecePrice ?? ""}
          onChange={(v) => onLimits({ ...limits, maxPiecePrice: v ? Number(v) : null })}
        >
          <option value="">any price</option>
          {PRICES.map((n) => (
            <option key={n} value={n}>
              up to ${n} a piece
            </option>
          ))}
        </Blank>
      </p>
      <p className="sr-only" aria-live="polite">
        {picks.length ? `${plural(picks.length, "pick")}, first ${picks[0].cut.label}` : "No picks"}
      </p>
      {picks.length ? (
        <ol className="dim-list mt-8 border-t border-soy">
          {picks.map((pick) => (
            <PickRow
              key={pick.cut.id}
              pick={pick}
              onRate={(verdict) => {
                rate(pick.cut.id, verdict);
                // The row is about to leave the list, and focus should not leave with it.
                heading.current?.focus({ preventScroll: true });
              }}
            />
          ))}
        </ol>
      ) : (
        <p className="mt-8 max-w-[46ch] border-t border-soy pt-6 text-lg">
          No menu line fits. Allow a longer drive or a higher price, or let go of something you ruled out.
        </p>
      )}
    </section>
  );
}

function PickRow({ pick, onRate }: { pick: Pick; onRate: (verdict: Verdict) => void }) {
  const { cut, item, restaurant, perPiece, reasons, lines } = pick;
  const [main, ...rest] = reasons.filter((r) => !r.against).map(explain);
  const against = reasons.filter((r) => r.against).map(explain);
  return (
    <li className="sweep-row grid grid-cols-[4.5rem_1fr] gap-x-4 gap-y-4 border-b border-line py-8 sm:grid-cols-[9rem_1fr_auto] sm:gap-x-8">
      <Nigiri neta={cut.neta} simple className="w-full" />
      <div className="min-w-0">
        <h3 className="display sweep w-fit text-[clamp(2rem,4.6vw,4.25rem)]">{cut.label}</h3>
        <p className="mt-3 text-[clamp(1.125rem,1.7vw,1.5rem)] font-light leading-snug">{main}</p>
        {rest.length > 0 && <p className="mt-1.5">{rest.join(". ")}</p>}
        {against.length > 0 && <p className="mt-1.5 text-muted">But: {against.map(lowerFirst).join(", and ")}</p>}
        <div className="mt-4 flex flex-wrap gap-1.5">
          <button type="button" className="chip" aria-label={`Love it: ${cut.label}`} onClick={() => onRate("love")}>
            Love it
          </button>
          <button type="button" className="chip" aria-label={`Pass: ${cut.label}`} onClick={() => onRate("no")}>
            Pass
          </button>
        </div>
      </div>
      <div className="text-balance text-muted max-sm:col-start-2 sm:w-64 sm:text-right">
        <p className="display tabular text-[clamp(2.25rem,4vw,3.5rem)] text-akami">{formatPrice(perPiece)}</p>
        <p className="mt-1.5 text-sm">
          {item.pieces > 1 ? `a piece, ${formatPriceShort(item.price)} for ${item.pieces}` : "a piece"}
        </p>
        <p className="mt-3 text-soy">
          {restaurant.name}, <span className="whitespace-nowrap">{restaurant.distanceMi} mi</span>
        </p>
        <p className="mt-1 text-sm">“{item.menuText}”</p>
        <p className="mt-1 text-sm">
          <Citation restaurant={restaurant} lastVerified={item.lastVerified} />
        </p>
        {lines > 1 && (
          <p className="mt-2">
            <Link href={`/search?q=${encodeURIComponent(cut.label.toLowerCase())}`} className="link text-soy">
              {plural(lines, "menu line")} to compare
            </Link>
          </p>
        )}
      </div>
    </li>
  );
}

