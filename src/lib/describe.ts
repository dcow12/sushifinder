import { getCut } from "./catalog";
import { formatPriceShort, plural } from "./format";
import type { ParsedQuery } from "./parse-query";
import { lowestPiecePrice, type SearchResult } from "./search";
import type { Filters, Neta, Style } from "./types";

export const STYLE_LABELS: Record<Style, string> = {
  nigiri: "Nigiri",
  sashimi: "Sashimi",
  roll: "Rolls",
  handroll: "Hand rolls",
};

export type FilterKey = "maxDistance" | "mode" | "maxPiecePrice" | "maxAycePrice" | "style";

export interface FilterChip {
  key: FilterKey;
  label: string;
}

/** The active filters in words, in the order they appear on the page. */
export function describeFilters(filters: Filters): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.maxDistance !== null) chips.push({ key: "maxDistance", label: `Within ${filters.maxDistance} mi` });
  if (filters.mode === "ayce") chips.push({ key: "mode", label: "AYCE only" });
  if (filters.mode === "alacarte") chips.push({ key: "mode", label: "By the piece only" });
  if (filters.maxPiecePrice !== null)
    chips.push({ key: "maxPiecePrice", label: `Up to ${formatPriceShort(filters.maxPiecePrice)} a piece` });
  if (filters.maxAycePrice !== null)
    chips.push({ key: "maxAycePrice", label: `AYCE up to ${formatPriceShort(filters.maxAycePrice)}` });
  if (filters.style) chips.push({ key: "style", label: STYLE_LABELS[filters.style] });
  return chips;
}

export function listCuts(ids: string[], max = 3): string {
  const names = ids.slice(0, max).map((id) => getCut(id).label);
  const rest = ids.length - names.length;
  if (rest > 0) return `${names.join(", ")} and ${rest} more`;
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
}

export function summarizeResults(results: SearchResult[]): string {
  const direct = results.filter((r) => r.match !== "related");
  const lowest = lowestPiecePrice(direct);
  const ayce = direct.filter((r) => r.kind === "ayce").length;
  const pieces = direct.length - ayce;
  const parts = [];
  if (pieces) parts.push(`${plural(pieces, "menu line")}${lowest ? ` from ${formatPriceShort(lowest)} a piece` : ""}`);
  if (ayce) parts.push(`${plural(ayce, "AYCE match", "AYCE matches")}`);
  return parts.join(" and ");
}

/** The drawing that stands for a craving. */
export function netaFor(parsed: Pick<ParsedQuery, "cuts">): Neta {
  return parsed.cuts.length ? getCut(parsed.cuts[0]).neta : "otoro";
}
