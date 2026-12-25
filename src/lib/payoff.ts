import { cuts, getCut } from "./catalog";
import { formatPriceShort, midSentence } from "./format";
import { COMMON, MOST_CUTS, writeOrder, type Order } from "./order";
import type { PlacePackage, Spot } from "./places";
import { capitalize } from "./taste";
import type { CutId } from "./types";
import { yardstick, type AyceWorth, type Yardstick } from "./worth";

/** How many pieces a real set price takes to pay off, at prices a menu near it states. */

export interface Hunger {
  fish: CutId[];
  pieces: number;
  day: "weekday" | "weekend";
  meal: "lunch" | "dinner" | null;
  miles: number | null;
  budget: number | null;
  near: string | null;
}

export const PIECES = [6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36];
export const MILES = [10, 25, 50, 100];
export const BUDGETS = [15, 20, 25, 30, 40];
export const FIRST_FISH = ["salmon", "maguro", "hamachi", "unagi"] as CutId[];

const KNOWN = new Set<string>(cuts.map((cut) => cut.id));
const oneOf = (options: number[], text: string | null) => options.find((option) => String(option) === text) ?? null;

export function readHunger(params: Pick<URLSearchParams, "get">): Hunger {
  const fish = params.get("fish");
  const meal = params.get("meal");
  return {
    // No fish in the address starts with an example. An empty list was cleared by the visitor.
    fish: fish === null ? FIRST_FISH : [...new Set(fish.split(",").filter((cut) => KNOWN.has(cut)))].slice(0, MOST_CUTS) as CutId[],
    pieces: oneOf(PIECES, params.get("n")) ?? 14,
    day: params.get("day") === "weekday" ? "weekday" : "weekend",
    meal: meal === "lunch" || meal === "dinner" ? meal : null,
    miles: oneOf(MILES, params.get("mi")),
    budget: oneOf(BUDGETS, params.get("max")),
    near: params.get("near"),
  };
}

export function hungerPath({ fish, pieces, day, meal, miles, budget, near }: Hunger): string {
  const query = new URLSearchParams({ fish: fish.join(","), n: String(pieces), day });
  if (meal) query.set("meal", meal);
  if (miles) query.set("mi", String(miles));
  if (budget) query.set("max", String(budget));
  if (near) query.set("near", near);
  return `/ayce/optimizer?${query}`;
}

/** Fish to choose from: the common ones, and any other that a link brought along. */
export const choices = (fish: CutId[]): CutId[] => [...COMMON, ...fish.filter((cut) => !COMMON.includes(cut))];

/** The pieces spread over the fish in turn, at least one of each. */
export const spread = (fish: CutId[], pieces: number): Order =>
  Object.fromEntries(fish.map((cut, i) => [cut, Math.max(1, Math.floor(pieces / fish.length) + (i < pieces % fish.length ? 1 : 0))])) as Order;

export function hungerRequest({ fish, pieces, near }: Hunger, spot: Spot | null): string | null {
  if (!fish.length) return null;
  const query = new URLSearchParams({ want: writeOrder(spread(fish, pieces)) });
  if (near) query.set("near", near);
  else if (spot) {
    query.set("lat", spot.lat.toFixed(3));
    query.set("lng", spot.lng.toFixed(3));
  }
  return `/places/ayce/worth?${query}`;
}

/** Past this many, nobody gets there. */
const MOST = 99;

/** How many pieces it takes to reach a price when the fish are eaten in turn. Null when nobody would get there. */
export function piecesToReach(price: number, each: number[]): number | null {
  if (!each.length) return null;
  let cents = Math.round(price * 100);
  for (let piece = 1; piece <= MOST; piece++) {
    cents -= Math.round(each[(piece - 1) % each.length] * 100);
    if (cents <= 0) return piece;
  }
  return null;
}

export interface Payoff {
  found: AyceWorth;
  offer: PlacePackage;
  /** Whose prices the pieces are counted at. Null when no menu in reach prices all of the fish. */
  held: Yardstick | null;
  after: number | null;
  /** What the pieces cost there one by one. */
  worth: number | null;
  /** What the menu leaves open about the day. */
  ask: string | null;
}

export interface Passed {
  found: AyceWorth;
  offer: PlacePackage;
  reason: string;
}

/** "Available every Sunday" and "weekends only", in the words of the offer itself. */
const NOT_WEEKDAYS = /\bevery (sunday|saturday|weekend)\b|\b(sunday|saturday|weekend)s? only\b/i;

function whyNot({ place }: AyceWorth, offer: PlacePackage, hunger: Hunger): string | null {
  const { meal, day, budget, miles, fish } = hunger;
  const left = fish.filter((cut) => offer.excludes?.includes(cut));
  if (day === "weekend" && offer.weekdaysOnly) return "Weekdays only";
  const stated = NOT_WEEKDAYS.exec(offer.menuText);
  if (day === "weekday" && stated) return `${capitalize((stated[1] ?? stated[2]).toLowerCase())}s only`;
  if (meal === "lunch" && offer.meal === "dinner") return "Dinner price";
  if (meal === "dinner" && (offer.meal === "lunch" || offer.meal === "brunch")) return offer.meal === "lunch" ? "Lunch price" : "Brunch price";
  if (budget !== null && offer.price > budget) return `Costs more than ${formatPriceShort(budget)}`;
  if (miles !== null && place.distanceMi != null && place.distanceMi > miles) return `${place.distanceMi} mi away`;
  return left.length ? `Leaves out ${left.map((cut) => midSentence(getCut(cut).label)).join(" and ")}` : null;
}

function openQuestion(offer: PlacePackage, day: Hunger["day"]): string | null {
  if (offer.meal === "lunch" && day === "weekend") return "Its menu does not say whether the lunch price holds on weekends";
  if (offer.meal === "brunch" && day === "weekday") return "Its menu does not say on which days it serves brunch";
  return null;
}

/** Every set price that fits, the one paid off soonest first, and why the others do not fit. */
export function payoffs(places: AyceWorth[], hunger: Hunger): { fits: Payoff[]; passed: Passed[] } {
  const fits: Payoff[] = [];
  const passed: Passed[] = [];
  for (const found of places) {
    const best = yardstick(found);
    // Half of the fish without a price would make every count too high.
    const held = best?.complete ? best : null;
    const each = held?.quote.items.map((item) => item.line!.price! / item.line!.pieces!) ?? [];
    for (const offer of found.packages) {
      const reason = whyNot(found, offer, hunger);
      if (reason) {
        passed.push({ found, offer, reason });
        continue;
      }
      const worth = held ? Array.from({ length: hunger.pieces }, (_, i) => each[i % each.length]).reduce((sum, price) => sum + price, 0) : null;
      fits.push({ found, offer, held, after: piecesToReach(offer.price, each), worth, ask: openQuestion(offer, hunger.day) });
    }
  }
  const last = (payoff: Payoff) => payoff.after ?? (payoff.held ? MOST + 1 : MOST + 2);
  fits.sort((a, b) => last(a) - last(b) || a.offer.price - b.offer.price || a.offer.id.localeCompare(b.offer.id));
  return { fits, passed };
}

/** What a count means for this appetite, in words. */
export function payoffNote({ after, held }: Pick<Payoff, "after" | "held">, pieces: number): string {
  if (!held) return "No menu within 40 miles prices all of these fish by the piece";
  if (after === null) return `More than ${MOST} pieces to pay off`;
  if (after === pieces) return "Would pay off with your last piece";
  if (after < pieces) return `Would pay off after ${after} ${after === 1 ? "piece" : "pieces"}, ${pieces - after} to spare`;
  return `Would take ${after} pieces, ${after - pieces} more than you eat`;
}
