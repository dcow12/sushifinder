import { ayceTiers, getCut, getRestaurant, items, pricePerPiece } from "./catalog";
import type { ParsedQuery } from "./parse-query";
import type { AyceTier, Cut, Filters, MenuItem, Restaurant, TierInclusion } from "./types";

export const DEFAULT_FILTERS: Filters = {
  maxDistance: null,
  maxPiecePrice: null,
  maxAycePrice: null,
  mode: "any",
  style: null,
  sort: "match",
};

interface BaseResult {
  id: string;
  restaurant: Restaurant;
  cut: Cut;
  title: string;
  /** "meaning" comes from the search service, the rest from the craving map. */
  match: "direct" | "meaning" | "related" | "browse";
  /** Why a match by meaning was made. */
  reason?: string | null;
  menuText: string;
  lastVerified: string;
}

export interface PieceResult extends BaseResult {
  kind: "piece";
  item: MenuItem;
  perPiece: number;
}

export interface AyceResult extends BaseResult {
  kind: "ayce";
  tier: AyceTier;
  /** The parts of the package that answer the craving, unlimited cuts first. */
  inclusions: TierInclusion[];
}

export type SearchResult = PieceResult | AyceResult;

/** An AYCE package that leaves the craving out, kept so the page can say so. */
export interface Exclusion {
  tier: AyceTier;
  restaurant: Restaurant;
  cuts: Cut[];
}

export interface SearchResponse {
  results: SearchResult[];
  exclusions: Exclusion[];
}

type Craving = Pick<ParsedQuery, "unlimited" | "cuts" | "related" | "excluded" | "absent" | "unknown" | "filters">;

const MATCH_RANK = { direct: 0, browse: 0, meaning: 1, related: 2 };

export function search(craving: Craving, filters: Filters): SearchResponse {
  const strict = craving.unlimited && craving.cuts.length > 0;
  const direct = new Set(craving.cuts);
  const related = new Set(craving.related);
  const excluded = new Set(craving.excluded);
  const browsing = direct.size === 0 && related.size === 0 && craving.absent.length === 0;

  // Asked for something the map does not know: say so instead of listing everything.
  // "AYCE with no time limit" still asks for packages, so those are listed.
  if (browsing && craving.unknown.length > 0 && craving.filters.mode !== "ayce") return { results: [], exclusions: [] };

  const matchOf = (cutId: string): SearchResult["match"] | null => {
    if (excluded.has(cutId)) return null;
    if (browsing) return "browse";
    if (direct.has(cutId)) return "direct";
    return related.has(cutId) ? "related" : null;
  };
  const inRange = (r: Restaurant) =>
    filters.maxDistance === null || r.distanceMi <= filters.maxDistance;

  const results: SearchResult[] = [];

  if (!strict && filters.mode !== "ayce") {
    for (const item of items) {
      const match = matchOf(item.cut);
      const restaurant = getRestaurant(item.restaurantId);
      const perPiece = pricePerPiece(item);
      if (!match || !inRange(restaurant)) continue;
      if (filters.style && item.style !== filters.style) continue;
      if (filters.maxPiecePrice !== null && perPiece > filters.maxPiecePrice) continue;
      results.push({
        kind: "piece",
        id: item.id,
        restaurant,
        cut: getCut(item.cut),
        title: item.name,
        match,
        menuText: item.menuText,
        lastVerified: item.lastVerified,
        item,
        perPiece,
      });
    }
  }

  const exclusions: Exclusion[] = [];
  if (filters.mode !== "alacarte") {
    for (const tier of ayceTiers) {
      const restaurant = getRestaurant(tier.restaurantId);
      if (!inRange(restaurant)) continue;
      if (filters.style && !tier.styles.includes(filters.style)) continue;
      if (filters.maxAycePrice !== null && tier.price > filters.maxAycePrice) continue;

      const wanted = tier.includes.filter((i) => strict ? i.limit == null && matchOf(i.cut) === "direct" : matchOf(i.cut) !== null);
      const answers = wanted.filter((i) => matchOf(i.cut) !== "related");
      const inclusions = (answers.length ? answers : wanted).sort(
        (a, b) => Number(a.limit != null) - Number(b.limit != null),
      );
      if (inclusions.length) {
        const found = inclusions.map((i) => getCut(i.cut));
        results.push({
          kind: "ayce",
          id: tier.id,
          restaurant,
          cut: found[0],
          title: browsing ? tier.name : `${nameFor(found)} AYCE`,
          match: matchOf(found[0].id) ?? "browse",
          menuText: tier.menuText,
          lastVerified: tier.lastVerified,
          tier,
          inclusions,
        });
      }

      const missing = tier.excludes.filter((id) => direct.has(id));
      if (missing.length) exclusions.push({ tier, restaurant, cuts: missing.map(getCut) });
    }
  }

  results.sort(comparator(filters.sort));
  exclusions.sort((a, b) => a.restaurant.distanceMi - b.restaurant.distanceMi);
  return { results, exclusions };
}

/** "Otoro" for one cut, "Bluefin tuna" for several cuts of it. */
function nameFor(found: Cut[]): string {
  if (found.length === 1) return found[0].label;
  const shared = new Set(found.map((c) => c.species));
  return shared.size === 1 ? found[0].species : found.slice(0, 2).map((c) => c.label).join(" and ");
}

function comparator(sort: Filters["sort"]) {
  // A flat AYCE price cannot be ranked against one piece, so pieces come
  // first and packages follow, each ordered by its own price.
  const byPrice = (a: SearchResult, b: SearchResult) =>
    a.kind !== b.kind ? (a.kind === "piece" ? -1 : 1) : priceOf(a) - priceOf(b);
  const byDistance = (a: SearchResult, b: SearchResult) =>
    a.restaurant.distanceMi - b.restaurant.distanceMi;
  // However the list is sorted, a close but different cut never comes before the one asked for.
  const byKinship = (a: SearchResult, b: SearchResult) => Number(a.match === "related") - Number(b.match === "related");
  const byMatch = (a: SearchResult, b: SearchResult) => MATCH_RANK[a.match] - MATCH_RANK[b.match];
  const byVerified = (a: SearchResult, b: SearchResult) =>
    b.lastVerified.localeCompare(a.lastVerified);

  const order = {
    match: [byMatch, byPrice, byDistance],
    price: [byKinship, byPrice, byDistance, byMatch],
    distance: [byKinship, byDistance, byMatch, byPrice],
    verified: [byKinship, byVerified, byMatch, byPrice],
  }[sort];

  return (a: SearchResult, b: SearchResult) => {
    for (const compare of order) {
      const value = compare(a, b);
      if (value !== 0) return value;
    }
    return a.id.localeCompare(b.id);
  };
}

export function priceOf(result: SearchResult): number {
  return result.kind === "piece" ? result.perPiece : result.tier.price;
}

export function lowestPiecePrice(results: SearchResult[]): number | null {
  const prices = results.flatMap((r) => (r.kind === "piece" ? [r.perPiece] : []));
  return prices.length ? Math.min(...prices) : null;
}
