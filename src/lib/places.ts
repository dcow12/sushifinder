import type { components } from "./api-schema";
import { formatPrice, formatPriceShort, plural } from "./format";
import type { FilterChip } from "./describe";
import { STYLE_LABELS } from "./describe";
import type { Style } from "./types";

/** Real restaurants, as the service knows them. The samples have types of their own. */

type Schemas = components["schemas"];

export type PlaceSearch = Schemas["PlaceSearch"];
export type PlaceResult = Schemas["PlaceResult"];
export type PlaceCard = Schemas["PlaceCard"];
export type PlaceLine = Schemas["PlaceLine"];
export type PlacePackage = Schemas["PlacePackage"];
export type PlacePoint = Schemas["Point"];
export type PlacePage = Schemas["PlacePage"];
export type MenuStatus = Schemas["MenuSummary"]["status"];

/** What holds a set price back, in a few words. A limit that is missing here was not found, which is not the same as none. */
export function offerLimits(offer: Pick<PlacePackage, "timeLimitMinutes" | "weekdaysOnly" | "sashimiExtra">): string[] {
  return [
    ...(offer.timeLimitMinutes != null ? [`${offer.timeLimitMinutes} minutes`] : []),
    ...(offer.weekdaysOnly ? ["weekdays only"] : []),
    ...(offer.sashimiExtra ? ["sashimi costs extra"] : []),
  ];
}

/** One quote per source and price; serving variants still stay in the full menu. */
export function menuQuotes(lines: PlaceLine[]): PlaceLine[] {
  const seen = new Set<string>();
  return lines.filter((line) => {
    const key = JSON.stringify([line.url, line.menuText, line.price]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** How many dishes a menu lists. One sold as nigiri or as sashimi is two lines, but one dish. */
export function countDishes(lines: Pick<PlaceLine, "name" | "menuText" | "url">[]): number {
  return new Set(lines.map((line) => JSON.stringify([line.url, line.menuText, line.name]))).size;
}

export interface Spot {
  lat: number;
  lng: number;
}

/** Everything a search link may carry. Where the visitor stands is not among them. */
export const SHARED_KEYS = ["q", "near", "box", "mi", "pc", "pp", "mode", "style", "sort", "kind", "view"] as const;
export type SharedKey = (typeof SHARED_KEYS)[number];
export type PlaceView = "list" | "map";

type Reader = Pick<URLSearchParams, "get">;

/** The address without anything that does not belong in a shared link. */
export function sharedParams(params: Reader): URLSearchParams {
  const kept = new URLSearchParams();
  for (const key of SHARED_KEYS) {
    const value = params.get(key)?.trim();
    if (value) kept.set(key, value.slice(0, 200));
  }
  return kept;
}

/** Changes some parts of the address. Null takes a part away. */
export function withParams(params: Reader, patch: Partial<Record<SharedKey, string | null>>): string {
  const next = sharedParams(params);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === "") next.delete(key);
    else if (value !== undefined) next.set(key, value);
  }
  return next.toString();
}

/** What the service is asked. The spot goes to our own service only, never into the address. */
export function searchPath(params: Reader, spot: Spot | null, offset = 0): string {
  const asked = sharedParams(params);
  asked.delete("view");
  if (spot && !asked.has("near")) {
    // A tenth of a mile is all that distances need.
    asked.set("lat", spot.lat.toFixed(3));
    asked.set("lng", spot.lng.toFixed(3));
  }
  if (offset) asked.set("offset", String(offset));
  return `/places/search?${asked}`;
}

/** A name that says all you can eat is not proof of it. The confirmed answer is under ordering. */
export const kindOf = (place: Pick<PlaceCard, "kind">) => (place.kind === "All you can eat" ? null : (place.kind ?? null));

export const KINDS = ["Omakase", "Revolving sushi", "Hibachi and steakhouse", "Asian fusion", "Counter in a store"];

/** Which part of the address each chip clears. */
export type PlaceChip = Omit<FilterChip, "key"> & { key: SharedKey };

export function placeChips(filters: PlaceSearch["filters"], box: boolean): PlaceChip[] {
  const chips: PlaceChip[] = [];
  if (box) chips.push({ key: "box", label: "Only the map area" });
  if (filters.maxDistance != null) chips.push({ key: "mi", label: `Within ${filters.maxDistance} mi` });
  if (filters.mode === "ayce") chips.push({ key: "mode", label: "AYCE" });
  if (filters.mode === "alacarte") chips.push({ key: "mode", label: "By the piece" });
  if (filters.mode === "both") chips.push({ key: "mode", label: "AYCE and by the piece" });
  if (filters.maxPiecePrice != null) chips.push({ key: "pc", label: `Up to ${formatPriceShort(filters.maxPiecePrice)} a piece` });
  if (filters.maxAycePrice != null) chips.push({ key: "pp", label: `AYCE up to ${formatPriceShort(filters.maxAycePrice)}` });
  if (filters.style) chips.push({ key: "style", label: STYLE_LABELS[filters.style as Style] });
  if (filters.kind) chips.push({ key: "kind", label: filters.kind });
  return chips;
}

/** What a removed chip leaves in the address: "any" overrules the sentence. */
export const cleared = (key: SharedKey): string | null => (key === "box" ? null : "any");

/** Why a restaurant has no menu here, in the words of the page. */
export const MENU_GAPS: Record<Exclude<MenuStatus, "read">, string> = {
  nothing: "No sushi menu found on its site",
  scripts: "Its menu only loads in a browser",
  blocked: "Its site asks software not to read it",
  unreachable: "Its site did not answer",
  elsewhere: "The site linked to it only gives phone numbers from outside this area",
  gone: "Its web address no longer works, so it may have closed",
  "no-site": "No site of its own is known",
  unread: "Menu not read yet",
};

export interface PriceTag {
  amount: string;
  unit: string;
  ayce?: boolean;
}

/** The price that leads a result. Never a guess: without a piece count it is the price of the order. */
export function priceTag(result: PlaceResult): PriceTag | null {
  const [first] = result.lines ?? [];
  if (result.perPiece != null) return { amount: formatPrice(result.perPiece), unit: "a piece" };
  const priced = (result.lines ?? []).filter((line) => line.price != null);
  const [offer] = result.packages ?? [];
  if (offer && (!first || !priced.length || result.inferred))
    return { amount: formatPriceShort(offer.price), unit: "per person", ayce: true };
  if (!priced.length) return null;
  const lowest = Math.min(...priced.map((line) => line.price!));
  return { amount: formatPriceShort(lowest), unit: "an order" };
}

/** "$17 for 2", "$8.50, pieces not stated" or "no price on the menu". */
export function linePrice({ price, pieces }: Pick<PlaceLine, "price" | "pieces">): string {
  if (price == null) return pieces ? `${plural(pieces, "piece")}, no price` : "No price on the menu";
  if (!pieces) return formatPriceShort(price);
  return pieces === 1 ? `${formatPriceShort(price)} a piece` : `${formatPriceShort(price)} for ${pieces}`;
}

/** "Arlington, VA", or the county when the address names no town. */
export const townOf = (place: Pick<PlaceCard, "city" | "countyName" | "state">) =>
  `${place.city ?? (place.state === "DC" ? "Washington" : place.countyName)}, ${place.state}`;

/** The first part of a menu line, which holds the dish and its price. */
export function quote(text: string, most = 110): string {
  const plain = text.replace(/\s+/g, " ").trim();
  return plain.length > most ? `${plain.slice(0, most).replace(/\s\S*$/, "")}…` : plain;
}

/** Only web addresses become links, whatever a source says. */
export function safeUrl(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

export function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return digits.length === 10 ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}` : phone;
}

/** Whether the sentence asks for places around the visitor. */
/** What an alert can keep from a search. A map view or the visitor's spot is not part of it. */
export function alertParams(params: Reader): string {
  const kept = new URLSearchParams();
  for (const key of ["q", "near", "mi", "pc", "style"] as const) {
    const value = params.get(key);
    if (value && value !== "any") kept.set(key, value);
  }
  return kept.toString();
}

export const wantsNearby = (query: string) => /\b(?:near\s+(?:me|by|here)|nearest|nearby|closest|around me|close to me)\b/i.test(query);
