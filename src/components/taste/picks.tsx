"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Sushi } from "@/components/art/sushi";
import { Blank } from "@/components/blank";
import { WhereField } from "@/components/places/where-field";
import type { components } from "@/lib/api-schema";
import { formatDate, formatPrice, lowerFirst, plural } from "@/lib/format";
import { linePrice, townOf } from "@/lib/places";
import { cutsPath, explain, hasTaste, recommendReal, type Limits, type RealPick, type Taste, type Verdict } from "@/lib/taste";
import { useApi } from "@/lib/use-api";
import { useSpot } from "@/lib/use-spot";
import { rate } from "@/lib/use-taste";

const DISTANCES = [5, 10, 25, 50];
const PRICES = [4, 6, 8, 10, 15];

export function Picks({ taste, limits, onLimits }: { taste: Taste; limits: Limits; onLimits: (limits: Limits) => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const spot = useSpot();
  const [near, setNear] = useState<string | null>(null);
  const known = hasTaste(taste);
  const { data, error, offline, loading } = useApi<components["schemas"]["CutsOnMenus"]>(known ? cutsPath(taste, limits, { near, ...spot }) : null);
  if (!known) return null;
  const picks = recommendReal(data?.cuts ?? [], taste);
  // An area like a county is searched as a whole, so there is nothing to measure from.
  const point = data ? data.where?.kind === "point" : Boolean(near || spot);

  return (
    <section className="mt-16 md:mt-24" aria-labelledby="picks" aria-busy={loading}>
      <h2 id="picks" ref={heading} tabIndex={-1} className="display text-section outline-none">
        Try these next
      </h2>
      <div className="mt-6">
        <WhereField near={near ?? ""} label={data?.where?.label ?? null} located={spot !== null && !near} onNear={setNear} />
      </div>
      <p className="mt-5 text-xl font-light leading-loose">
        {point && (
          <>
            Within{" "}
            <Blank label="Distance" value={limits.maxDistance ?? ""} onChange={(v) => onLimits({ ...limits, maxDistance: v ? Number(v) : null })}>
              <option value="">any distance</option>
              {DISTANCES.map((n) => (
                <option key={n} value={n}>
                  {n} miles
                </option>
              ))}
            </Blank>{" "}
            and for{" "}
          </>
        )}
        {!point && "For "}
        <Blank label="Price a piece" value={limits.maxPiecePrice ?? ""} onChange={(v) => onLimits({ ...limits, maxPiecePrice: v ? Number(v) : null })}>
          <option value="">any price</option>
          {PRICES.map((n) => (
            <option key={n} value={n}>
              up to ${n} a piece
            </option>
          ))}
        </Blank>
      </p>
      <p className="sr-only" aria-live="polite">
        {picks.length ? `${plural(picks.length, "pick")}, first ${picks[0].of.label}` : data ? "No picks" : ""}
      </p>
      {picks.length ? (
        <ol className="dim-list mt-8 border-t border-soy">
          {picks.map((pick) => (
            <PickRow
              key={pick.cut}
              pick={pick}
              onRate={(verdict) => {
                rate(pick.of.id, verdict);
                // The row is about to leave the list, and focus should not leave with it.
                heading.current?.focus({ preventScroll: true });
              }}
            />
          ))}
        </ol>
      ) : (
        <p className="mt-8 max-w-[46ch] border-t border-soy pt-6 text-lg">
          {error
            ? offline
              ? "The service is not running, so menus cannot be looked up right now."
              : error
            : !data
              ? "Looking through the menus"
              : `None of the ${plural(data.menus, "menu")} we read here fits. Allow a longer drive or a higher price, or let go of something you ruled out.`}
        </p>
      )}
    </section>
  );
}

function PickRow({ pick, onRate }: { pick: RealPick; onRate: (verdict: Verdict) => void }) {
  const { of: cut, best, perPiece, reasons, menus } = pick;
  const { place, line } = best;
  const [main, ...rest] = reasons.filter((r) => !r.against).map(explain);
  const against = reasons.filter((r) => r.against).map(explain);
  const style = line.style === "sashimi" ? "sashimi" : "nigiri";
  return (
    <li className="sweep-row grid grid-cols-[4.5rem_1fr] gap-x-4 gap-y-4 border-b border-line py-8 sm:grid-cols-[9rem_1fr_auto] sm:grid-rows-[auto_1fr] sm:gap-x-8">
      <Sushi neta={cut.neta} style={style} className="w-full sm:row-span-2" />
      <div className="min-w-0">
        <h3 className="display sweep w-fit text-row">{cut.label}</h3>
        <p className="mt-3 text-xl font-light leading-snug">{main}</p>
        {rest.length > 0 && <p className="mt-1.5">{rest.join(". ")}</p>}
        {against.length > 0 && <p className="mt-1.5 text-muted">But: {against.map(lowerFirst).join(", and ")}</p>}
      </div>
      <div className="text-pretty text-muted max-sm:col-start-2 sm:row-span-2 sm:w-64 sm:text-balance sm:text-right lg:w-96">
        <p className="display tabular text-row text-akami">{perPiece != null ? formatPrice(perPiece) : line.price != null ? formatPrice(line.price) : "No price"}</p>
        <p className="mt-1.5 text-sm">
          {perPiece != null ? (line.pieces === 1 ? "a piece" : `a piece, ${linePrice(line)}`) : line.price != null ? "an order, pieces not stated" : "on the menu"}
        </p>
        <p className="mt-3 text-soy">
          <Link href={`/places/${place.id}`} className="link">
            {place.name}
          </Link>
          , <span className="whitespace-nowrap">{place.distanceMi != null ? `${place.distanceMi} mi` : townOf(place)}</span>
        </p>
        <p className="mt-1 text-sm wrap-anywhere">“{line.name}”</p>
        <p className="mt-1 text-sm">Read by software {formatDate(line.readOn)}</p>
        {menus > 1 && (
          <p className="mt-2">
            <Link href={`/search?q=${encodeURIComponent(cut.label.toLowerCase())}`} className="link text-soy">
              {plural(menus, "menu")} to compare
            </Link>
          </p>
        )}
      </div>
      <div className="col-start-2 flex flex-wrap gap-1.5 self-start">
        <button type="button" className="chip" aria-label={`Love it: ${cut.label}`} onClick={() => onRate("love")}>
          Love it
        </button>
        <button type="button" className="chip" aria-label={`Pass: ${cut.label}`} onClick={() => onRate("no")}>
          Pass
        </button>
      </div>
    </li>
  );
}
