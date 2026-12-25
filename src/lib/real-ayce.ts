import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { components } from "./api-schema";
import type { Formats } from "./ordering";
import { townOf } from "./places";
import { ownMenus } from "./real-counts";

type Place = Pick<components["schemas"]["PlaceCard"], "id" | "name" | "city" | "countyName" | "state" | "status">;

export interface AycePlace {
  place: Place;
  formats: Formats;
}

const rows = <T,>(name: string): T[] =>
  readFileSync(join(process.cwd(), "data/real", name), "utf8")
    .trim()
    .split("\n")
    .map((row) => JSON.parse(row) as T);

/** Open places whose all you can eat is confirmed and running, by state and then name. */
export function confirmedAyce(places: Place[], formats: Formats[]): AycePlace[] {
  const known = new Map(places.map((place) => [place.id, place]));
  return formats
    .filter((found) => found.ayce?.state === "yes")
    .flatMap((found) => {
      const place = known.get(found.place);
      return place && place.status === "open" ? [{ place, formats: found }] : [];
    })
    .sort((a, b) => a.place.state.localeCompare(b.place.state) || a.place.name.localeCompare(b.place.name));
}

export interface PricedAyce {
  id: string;
  name: string;
  town: string;
  state: string;
  /** Kinds of fish its own menu prices for a stated number of pieces. */
  pieces: number;
  /** Its page gives the prices by the piece for take-out. */
  takeout: boolean;
}

type Menu = components["schemas"]["PlaceMenu"];

/** The confirmed places whose set price was read. The others cannot be held against anything. */
export function pricedAyce(found: AycePlace[], menus: Pick<Menu, "place" | "lines" | "packages">[]): PricedAyce[] {
  const read = new Map(menus.map((menu) => [menu.place, menu]));
  return found.flatMap(({ place, formats }) => {
    const menu = read.get(place.id);
    if (!menu?.packages?.length) return [];
    const priced = (menu.lines ?? []).filter((line) => (line.style === "nigiri" || line.style === "sashimi") && line.price && line.pieces);
    return [{ id: place.id, name: place.name, town: townOf(place), state: place.state, pieces: new Set(priced.map((line) => line.cut)).size, takeout: formats.byPiece?.channel === "takeout" }];
  });
}

export const realPriced = () => pricedAyce(realAyce(), ownMenus(rows<Menu>("menus.jsonl"), rows<Formats>("formats.jsonl")));

/** Read while the site is built, so only for server components. */
export const realAyce = () => confirmedAyce(rows<Place>("places.jsonl"), rows<Formats>("formats.jsonl"));
