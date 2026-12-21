import { cuts } from "./catalog";
import type { components } from "./api-schema";
import { formatPrice } from "./format";
import type { Spot } from "./places";
import type { CutId } from "./types";

export type CraveAnswer = components["schemas"]["CraveAnswer"];
export type Nearest = components["schemas"]["Nearest"];
export type Wish = components["schemas"]["Wish"];

export const PREPARATIONS: [string, string][] = [
  ["", "Any way"],
  ["nigiri", "Nigiri"],
  ["sashimi", "Sashimi"],
  ["handroll", "Hand roll"],
  ["roll", "Roll"],
];

const KNOWN = new Set<string>(cuts.map((c) => c.id));

export const cutOf = (params: { get(key: string): string | null }): CutId | null => {
  const cut = params.get("cut");
  return cut && KNOWN.has(cut) ? (cut as CutId) : null;
};

/** The request for a craving in the address. Null until a fish is chosen. */
export function cravePath(params: { get(key: string): string | null }, spot: Spot | null): string | null {
  const cut = cutOf(params);
  if (!cut) return null;
  const query = new URLSearchParams({ cut });
  for (const key of ["style", "budget", "near", "mi"]) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  if (!query.has("near") && spot) {
    query.set("lat", spot.lat.toFixed(3));
    query.set("lng", spot.lng.toFixed(3));
  }
  return `/places/crave?${query}`;
}

/** What is off about one wish, or null when it is met. */
export function wishNote({ wish, state }: Wish, { line, perPiece, place }: Nearest, asked: { fish: string; budget: number | null }): string | null {
  if (state === "met") return null;
  if (wish === "fish") return `Not ${asked.fish} by name`;
  if (wish === "style") return `Served as ${line.style === "handroll" ? "a hand roll" : line.style === "roll" ? "a roll" : line.style}`;
  if (wish === "distance") return `${place.distanceMi} mi away`;
  if (state === "unknown") return line.price == null ? "Price not on the menu" : line.style === "roll" ? "Priced as a whole roll" : "Pieces not stated, so the price for one is unknown";
  return `${formatPrice(perPiece! - asked.budget!)} over your limit`;
}
