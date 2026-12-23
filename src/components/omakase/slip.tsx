"use client";

import Link from "next/link";
import { useRef } from "react";
import { Piece } from "@/components/art/piece";
import { getCut } from "@/lib/catalog";
import { formatDate, formatPrice, formatPriceShort } from "@/lib/format";
import { gapNote, picksOf, type Bill } from "@/lib/omakase";
import { itemNote, type Order, type OrderItem } from "@/lib/order";
import { safeUrl, townOf } from "@/lib/places";
import type { CutId } from "@/lib/types";

/** What is on the plate, in words, with the price of each line when one menu settles it. */
export function Slip({ order, bill, onSet }: { order: Order; bill: Bill | null; onSet: (cut: CutId, pieces: number) => void }) {
  const picks = picksOf(order);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section aria-labelledby="slip" className="slip">
      <h2 ref={heading} id="slip" tabIndex={-1} className="text-xl font-medium outline-none">
        Your plate
      </h2>
      {bill && <Whose bill={bill} />}
      {picks.length === 0 ? (
        <p className="mt-3 text-muted">Nothing on it yet</p>
      ) : (
        <ul className="mt-3">
          {picks.map(([cut, pieces]) => {
            // While new prices load, a line keeps its price only if it did not change.
            const item = bill?.quote.items.find((entry) => entry.cut === cut && entry.pieces === pieces);
            return (
              <li key={cut} className="border-t border-line py-2">
                <div className="flex items-center gap-3">
                  <Piece cut={cut} className="w-14 shrink-0" />
                  <span className="min-w-0 flex-1 leading-tight wrap-anywhere">{getCut(cut).label}</span>
                  <Stepper
                    label={getCut(cut).label}
                    value={pieces}
                    onChange={(next) => {
                      // Taking the last piece off removes the line, and focus would go with it.
                      if (next <= 0) heading.current?.focus({ preventScroll: true });
                      onSet(cut, next);
                    }}
                  />
                </div>
                {item && <Cost item={item} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Whose({ bill: { quote } }: { bill: Bill }) {
  const { place, package: offer } = quote;
  const url = safeUrl(quote.items.find((item) => item.line)?.line?.url);
  return (
    <div className="mt-1 text-sm text-muted">
      <p className="wrap-anywhere">
        Prices from{" "}
        <Link href={`/places/${place.id}`} className="link font-medium text-soy">
          {place.name}
        </Link>
        , {townOf(place)}
        {place.distanceMi != null && `, ${place.distanceMi} mi`}
      </p>
      {place.menu.readOn && (
        <p>
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="link">
              Its own menu<span aria-hidden="true">&nbsp;↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            "Its own menu"
          )}
          , read by software <time dateTime={place.menu.readOn}>{formatDate(place.menu.readOn)}</time>
        </p>
      )}
      {place.status === "unsure" && <p className="font-medium text-akami">May have closed, call first</p>}
      {offer && (
        <p className="text-glaze">
          Also sells {offer.name} for {formatPriceShort(offer.price)}
        </p>
      )}
    </div>
  );
}

function Cost({ item }: { item: OrderItem }) {
  const settled = item.state === "priced";
  const note = settled ? itemNote(item) : gapNote(item);
  return (
    <p className="flex justify-between gap-4 pl-17 text-sm text-muted">
      <span className="wrap-anywhere">
        {note[0].toUpperCase() + note.slice(1)}
        {item.line?.style === "sashimi" && ", as sashimi"}
      </span>
      <span className="tabular shrink-0 font-medium text-soy">{settled ? formatPrice(item.cost!) : "Not added"}</span>
    </p>
  );
}

const STEP = "grid size-11 place-items-center rounded-md text-2xl leading-none transition-colors hover:bg-soy hover:text-shari";

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <span className="flex shrink-0 items-center">
      <button type="button" className={STEP} aria-label={value === 1 ? `Take ${label} off` : `One less ${label}`} onClick={() => onChange(value - 1)}>
        &minus;
      </button>
      <span className="display tabular w-7 text-center text-2xl">{value}</span>
      <button type="button" className={STEP} aria-label={`One more ${label}`} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  );
}
