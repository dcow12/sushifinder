import { parseQuery, type ParsedQuery } from "./parse-query";
import { DEFAULT_FILTERS } from "./search";
import type { Filters, Mode, Sort, Style } from "./types";

/**
 * The URL holds the sentence plus only those filters that differ from what the
 * sentence already says, so a link stays readable and a removed chip stays
 * removed.
 */

const NUMBER_KEYS = { mi: "maxDistance", pc: "maxPiecePrice", pp: "maxAycePrice" } as const;
const MODES: Mode[] = ["any", "alacarte", "ayce"];
const STYLES: Style[] = ["nigiri", "sashimi", "roll", "handroll"];
const SORTS: Sort[] = ["match", "price", "distance", "verified"];

export interface SearchState {
  query: string;
  parsed: ParsedQuery;
  filters: Filters;
}

type ParamReader = Pick<URLSearchParams, "get">;

const oneOf = <T extends string>(value: string | null, allowed: T[]): T | undefined =>
  allowed.find((option) => option === value);

export function readSearchState(params: ParamReader): SearchState {
  const query = (params.get("q") ?? "").slice(0, 200);
  const parsed = parseQuery(query);
  const filters: Filters = { ...DEFAULT_FILTERS, ...parsed.filters };

  for (const [key, field] of Object.entries(NUMBER_KEYS)) {
    const raw = params.get(key);
    if (raw === "any") filters[field] = null;
    else if (raw && Number.isFinite(Number(raw)) && Number(raw) > 0) filters[field] = Number(raw);
  }
  filters.mode = oneOf(params.get("mode"), MODES) ?? filters.mode;
  filters.sort = oneOf(params.get("sort"), SORTS) ?? filters.sort;
  const style = params.get("style");
  if (style === "any") filters.style = null;
  else filters.style = oneOf(style, STYLES) ?? filters.style;

  return { query, parsed, filters };
}

export function writeSearchParams(query: string, filters: Filters): string {
  const base: Filters = { ...DEFAULT_FILTERS, ...parseQuery(query).filters };
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  for (const [key, field] of Object.entries(NUMBER_KEYS)) {
    if (filters[field] !== base[field]) params.set(key, filters[field]?.toString() ?? "any");
  }
  if (filters.mode !== base.mode) params.set("mode", filters.mode);
  if (filters.style !== base.style) params.set("style", filters.style ?? "any");
  if (filters.sort !== base.sort) params.set("sort", filters.sort);
  return params.toString();
}
