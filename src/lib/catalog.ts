import ontologyJson from "../../data/ontology.json";
import menusJson from "../../data/sample-menus.json";
import { haversineMiles } from "./geo";
import type { AbsentName, AyceTier, Cut, CutGroup, CutId, MenuItem, Restaurant } from "./types";

export const cuts = ontologyJson.cuts as Cut[];
export const groups = ontologyJson.groups as CutGroup[];
export const absentNames: AbsentName[] = ontologyJson.absent;
/** Names in Japanese script and how they are read, longest first. */
export const japaneseNames: [string, string][] = Object.entries(ontologyJson.japanese);

export const AS_OF = menusJson.asOf;
export const origin = menusJson.origin;

export const restaurants: Restaurant[] = menusJson.restaurants.map((r) => ({
  ...r,
  distanceMi: Math.round(haversineMiles(menusJson.origin, r) * 10) / 10,
}));

export const items = menusJson.items as MenuItem[];
export const ayceTiers = menusJson.ayceTiers as AyceTier[];

const cutById = new Map(cuts.map((c) => [c.id, c]));
const restaurantById = new Map(restaurants.map((r) => [r.id, r]));

export function getCut(id: CutId): Cut {
  const cut = cutById.get(id);
  if (!cut) throw new Error(`Unknown cut: ${id}`);
  return cut;
}

export function getRestaurant(id: string): Restaurant {
  const restaurant = restaurantById.get(id);
  if (!restaurant) throw new Error(`Unknown restaurant: ${id}`);
  return restaurant;
}

export function pricePerPiece(item: Pick<MenuItem, "price" | "pieces">): number {
  return item.price / item.pieces;
}
