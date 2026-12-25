import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { components } from "./api-schema";
import type { CutId, Neta } from "./types";
import { getCut } from "./catalog";

type Menu = components["schemas"]["PlaceMenu"];
type Formats = { place: string; site?: { url?: string | null } | null };

const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** Read while the site is built, so only for server components. */
const read = (name: string) => readFileSync(join(process.cwd(), "data/real", name), "utf8");

const CRAVINGS: [string, CutId[]][] = [
  ["Fatty tuna", ["toro-any", "otoro", "chutoro"]],
  ["Sea urchin", ["uni", "hokkaido-uni"]],
  ["Salmon belly", ["salmon-belly"]],
  ["Scallop", ["hotate"]],
  ["Yellowtail", ["hamachi"]],
  ["Eel", ["unagi", "anago"]],
  ["Salmon roe", ["ikura"]],
] as [string, CutId[]][];

export interface CravingRow {
  name: string;
  neta: Neta;
  /** Menus that list it as nigiri. */
  places: number;
  /** The lowest price for one piece, on menus that state how many pieces come. */
  from: number;
}

export function countReal(menus: Menu[]): { read: number; rows: CravingRow[] } {
  const rows = CRAVINGS.map(([name, cuts]) => {
    const places = new Set<string>();
    let from = Infinity;
    for (const menu of menus) {
      for (const line of menu.lines ?? []) {
        if (line.style !== "nigiri" || !cuts.includes(line.cut as CutId)) continue;
        places.add(menu.place);
        if (line.price && line.pieces) from = Math.min(from, line.price / line.pieces);
      }
    }
    return { name, neta: getCut(cuts[0]).neta, places: places.size, from };
  });
  return {
    read: menus.filter((menu) => menu.status === "read").length,
    rows: rows.filter((row) => row.places && row.from < Infinity).sort((a, b) => a.from - b.from),
  };
}

/** Without menus read from an address that turned out to be another business. */
export function ownMenus(menus: Menu[], formats: Formats[]): Menu[] {
  const sites = new Map(formats.map((row) => [row.place, row.site]));
  return menus.filter((menu) => {
    const site = sites.get(menu.place);
    return !site || (menu.urls ?? []).some((url) => site.url && host(url) === host(site.url));
  });
}

export function realCounts() {
  const rows = <T,>(name: string) =>
    read(name)
      .trim()
      .split("\n")
      .map((row) => JSON.parse(row) as T);
  const menus = ownMenus(rows<Menu>("menus.jsonl"), rows<Formats>("formats.jsonl"));
  return { sushi: JSON.parse(read("coverage.json")).totals.sushi as number, ...countReal(menus) };
}
