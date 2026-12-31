"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Nigiri } from "@/components/art/nigiri";
import { Source } from "@/components/omakase/ayce-places";
import { OrderEditor } from "@/components/order/controls";
import { OpenNow } from "@/components/places/open-now";
import { getCut } from "@/lib/catalog";
import { formatPrice, formatPriceShort, plural } from "@/lib/format";
import { drawn, namePicks, PICK_NOTES, pickGroups, piecesOn } from "@/lib/omakase";
import { itemNote, writeOrder, type Order, type Quote } from "@/lib/order";
import { offerLimits, townOf } from "@/lib/places";
import type { PricedAyce } from "@/lib/real-ayce";
import { useApi } from "@/lib/use-api";
import { answerFor, gapNote, HEADLINES, orderFrom, worthPath, yardstick, yardstickNote, type AyceWorth, type WorthAnswer, type Yardstick } from "@/lib/worth";

/** A real set price next to the same order by the piece. */
export function RealCalculator({ places }: { places: PricedAyce[] }) {
  const params = useSearchParams();
  const order = orderFrom(params.get("want"));
  const both = places.filter((place) => place.pieces > 0);
  const at = places.find((place) => place.id === params.get("at")) ?? both[0] ?? places[0];
  const { data, loading, error, offline } = useApi<WorthAnswer>(at ? worthPath(order, at.id) : null, 250);
  const pieces = piecesOn(order);
  const found = data?.places[0];

  // The order and the restaurant live in the address, so they can be shared and survive a reload.
  const go = (next: { order?: Order; at?: string }) =>
    window.history.replaceState(null, "", `/ayce?${new URLSearchParams({ at: next.at ?? at.id, want: writeOrder(next.order ?? order) })}`);

  if (!at) return <p className="text-lg">No set price has been read yet.</p>;
  const groups = [
    { title: "Its menu has both prices", places: both },
    { title: "Only the set price is on its menu", places: places.filter((place) => place.pieces === 0) },
  ].filter((group) => group.places.length);

  return (
    <div className="grid gap-14 lg:grid-cols-[1fr_1.05fr] lg:gap-20">
      <div className="min-w-0 [&_:is(button,input,select,label)]:scroll-mb-24">
        <fieldset>
          <legend className="text-xl font-light">Where</legend>
          {groups.map((group) => (
            <div key={group.title} className="mt-4">
              <p className="text-sm text-muted">{group.title}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {group.places.map((place) => (
                  <label key={place.id} className="chip min-h-14 justify-start has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-glaze" data-on={place.id === at.id}>
                    <input type="radio" name="restaurant" value={place.id} checked={place.id === at.id} onChange={() => go({ at: place.id })} className="sr-only" />
                    <span className="min-w-0 wrap-anywhere">
                      {place.name}
                      <span className="block text-sm font-normal opacity-75">{place.town}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
        <section aria-labelledby="yours" className="mt-12">
          <OrderEditor order={order} onChange={(next) => go({ order: next })} />
        </section>
        {pieces > 0 && found && (
          // On a phone the comparison is below the whole order, so the answer follows along.
          <a
            href="#comparison"
            className="sticky bottom-0 -mx-[var(--gutter)] mt-6 flex flex-wrap items-baseline justify-between gap-x-4 bg-soy px-[var(--gutter)] pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3.5 text-shari lg:hidden"
          >
            <span className="display text-2xl wrap-anywhere">{HEADLINES[answerFor(found.packages, yardstick(found))]}</span>
            <span>See the prices for {plural(pieces, "piece")}</span>
          </a>
        )}
      </div>

      {/* The last comparison stays while the next one loads, faded, so it is not read as the answer for the changed order. */}
      <div className={`min-w-0 transition-opacity lg:sticky lg:top-24 lg:self-start ${loading && found ? "opacity-60" : ""}`}>
        <section id="comparison" className="scroll-mt-20 bg-shari p-5 sm:p-8" aria-label="Comparison" aria-busy={loading}>
          {pieces === 0 ? (
            <>
              <p className="display text-6xl">Empty board</p>
              <p className="mt-4 max-w-sm text-lg font-light">Add a few pieces and the comparison appears here.</p>
            </>
          ) : !found ? (
            <p className="text-xl font-light" aria-live="polite">
              {error ? (offline ? "The service is not running, so prices cannot be compared right now" : error) : "Reading the menus"}
            </p>
          ) : (
            <Comparison found={found} order={order} />
          )}
        </section>
        {pieces > 0 && found && <Details found={found} />}
      </div>
    </div>
  );
}

function Comparison({ found, order }: { found: AyceWorth; order: Order }) {
  const held = yardstick(found);
  return (
    <>
      <div className="flex min-h-20 flex-wrap gap-x-1 gap-y-2 border-b-[10px] border-[#d9a877] pb-1" aria-hidden="true">
        {drawn(order, 48).map((cut, index) => (
          <Nigiri key={`${cut}-${index}`} neta={getCut(cut).neta} simple className="place w-12 sm:w-14" />
        ))}
      </div>
      <div aria-live="polite">
        <h2 className="display mt-7 text-section">{HEADLINES[answerFor(found.packages, held)]}</h2>
        <p className="mt-3 text-lg font-light">
          {held ? yardstickNote(held, order) : "No menu we read within 40 miles prices all of this by the piece, so there is nothing to hold the set price against."}
        </p>
      </div>
      <Bars found={found} held={held} />
      <p className="mt-8 border-l-4 border-glaze pl-3">
        {found.picks.every((pick) => pick.state === "included")
          ? "The menu says the set price covers these fish."
          : "The menu does not say that the set price covers these fish. Ask before you sit down."}
      </p>
    </>
  );
}

function Bars({ found: { packages }, held }: { found: AyceWorth; held: Yardstick | null }) {
  const most = Math.max(held?.total ?? 0, ...packages.map((offer) => offer.price));
  const bar = (value: number, color: string) => (
    <span className="flex h-7 flex-1">
      <span className={color} style={{ width: `${(value / most) * 100}%` }} />
    </span>
  );
  return (
    <dl className="mt-8 grid gap-5">
      {held && (
        <div>
          <dt className="wrap-anywhere">
            By the piece{held.own ? "" : ` at ${held.quote.place.name}`}
            {!held.complete && <span className="text-muted">, only the part with a price</span>}
          </dt>
          <dd className="mt-1 flex items-center gap-3">
            {bar(held.total, "bg-akami")}
            <span className="tabular w-20 text-right font-medium text-akami">{formatPrice(held.total)}</span>
          </dd>
        </div>
      )}
      {packages.map((offer) => (
        <div key={offer.id}>
          <dt>
            {offer.name}
            <span className="text-muted">{offerLimits(offer).map((limit) => `, ${limit}`)}</span>
          </dt>
          <dd className="mt-1 flex items-center gap-3">
            {bar(offer.price, "bg-glaze")}
            <span className="tabular w-20 text-right font-medium text-glaze">{formatPrice(offer.price)}</span>
          </dd>
          {held && <dd className="mt-1 text-sm text-muted">{gapNote(offer, held)}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Details({ found: { place, packages, picks, own, elsewhere } }: { found: AyceWorth }) {
  return (
    <div className="mt-8">
      <section className="border-t border-line py-6">
        <h3 className="text-xl font-light text-glaze wrap-anywhere">
          All you can eat at{" "}
          <Link href={`/places/${place.id}`} className="link">
            {place.name}
          </Link>
        </h3>
        {packages.map((offer) => (
          <div key={offer.id} className="mt-3">
            {[offer.menuText, offer.weekdaysOnly?.text, offer.sashimiExtra?.text]
              .filter((text, i, all) => text && all.indexOf(text) === i)
              .map((text) => (
                <blockquote key={text} className="mb-1.5 border-l-2 border-glaze pl-3 wrap-anywhere">
                  {text}
                </blockquote>
              ))}
            <Source url={offer.url} date={offer.readOn} text={`${offer.name} for ${formatPriceShort(offer.price)}`} />
          </div>
        ))}
        <p className="mt-3 text-sm text-muted">Adult prices before tax and tip, read by software and not checked by a person.</p>
        <ul className="mt-4">
          {pickGroups(picks).map(({ state, cuts }) => (
            <li key={state} className={state === "included" || state === "listed" ? "font-medium" : "text-muted"}>
              {PICK_NOTES[state]}: {namePicks(cuts.map((cut) => ({ cut })))}
            </li>
          ))}
        </ul>
      </section>
      {own && <Bill quote={own} title={own.place.formats?.byPiece?.channel === "takeout" ? "By the piece here, for take-out" : "By the piece here"} />}
      {elsewhere.length > 0 && (
        <section className="border-t border-line py-6">
          <h3 className="text-xl font-light">The same order by the piece nearby</h3>
          <ol>
            {elsewhere.map(({ place: other, items, total }) => (
              <li key={other.id} className="flex items-baseline justify-between gap-6 border-b border-line py-3">
                <div className="min-w-0 wrap-anywhere">
                  <Link href={`/places/${other.id}`} className="link">
                    {other.name}
                  </Link>
                  <span className="text-muted">
                    {" "}
                    {townOf(other)}, {other.distanceMi} mi away
                    {other.formats?.byPiece?.channel === "takeout" && ", take-out prices"}
                    <OpenNow hours={other.hours} />
                  </span>
                  {items[0]?.line && <Source url={items[0].line.url} date={items[0].line.readOn} text="Menu" />}
                </div>
                <p className="tabular shrink-0 font-medium text-akami">{formatPrice(total!)}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function Bill({ quote: { items, total, complete }, title }: { quote: Quote; title: string }) {
  const line = items.find((item) => item.line)?.line;
  const priced = items.filter((item) => item.state === "priced").length;
  return (
    <section className="border-t border-line py-6">
      <div className="flex items-baseline justify-between gap-6">
        <h3 className="text-xl font-light">{title}</h3>
        <p className="shrink-0 text-right">
          <span className="tabular font-medium text-akami">{total == null ? "No total" : formatPrice(total)}</span>
          {!complete && (
            <span className="block text-sm text-muted">
              {priced} of {plural(items.length, "kind")} priced
            </span>
          )}
        </p>
      </div>
      <dl className="mt-3 grid gap-1.5">
        {items.map((item) => (
          <div key={item.cut} className="flex flex-wrap justify-between gap-x-6">
            <dt>
              {item.pieces} {getCut(item.cut).label}
            </dt>
            <dd className={`tabular ${item.state === "priced" ? "" : "text-muted"}`}>
              {itemNote(item)}
              {item.cost != null && <span className="ml-3 font-medium">{formatPrice(item.cost)}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {line && (
        <p className="mt-3">
          <Source url={line.url} date={line.readOn} text="Menu" />
        </p>
      )}
    </section>
  );
}
