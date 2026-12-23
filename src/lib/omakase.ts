import type { components } from "./api-schema";
import { cuts, getCut, groups } from "./catalog";
import { formatPrice, midSentence } from "./format";
import { COMMON, MOST_CUTS, MOST_PIECES, orderPath, parseOrder, writeOrder, type Order, type OrderAnswer, type OrderItem, type Quote } from "./order";
import { normalize, parseQuery } from "./parse-query";
import type { Spot } from "./places";
import type { CutId } from "./types";

/** An omakase plate: which fish, how many pieces, and which way to pay for it. */

type Schemas = components["schemas"];
export type AyceAnswer = Schemas["AyceAnswer"];
export type AycePlace = Schemas["AycePlace"];
export type AycePick = Schemas["AycePick"];
export type Way = "piece" | "ayce";

export interface Plate {
  order: Order;
  way: Way;
  near: string | null;
  /** The restaurant whose prices the visitor asked for. Null takes the cheapest. */
  at: string | null;
}

type Reader = Pick<URLSearchParams, "get">;

export const readPlate = (params: Reader): Plate => ({
  order: parseOrder(params.get("want")),
  way: params.get("way") === "ayce" ? "ayce" : "piece",
  near: params.get("near"),
  at: params.get("at"),
});

/** The plate lives in the address, so it can be shared and survives a reload. */
export function platePath({ order, way, near, at }: Plate): string {
  const query = new URLSearchParams();
  const want = writeOrder(order);
  if (want) query.set("want", want);
  if (way === "ayce") query.set("way", way);
  if (near) query.set("near", near);
  if (at) query.set("at", at);
  return `/omakase${query.size ? `?${query}` : ""}`;
}

export const picksOf = (order: Order) => Object.entries(order).filter((entry): entry is [CutId, number] => Boolean(entry[1]));
export const piecesOn = (order: Order) => picksOf(order).reduce((sum, [, pieces]) => sum + pieces, 0);

export interface Change {
  order: Order;
  /** Why the plate stayed as it was. */
  problem: string | null;
}

/** Sets how many pieces of one cut are on the plate. Zero takes it off. */
export function setPieces(order: Order, cut: CutId, pieces: number): Change {
  if (pieces <= 0) {
    const rest = { ...order };
    delete rest[cut];
    return { order: rest, problem: null };
  }
  if (!order[cut] && picksOf(order).length >= MOST_CUTS) return { order, problem: `The plate holds ${MOST_CUTS} kinds of fish. Take one off to add another` };
  if (pieces > MOST_PIECES) return { order, problem: `${MOST_PIECES} pieces of one kind is the most` };
  return { order: { ...order, [cut]: pieces }, problem: null };
}

export const addPiece = (order: Order, cut: CutId) => setPieces(order, cut, (order[cut] ?? 0) + 1);

/** Pieces to draw. A full plate shows some of every kind before more of any one. */
export function drawn(order: Order, most: number): CutId[] {
  const picks = picksOf(order);
  const shown = picks.map(() => 0);
  let left = most;
  for (let round = 1; left > 0 && picks.some(([, pieces]) => pieces >= round); round++)
    picks.forEach(([, pieces], i) => {
      if (left > 0 && pieces >= round) {
        shown[i]++;
        left--;
      }
    });
  return picks.flatMap(([cut], i) => Array<CutId>(shown[i]).fill(cut));
}

// Search.

export interface Finding {
  cuts: CutId[];
  /** What the visitor should know about the answer, such as a name that is no fish. */
  note: string | null;
}

const ALL: CutId[] = [...COMMON, ...cuts.map((cut) => cut.id).filter((id) => !COMMON.includes(id))];
const NAMES: { name: string; cuts: CutId[] }[] = [
  ...groups.flatMap((group) => group.aliases.map((name) => ({ name: normalize(name), cuts: leading(group.plain, group.cuts) }))),
  ...cuts.flatMap((cut) => [cut.label, ...cut.aliases].map((name) => ({ name: normalize(name), cuts: [cut.id] }))),
];

/** The cut a menu means by the plain word comes before the exact ones. */
function leading(plain: CutId | null | undefined, ids: CutId[]): CutId[] {
  return plain && ids.includes(plain) ? [plain, ...ids.filter((id) => id !== plain)] : ids;
}

/** Looks a craving up in the catalog: by any of its names, and while it is still being typed. */
export function findCuts(typed: string): Finding {
  const query = normalize(typed);
  if (!typed.trim()) return { cuts: ALL, note: null };
  const read = parseQuery(typed);
  const plain = groups.filter((group) => read.terms.some((term) => term.label === group.label)).map((group) => group.plain);
  const direct = plain.reduce<CutId[]>((ids, id) => leading(id, ids), read.cuts);
  const started = query ? NAMES.filter(({ name }) => name.startsWith(query) || name.includes(` ${query}`)).flatMap((entry) => entry.cuts) : [];
  // A whole name leads. Half a name is better answered by what it may become.
  const found = [...new Set(read.unknown.length ? [...started, ...direct] : [...direct, ...started])];
  const rolls = read.filters.style === "roll" || read.filters.style === "handroll";

  if (found.length) {
    if (rolls) return { cuts: found, note: "The plate is priced by the piece, so this is the fish on its own and not the roll" };
    const slip = started.length ? undefined : read.corrected[0];
    return { cuts: found, note: slip ? `Showing ${slip.name}` : null };
  }
  if (read.absent.length) return { cuts: read.related, note: `${read.absent[0]} is not a piece of fish, so it cannot be priced here${read.related.length ? ". These come close" : ""}` };
  if (rolls) return { cuts: [], note: "Rolls cannot go on this plate, because it is priced by the piece. Search for the fish in it" };
  return { cuts: [], note: `No fish called “${typed.trim()}” in our list. Try a name from a menu, such as ikura or yellowtail` };
}

// By the piece.

export interface Bill {
  quote: Quote;
  /** Sum of what this menu settles. Null when it settles nothing. */
  total: number | null;
  complete: boolean;
  /** What the total leaves out. */
  gaps: OrderItem[];
  /** The visitor picked a restaurant, and it is not among the answers any more. */
  lost: boolean;
}

/** Whose prices to add up: the visitor's own pick, else the cheapest full answer, else the fullest one. */
export function billFor({ quotes }: Pick<OrderAnswer, "quotes">, at: string | null): Bill | null {
  const picked = at ? quotes.find((quote) => quote.place.id === at) : undefined;
  const full = quotes.filter((quote) => quote.complete && quote.total != null);
  const cheapest = full.length ? full.reduce((best, quote) => (quote.total! < best.total! ? quote : best)) : quotes[0];
  const quote = picked ?? cheapest;
  if (!quote) return null;
  return {
    quote,
    total: quote.total ?? null,
    complete: quote.complete,
    gaps: quote.items.filter((item) => item.state !== "priced"),
    lost: Boolean(at) && !picked,
  };
}

/** Why one item is not in the total. */
export function gapNote({ state, line }: OrderItem): string {
  if (state === "no-count") return `${formatPrice(line!.price!)} an order, but the menu does not say how many pieces`;
  if (state === "no-price") return "on the menu without a price";
  return "not on this menu as a single piece";
}

/** "2 salmon and 1 sea urchin", for the sentence about what a total leaves out. */
export function namePicks(picks: { cut: string; pieces?: number }[]): string {
  const names = picks.map(({ cut, pieces }) => `${pieces ? `${pieces} ` : ""}${midSentence(getCut(cut).label)}`);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
}

// All you can eat.

/** Only the kinds matter here, so another piece of the same fish asks nothing new. */
export const aycePath = (order: Order, near: string | null, spot: Spot | null) =>
  orderPath(Object.fromEntries(picksOf(order).map(([cut]) => [cut, 1])), near, spot)?.replace("/places/order", "/places/ayce") ?? null;

const HEADINGS: Record<AycePlace["answer"], { title: string; note: string }> = {
  named: { title: "Names fish from your plate", note: "Being on the menu does not mean the set price covers it. Ask before you sit down" },
  roll: { title: "Has your fish in rolls", note: "The menu lines we read only name it inside a roll, not as nigiri" },
  unknown: { title: "Sells all you can eat, fish not known", note: "Their own page confirms all you can eat. We could not find your fish in what we read of the menu" },
};

export interface AyceGroup {
  answer: AycePlace["answer"];
  title: string;
  note: string;
  places: AycePlace[];
}

/** The service ranks the places. This only cuts the list where the answer changes. */
export function ayceGroups(places: AycePlace[]): AyceGroup[] {
  return (["named", "roll", "unknown"] as const)
    .map((answer) => ({ answer, ...HEADINGS[answer], places: places.filter((place) => place.answer === answer) }))
    .filter((group) => group.places.length > 0);
}

export const PICK_NOTES: Record<AycePick["state"], string> = {
  included: "In the set menu",
  listed: "On the menu",
  roll: "Only in a roll",
  unlisted: "Not in what we read",
  unread: "Not known",
  excluded: "Left out of the set menu",
};

/** The picks of one place, gathered by how far they are known, best first. */
export function pickGroups(picks: AycePick[]): { state: AycePick["state"]; cuts: CutId[] }[] {
  return (Object.keys(PICK_NOTES) as AycePick["state"][])
    .map((state) => ({ state, cuts: picks.filter((pick) => pick.state === state).map((pick) => pick.cut) }))
    .filter((group) => group.cuts.length > 0);
}

/** The lowest set price that was read and does not leave out a fish from the plate, with the place that charges it. */
export function lowestOffer(places: AycePlace[]) {
  const offers = places.flatMap(({ place, picks, packages }) =>
    packages.filter((offer) => !picks.some((pick) => offer.excludes?.includes(pick.cut))).map((offer) => ({ place, picks, offer })),
  );
  return offers.length ? offers.reduce((best, next) => (next.offer.price < best.offer.price ? next : best)) : null;
}

/** How much of the plate a place is known to have, to stand next to its price. */
export function offerCatch(picks: AycePick[]) {
  const count = (...states: AycePick["state"][]) => picks.filter((pick) => states.includes(pick.state)).length;
  const all = picks.length;
  const named = count("included", "listed");
  const rolls = count("roll");
  if (named === all) return all === 1 ? "Its menu names your fish" : `Its menu names all ${all} fish`;
  if (named > 0) return `Its menu names ${named} of ${all} fish`;
  if (rolls > 0) return rolls === all ? "Your fish only in rolls" : `${rolls} of ${all} fish, only in rolls`;
  return count("unread") > 0 ? "Not known if it has your fish" : "Your fish is not in what we read";
}
