import { cuts } from "./catalog";
import type { components } from "./api-schema";
import { formatPrice } from "./format";
import type { Spot } from "./places";
import type { CutId } from "./types";

export type OrderAnswer = components["schemas"]["OrderAnswer"];
export type Quote = components["schemas"]["Quote"];
export type OrderItem = components["schemas"]["OrderItem"];
export type Order = Partial<Record<CutId, number>>;

export const MOST_CUTS = 12;
export const MOST_PIECES = 60;

/** Offered first, by how many real menus list them. */
export const COMMON: CutId[] = ["salmon", "maguro", "hamachi", "unagi", "ebi", "hotate", "ikura", "uni", "tako", "saba", "tai", "toro-any"] as CutId[];

const KNOWN = new Set<string>(cuts.map((c) => c.id));

/** Reads "salmon:4,uni:2" from the address and leaves out what it does not understand. */
export function parseOrder(text: string | null): Order {
  const order: Order = {};
  for (const part of (text ?? "").split(",")) {
    const [cut, count] = part.split(":");
    const pieces = Number(count);
    if (KNOWN.has(cut) && Number.isInteger(pieces) && pieces > 0 && Object.keys(order).length < MOST_CUTS) order[cut as CutId] = Math.min(pieces, MOST_PIECES);
  }
  return order;
}

export const writeOrder = (order: Order) =>
  Object.entries(order)
    .filter(([, pieces]) => pieces)
    .map(([cut, pieces]) => `${cut}:${pieces}`)
    .join(",");

export function orderPath(order: Order, near: string | null, spot: Spot | null): string | null {
  const want = writeOrder(order);
  if (!want) return null;
  const params = new URLSearchParams({ want });
  if (near) params.set("near", near);
  else if (spot) {
    params.set("lat", spot.lat.toFixed(3));
    params.set("lng", spot.lng.toFixed(3));
  }
  return `/places/order?${params}`;
}

/** What the menu says about one item, in a few words. */
export function itemNote({ state, line, orders, pieces }: OrderItem): string {
  if (state === "missing") return "Not on the menu we read";
  if (state === "no-price") return "On the menu, no price";
  if (state === "no-count") return `${formatPrice(line!.price!)} an order, pieces not stated`;
  const served = orders! * line!.pieces!;
  const sets = line!.pieces === 1 ? `${formatPrice(line!.price!)} a piece` : `${orders} × ${line!.pieces} pieces at ${formatPrice(line!.price!)}`;
  return served > pieces ? `${sets}, ${served - pieces} more than you asked` : sets;
}
