"use client";

import Link from "next/link";
import { OpenNow } from "@/components/places/open-now";
import { formatPrice, plural } from "@/lib/format";
import { gapNote, namePicks, type Bill } from "@/lib/omakase";
import type { OrderAnswer, Quote } from "@/lib/order";
import { townOf } from "@/lib/places";

/** Every restaurant that can price the plate, to switch whose prices are added up. */
export function Prices({ answer, bill, onPick }: { answer: OrderAnswer; bill: Bill; onPick: (id: string) => void }) {
  const { quotes, total, complete } = answer;
  return (
    <>
      <h2 className="border-b border-soy pb-3 text-xl font-light">
        {complete ? `${plural(complete, "restaurant")} can price the whole plate` : "No menu prices the whole plate by the piece"}
      </h2>
      <p className="mt-3 max-w-2xl text-muted">
        {plural(total, "menu")} {total === 1 ? "lists" : "list"} some of it. Totals count only prices with a number of pieces, before tax and tip. Menus were read by software.
      </p>
      <ol className="mt-2">
        {quotes.map((quote) => (
          <Row key={quote.place.id} quote={quote} used={quote.place.id === bill.quote.place.id} onPick={onPick} />
        ))}
      </ol>
      {total > quotes.length && <p className="mt-5 text-muted">These are the {quotes.length} that answer the most. Name a town to see others.</p>}
    </>
  );
}

function Row({ quote: { place, items, total }, used, onPick }: { quote: Quote; used: boolean; onPick: (id: string) => void }) {
  const gaps = items.filter((item) => item.state !== "priced");
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 border-b border-line py-4 sm:grid-cols-[minmax(0,1fr)_auto_9rem]">
      <div className="min-w-0 wrap-anywhere">
        <Link href={`/places/${place.id}`} className="link text-lg">
          {place.name}
        </Link>
        <p className="text-muted">
          {townOf(place)}
          {place.distanceMi != null && `, ${place.distanceMi} mi`}
          <OpenNow hours={place.hours} />
        </p>
        {gaps.length > 0 && <p className="text-sm text-muted">Leaves out {gaps.map((item) => `${namePicks([item])} (${gapNote(item)})`).join(", ")}</p>}
      </div>
      <p className="display tabular text-right text-2xl text-akami">{total == null ? "No total" : formatPrice(total)}</p>
      {/* A toggle keeps its words, and the pressed state says it is the one in use, as the Keep button does. */}
      <button type="button" className="chip min-h-11 justify-center max-sm:col-span-full" data-on={used} aria-pressed={used} aria-label={`Use these prices: ${place.name}`} onClick={() => onPick(place.id)}>
        {used && <span aria-hidden="true">✓</span>}
        Use these
      </button>
    </li>
  );
}
