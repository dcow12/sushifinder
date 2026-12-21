import history from "../../data/sample-sightings.json";
import type { components } from "./api-schema";
import { cuts, getCut, pricePerPiece } from "./catalog";
import { daysBetween, formatMonths, MONTHS } from "./format";
import type { Catalog, Cut } from "./types";

export type RareCut = components["schemas"]["RareCut"];
export type Place = components["schemas"]["RarePlace"];
export type Check = components["schemas"]["Check"];

interface Sighting extends Check {
  menuText: string | null;
}

/** The same answer the service gives, from the bundled menus and the checks before them. */
export function fromCatalog({ restaurants, items }: Catalog): RareCut[] {
  return cuts
    .filter((cut) => cut.rare)
    .map((cut) => ({
      cut: cut.id,
      places: restaurants
        .flatMap((restaurant): Place[] => {
          const here = (entry: { cut: string; restaurantId: string }) =>
            entry.cut === cut.id && entry.restaurantId === restaurant.id;
          const sightings: Sighting[] = [
            ...history.sightings.filter(here).map((s) => ({ ...s, date: s.seenOn })),
            ...items
              .filter(here)
              .map((i) => ({ date: i.lastVerified, onMenu: true, perPiece: pricePerPiece(i), menuText: i.menuText })),
          ];
          const seen = sightings.filter((s) => s.onMenu).at(-1);
          if (!seen) return [];
          const last = sightings[sightings.length - 1];
          return [
            {
              restaurant,
              onMenu: last.onMenu,
              lastChecked: last.date,
              lastSeen: seen.date,
              perPiece: seen.perPiece!,
              menuText: seen.menuText!,
              checks: sightings.map(({ date, onMenu, perPiece }) => ({ date, onMenu, perPiece })),
            },
          ];
        })
        .sort(
          (a, b) =>
            Number(b.onMenu) - Number(a.onMenu) ||
            b.lastSeen.localeCompare(a.lastSeen) ||
            a.restaurant.distanceMi - b.restaurant.distanceMi,
        ),
    }));
}

export interface SeasonState {
  inSeason: boolean;
  text: string;
}

/** Whether a cut is in season in a month from 1 to 12, and when that changes. */
export function seasonIn(cut: Pick<Cut, "season">, month: number): SeasonState {
  const months = cut.season?.months ?? [];
  if (!months.length || months.length === 12) return { inSeason: false, text: "No season, sold all year" };
  const inSeason = months.includes(month);
  let next = month;
  while (months.includes(next) === inSeason) next = (next % 12) + 1;
  if (!inSeason) return { inSeason, text: `Out of season until ${MONTHS[next - 1]}` };
  const last = next === 1 ? 12 : next - 1;
  return { inSeason, text: `In season until ${last === month ? "the end of " : ""}${MONTHS[last - 1]}` };
}

/** In season first, then whatever was seen most recently. */
export function inOrder(rare: RareCut[], month: number): RareCut[] {
  const key = (r: RareCut) =>
    `${seasonIn(getCut(r.cut), month).inSeason ? 1 : 0}${r.places.find((p) => p.onMenu)?.lastSeen ?? ""}`;
  return [...rare].sort((a, b) => key(b).localeCompare(key(a)));
}

export interface Axis {
  /** Where a date falls, from 0 to 1. */
  at: (iso: string) => number;
  months: { label: string; at: number }[];
}

/** One time axis for every place, from the first check to today. */
export function timeAxis(rare: RareCut[], today: string): Axis {
  const dates = rare.flatMap((r) => r.places.flatMap((p) => p.checks.map((c) => c.date)));
  const first = dates.reduce((a, b) => (a < b ? a : b), today);
  const last = dates.reduce((a, b) => (a > b ? a : b), today);
  const days = Math.max(1, daysBetween(first, last));
  const at = (iso: string) => daysBetween(first, iso) / days;
  const months = [];
  let [year, month] = first.split("-").map(Number);
  for (;;) {
    month += 1;
    if (month > 12) [year, month] = [year + 1, 1];
    const start = `${year}-${String(month).padStart(2, "0")}-01`;
    if (start > last) break;
    months.push({ label: MONTHS[month - 1], at: at(start) });
  }
  return { at, months };
}

/** Stretches in which every check found it. */
export function runs(checks: Check[]): [string, string][] {
  const found: [string, string][] = [];
  let open = false;
  for (const check of checks) {
    if (check.onMenu && open) found[found.length - 1][1] = check.date;
    else if (check.onMenu) found.push([check.date, check.date]);
    open = check.onMenu;
  }
  return found;
}

export const seasonLabel = (cut: Cut) => (cut.season ? `${formatMonths(cut.season.months)}. ${cut.season.note}` : "");
