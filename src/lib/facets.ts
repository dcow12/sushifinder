import { pricePerPiece } from "./catalog";
import type { SearchResult } from "./search";
import type { Filters, Mode, Style } from "./types";

type Dimension = "distance" | "price" | "package" | "mode" | "style";

/** The same rules as the search itself, one filter at a time, so one can be left out. */
const RULES: Record<Dimension, (result: SearchResult, filters: Filters) => boolean> = {
  distance: ({ restaurant }, { maxDistance }) => maxDistance === null || restaurant.distanceMi <= maxDistance,
  price: (result, { maxPiecePrice }) =>
    maxPiecePrice === null || result.kind === "ayce" || pricePerPiece(result.item) <= maxPiecePrice,
  package: (result, { maxAycePrice }) =>
    maxAycePrice === null || result.kind === "piece" || result.tier.price <= maxAycePrice,
  mode: ({ kind }, { mode }) => mode === "any" || (mode === "ayce") === (kind === "ayce"),
  style: (result, { style }) =>
    style === null || (result.kind === "piece" ? result.item.style === style : result.tier.styles.includes(style)),
};

export function narrow(results: SearchResult[], filters: Filters, except?: Dimension): SearchResult[] {
  const rules = (Object.keys(RULES) as Dimension[]).filter((name) => name !== except).map((name) => RULES[name]);
  return results.filter((result) => rules.every((rule) => rule(result, filters)));
}

/** Where one menu line sits on a slider. */
export interface Grain {
  at: number;
  ayce: boolean;
}

export interface Facets {
  distances: Grain[];
  prices: Grain[];
  packages: Grain[];
  modes: Record<Mode, number>;
  styles: Record<Style | "any", number>;
}

/**
 * What each filter would leave, given all the others. Takes every result for a
 * craving without filters. Close but different cuts only count when there is
 * nothing better, as in the line above the results.
 */
export function facetsOf(results: SearchResult[], filters: Filters): Facets {
  const exact = results.filter((r) => r.match !== "related");
  const pool = exact.length ? exact : results;

  const byMode = narrow(pool, filters, "mode");
  const byStyle = narrow(pool, filters, "style");
  const withStyle = (style: Style) => narrow(byStyle, { ...filters, style }).length;
  const ayce = byMode.filter((r) => r.kind === "ayce").length;

  return {
    distances: narrow(pool, filters, "distance").map((r) => ({ at: r.restaurant.distanceMi, ayce: r.kind === "ayce" })),
    prices: narrow(pool, filters, "price").flatMap((r) => (r.kind === "piece" ? [{ at: r.perPiece, ayce: false }] : [])),
    packages: narrow(pool, filters, "package").flatMap((r) => (r.kind === "ayce" ? [{ at: r.tier.price, ayce: true }] : [])),
    modes: { any: byMode.length, alacarte: byMode.length - ayce, ayce },
    styles: {
      any: byStyle.length,
      nigiri: withStyle("nigiri"),
      sashimi: withStyle("sashimi"),
      roll: withStyle("roll"),
      handroll: withStyle("handroll"),
    },
  };
}
