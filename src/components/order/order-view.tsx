"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef } from "react";
import { Nigiri } from "@/components/art/nigiri";
import { OpenNow } from "@/components/places/open-now";
import { WhereField } from "@/components/places/where-field";
import { cuts, getCut } from "@/lib/catalog";
import { formatDate, formatPrice, formatPriceShort, plural } from "@/lib/format";
import { COMMON, itemNote, MOST_CUTS, MOST_PIECES, orderPath, parseOrder, writeOrder, type Order, type OrderAnswer, type Quote } from "@/lib/order";
import { townOf } from "@/lib/places";
import type { CutId } from "@/lib/types";
import { undoable } from "@/lib/toast";
import { useApi } from "@/lib/use-api";
import { useSpot } from "@/lib/use-spot";

export function OrderView() {
  const params = useSearchParams();
  const spot = useSpot();
  const order = parseOrder(params.get("want"));
  const near = params.get("near");
  const { data, loading, error, offline } = useApi<OrderAnswer>(orderPath(order, near, spot), 250);
  const chosen = Object.keys(order) as CutId[];
  const others = [...COMMON.filter((cut) => !order[cut]), ...cuts.map((c) => c.id).filter((cut) => !order[cut] && !COMMON.includes(cut))];

  // The order lives in the address, so it can be shared and survives a reload.
  const go = (next: { order?: Order; near?: string | null }) => {
    const query = new URLSearchParams();
    const want = writeOrder(next.order ?? order);
    const where = next.near === undefined ? near : next.near;
    if (want) query.set("want", want);
    if (where) query.set("near", where);
    window.history.replaceState(null, "", `/order${query.size ? `?${query}` : ""}`);
  };
  const set = (cut: CutId, pieces: number) => go({ order: { ...order, [cut]: Math.max(0, Math.min(MOST_PIECES, pieces)) } });

  // Buttons that add, take off or clear a cut go away when pressed, and focus would go with them.
  // It moves to the new row's + button, or to the heading of the order, once the address has changed.
  const heading = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef<CutId | "heading" | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    const element = target === "heading" ? heading.current : document.getElementById(`order-more-${target}`);
    if (target !== "heading" && !element) return;
    focusNext.current = null;
    element?.focus({ preventScroll: true });
  });
  const add = (cut: CutId) => {
    focusNext.current = cut;
    set(cut, 2);
  };
  const change = (cut: CutId, pieces: number) => {
    if (pieces <= 0) focusNext.current = "heading";
    set(cut, pieces);
  };

  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display max-w-[14ch] text-page">What would it cost?</h1>
      <p className="quiet mt-6 max-w-[44ch] text-lead!">Put an order together and see what real menus charge for it.</p>

      <div className="mt-12 grid gap-14 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:gap-20">
        <section aria-labelledby="yours" className="lg:sticky lg:top-24 lg:self-start">
          <div className="flex items-baseline justify-between gap-4 border-b border-soy pb-3">
            <h2 ref={heading} id="yours" tabIndex={-1} className="text-xl font-light outline-none">
              Your order
            </h2>
            {chosen.length > 0 && (
              <button
                type="button"
                className="link min-h-8 text-muted"
                onClick={() => {
                  focusNext.current = "heading";
                  go({ order: {} });
                  undoable("Cleared your order", () => go({ order }));
                }}
              >
                Clear
              </button>
            )}
          </div>
          <ul>
            {chosen.map((cut) => (
              <li key={cut} className="flex items-center gap-3 border-b border-line py-2.5">
                <Nigiri neta={getCut(cut).neta} simple className="w-14 shrink-0" />
                <span className="min-w-0 flex-1 text-lg leading-tight">{getCut(cut).label}</span>
                <Stepper cut={cut} label={getCut(cut).label} value={order[cut]!} onChange={(pieces) => change(cut, pieces)} />
              </li>
            ))}
          </ul>
          {chosen.length < MOST_CUTS && <AddCut cuts={others} first={chosen.length === 0} onAdd={add} />}
          <div className="mt-8">
            <WhereField near={near ?? ""} label={data?.where?.label ?? null} located={spot !== null && !near} onNear={(value) => go({ near: value })} />
          </div>
        </section>

        <section aria-labelledby="quotes" aria-busy={loading}>
          <h2 id="quotes" className="border-b border-soy pb-3 text-xl font-light" aria-live="polite">
            {chosen.length === 0
              ? "Pick a fish to start"
              : error
                ? offline
                  ? "The service is not running, so menus cannot be compared right now"
                  : error
                : !data
                  ? "Reading the menus"
                  : data.complete
                    ? `${plural(data.complete, "restaurant")} can be priced in full`
                    : data.total
                      ? "No menu prices the whole order by the piece"
                      : "No menu we have read lists any of this here"}
          </h2>
          {data && data.total > 0 && chosen.length > 0 && (
            <p className="mt-3 max-w-2xl text-muted">
              {plural(data.total, "menu")} {data.total === 1 ? "lists" : "list"} some of it. Totals count only prices with a number of pieces, before tax and tip. Menus were read by software.
            </p>
          )}
          <ol>{data && chosen.length > 0 && data.quotes.map((quote) => <QuoteRow key={quote.place.id} quote={quote} />)}</ol>
          {data && data.total > data.quotes.length && <p className="mt-5 text-muted">These are the {data.quotes.length} that answer the most. Name a town to see others.</p>}
          {data && chosen.length > 0 && data.offers.length > 0 && <Offers answer={data} order={order} />}
        </section>
      </div>
    </div>
  );
}

function QuoteRow({ quote: { place, items, total, complete, package: offer } }: { quote: Quote }) {
  const priced = items.filter((item) => item.state === "priced").length;
  const cheaper = offer && complete && total !== null && offer.price < total;
  return (
    <li className="border-b border-line py-6">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <h3 className="display text-card wrap-anywhere">
            <Link href={`/places/${place.id}`} className="sweep inline-block">
              {place.name}
            </Link>
          </h3>
          <p className="mt-1 text-muted">
            {townOf(place)}
            {place.distanceMi != null && `, ${place.distanceMi} mi`}
            <OpenNow hours={place.hours} />
            {place.menu.readOn && `. Menu read ${formatDate(place.menu.readOn)}`}
          </p>
        </div>
        <p className="shrink-0 text-right">
          <span className="display tabular block text-card text-akami">{total === null ? "No total" : formatPrice(total)}</span>
          <span className="text-sm text-muted">{complete ? "for all of it" : `${priced} of ${items.length} priced`}</span>
        </p>
      </div>
      <dl className="mt-4 grid gap-1.5">
        {items.map((item) => (
          <div key={item.cut} className="flex flex-wrap justify-between gap-x-6">
            <dt>
              {item.pieces} {getCut(item.cut as CutId).label}
              {item.line && <span className="text-muted">, {item.line.name}</span>}
            </dt>
            <dd className={`tabular ${item.state === "priced" ? "" : "text-muted"}`}>
              {itemNote(item)}
              {item.cost != null && <span className="ml-3 font-medium">{formatPrice(item.cost)}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {offer && (
        <p className="mt-4 border-l-4 border-glaze pl-3">
          All you can eat here is <span className="font-medium text-glaze">{formatPriceShort(offer.price)}</span>
          {cheaper ? ", less than this order" : ""}. Check that it covers your fish.
        </p>
      )}
    </li>
  );
}

/** Real set prices next to the order. What a package covers is rarely stated, so that is left to the reader. */
function Offers({ answer: { offers, quotes }, order }: { answer: OrderAnswer; order: Order }) {
  const pieces = Object.values(order).reduce<number>((sum, count) => sum + (count ?? 0), 0);
  const full = quotes.flatMap((quote) => (quote.complete && quote.total !== null ? [quote.total] : []));
  const least = full.length ? Math.min(...full) : null;
  const below = least === null ? 0 : offers.filter((offer) => offer.package.price < least).length;
  return (
    <section aria-labelledby="offers" className="mt-14">
      <h2 id="offers" className="border-b border-glaze pb-3 text-xl font-light">
        Or all you can eat
      </h2>
      <p className="mt-3 max-w-2xl text-muted">
        {least === null
          ? `You planned ${plural(pieces, "piece")}. These are the set prices we read around here.`
          : below
            ? `${below === offers.length ? "All of these cost" : `${below} of these ${below === 1 ? "costs" : "cost"}`} less than your ${plural(pieces, "piece")} at the cheapest place above, ${formatPrice(least)}.`
            : `Your ${plural(pieces, "piece")} cost less one by one: ${formatPrice(least)} at the cheapest place above.`}{" "}
        None of them says which fish it covers unless noted, so ask first.
      </p>
      <ul>
        {offers.map(({ place, package: offer }) => (
          <li key={place.id} className="flex items-baseline justify-between gap-6 border-b border-line py-4">
            <div className="min-w-0 wrap-anywhere">
              <Link href={`/places/${place.id}`} className="link text-lg">
                {place.name}
              </Link>
              <p className="mt-1 text-muted">
                {townOf(place)}
                {place.distanceMi != null && `, ${place.distanceMi} mi`}. {offer.name}
                {offer.timeLimitMinutes != null && `, ${offer.timeLimitMinutes} minutes`}
                {offer.includes?.length ? `, with ${offer.includes.slice(0, 4).map((cut) => getCut(cut as CutId).label.toLowerCase()).join(", ")}` : ""}
              </p>
            </div>
            <p className="tabular shrink-0 font-medium text-glaze">{formatPriceShort(offer.price)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AddCut({ cuts: options, first, onAdd }: { cuts: CutId[]; first: boolean; onAdd: (cut: CutId) => void }) {
  const id = useId();
  return (
    <div className="mt-5">
      <div className="flex flex-wrap gap-2">
        {options.slice(0, first ? 8 : 4).map((cut) => (
          <button key={cut} type="button" className="chip min-h-11" onClick={() => onAdd(cut)}>
            {getCut(cut).label}
          </button>
        ))}
      </div>
      <label htmlFor={id} className="mt-4 block text-sm text-muted">
        Or any other cut
      </label>
      <select
        id={id}
        value=""
        onChange={(event) => event.target.value && onAdd(event.target.value as CutId)}
        className="min-h-11 w-full border-b-2 border-soy bg-transparent text-lg text-soy outline-none focus:border-glaze"
      >
        <option value="">Choose</option>
        {[...options]
          .sort((a, b) => getCut(a).label.localeCompare(getCut(b).label))
          .map((cut) => (
            <option key={cut} value={cut} className="bg-shari text-soy">
              {getCut(cut).label}
            </option>
          ))}
      </select>
    </div>
  );
}

const STEP = "grid size-11 place-items-center rounded-md border border-soy text-2xl leading-none transition-colors hover:bg-soy hover:text-shari";

function Stepper({ cut, label, value, onChange }: { cut: CutId; label: string; value: number; onChange: (value: number) => void }) {
  return (
    <span className="flex items-center">
      <button type="button" className={STEP} aria-label={value === 1 ? `Take ${label} off` : `One less ${label}`} onClick={() => onChange(value - 1)}>
        &minus;
      </button>
      <span className="display tabular w-10 text-center text-2xl" aria-live="polite">
        {value}
      </span>
      <button type="button" id={`order-more-${cut}`} className={STEP} aria-label={`One more ${label}`} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  );
}
