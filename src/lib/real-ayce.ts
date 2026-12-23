import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { components } from "./api-schema";
import type { Formats } from "./ordering";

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

/** Read while the site is built, so only for server components. */
export const realAyce = () => confirmedAyce(rows<Place>("places.jsonl"), rows<Formats>("formats.jsonl"));
