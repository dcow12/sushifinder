import type { components } from "./api-schema";
import { formatPrice, plural } from "./format";
import { namePicks, piecesOn } from "./omakase";
import { parseOrder, writeOrder, type Order, type Quote } from "./order";
import type { PlacePackage } from "./places";

/** A real set price next to the same order by the piece. */

type Schemas = components["schemas"];
export type WorthAnswer = Schemas["WorthAnswer"];
export type AyceWorth = Schemas["AyceWorth"];

export const worthPath = (order: Order, at: string): string | null => {
  const want = writeOrder(order);
  return want ? `/places/ayce/worth?${new URLSearchParams({ want, at })}` : null;
};

export interface Yardstick {
  quote: Quote;
  total: number;
  /** Whether these are the restaurant's own prices. */
  own: boolean;
  /** Whether the total covers the whole order. */
  complete: boolean;
}

/** What to hold the set price against: its own menu when that settles the order, else the nearest one that does. */
export function yardstick({ own, elsewhere }: Pick<AyceWorth, "own" | "elsewhere">): Yardstick | null {
  const quotes = [own?.complete ? own : null, elsewhere[0], own];
  const quote = quotes.find((found) => found?.total != null);
  return quote ? { quote, total: quote.total!, own: quote === own, complete: quote.complete } : null;
}

type SetPrice = Pick<PlacePackage, "price" | "excludes">;
export type Answer = "set" | "piece" | "split" | "open";

const cents = (value: number) => Math.round(value * 100) / 100;

/** How much less the set price is. Null when a missing price or a fish it leaves out could turn the answer. */
export function gapTo(offer: SetPrice, { quote, total, complete }: Yardstick): number | null {
  const gap = cents(total - offer.price);
  if (gap > 0 && quote.items.some((item) => offer.excludes?.includes(item.cut))) return null;
  // The priced part alone can already cost more. The other way round, the missing prices decide.
  return complete || gap > 0 ? gap : null;
}

export function answerFor(packages: SetPrice[], held: Yardstick | null): Answer {
  const gaps = held ? packages.map((offer) => gapTo(offer, held)) : [null];
  if (gaps.some((gap) => gap === null)) return "open";
  if (gaps.every((gap) => gap! > 0)) return "set";
  return gaps.every((gap) => gap! <= 0) ? "piece" : "split";
}

export const HEADLINES: Record<Answer, string> = {
  set: "The set price is lower",
  piece: "By the piece is lower",
  split: "It depends on the meal",
  open: "Not enough prices to say",
};

/** One set price against the yardstick, in words. It never says "saves", because the fish may not be covered. */
export function gapNote(offer: SetPrice, held: Yardstick): string {
  const gap = gapTo(offer, held);
  const left = held.quote.items.filter((item) => offer.excludes?.includes(item.cut));
  if (gap === null) return left.length ? `Leaves out ${namePicks(left.map(({ cut }) => ({ cut })))}, so this stays open` : "Part of your order has no price, so this stays open";
  const there = held.own ? "by the piece" : `at ${held.quote.place.name}`;
  if (gap === 0) return `The same as ${there}`;
  const amount = formatPrice(Math.abs(gap));
  return gap > 0 ? `${held.complete ? "" : "At least "}${amount} less than ${there}` : `${amount} more than ${there}`;
}

/** Where the other side of the comparison comes from. */
export function yardstickNote(held: Yardstick, order: Order): string {
  const pieces = plural(piecesOn(order), "piece");
  const { place, items } = held.quote;
  const menu = place.formats?.byPiece?.channel === "takeout" ? "take-out menu" : "menu";
  if (held.own && held.complete) return `${pieces} cost ${formatPrice(held.total)} by the piece on its own ${menu}.`;
  if (held.own) return `Only ${items.filter((item) => item.state === "priced").length} of ${items.length} kinds have a price for a number of pieces here, ${formatPrice(held.total)} together.`;
  return `Its own menu does not price all of this by the piece, so this uses the nearest that does: ${pieces} cost ${formatPrice(held.total)} on the ${menu} of ${place.name}, ${place.distanceMi} mi away.`;
}

/** An order to start from: common fish that most menus price. */
export const FIRST_ORDER: Order = { salmon: 6, maguro: 4, hamachi: 4, unagi: 2 } as Order;

/** No order in the address starts with an example. An empty one was cleared by the visitor. */
export const orderFrom = (want: string | null): Order => (want === null ? FIRST_ORDER : parseOrder(want));
