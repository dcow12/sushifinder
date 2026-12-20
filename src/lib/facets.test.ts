import { describe, expect, it } from "vitest";
import { facetsOf, narrow } from "./facets";
import { parseQuery } from "./parse-query";
import { DEFAULT_FILTERS, search } from "./search";
import type { Filters } from "./types";

const QUERIES = ["", "bluefin fatty tuna", "uni", "salmon no shellfish", "scallop"];
const FILTERS: Partial<Filters>[] = [
  {},
  { maxDistance: 10 },
  { maxPiecePrice: 5 },
  { maxAycePrice: 60 },
  { mode: "ayce" },
  { mode: "alacarte", style: "sashimi" },
  { style: "roll" },
  { maxDistance: 15, maxPiecePrice: 8, maxAycePrice: 70, style: "nigiri" },
];

const ids = (results: { id: string }[]) => results.map((r) => r.id).sort();

describe("facets", () => {
  it("narrows to exactly what a search with the same filters finds", () => {
    for (const query of QUERIES) {
      const parsed = parseQuery(query);
      const everything = search(parsed, DEFAULT_FILTERS).results;
      for (const patch of FILTERS) {
        const filters = { ...DEFAULT_FILTERS, ...patch };
        expect(ids(narrow(everything, filters)), `${query} ${JSON.stringify(patch)}`).toEqual(
          ids(search(parsed, filters).results),
        );
      }
    }
  });

  it("counts what choosing an option would show, with the other filters kept", () => {
    const parsed = parseQuery("bluefin fatty tuna");
    const everything = search(parsed, DEFAULT_FILTERS).results;
    const filters: Filters = { ...DEFAULT_FILTERS, maxDistance: 15, style: "nigiri" };
    const facets = facetsOf(everything, filters);
    const shown = (patch: Partial<Filters>) =>
      search(parsed, { ...filters, ...patch }).results.filter((r) => r.match !== "related").length;

    expect(facets.styles.sashimi).toBe(shown({ style: "sashimi" }));
    expect(facets.styles.any).toBe(shown({ style: null }));
    expect(facets.modes.ayce).toBe(shown({ mode: "ayce" }));
    expect(facets.modes.any).toBe(shown({}));
  });

  it("keeps lines beyond a limit, so the slider can show what it leaves out", () => {
    const everything = search(parseQuery("otoro"), DEFAULT_FILTERS).results;
    const { prices } = facetsOf(everything, { ...DEFAULT_FILTERS, maxPiecePrice: 8 });
    expect(prices.some(({ at }) => at <= 8)).toBe(true);
    expect(prices.some(({ at }) => at > 8)).toBe(true);
  });

  it("counts close matches only when there is nothing better", () => {
    const { results } = search(parseQuery("bluefin fatty tuna"), DEFAULT_FILTERS);
    const related = results.filter((r) => r.match === "related");
    expect(related.length).toBeGreaterThan(0);
    expect(facetsOf(results, DEFAULT_FILTERS).modes.any).toBe(results.length - related.length);
    expect(facetsOf(related, DEFAULT_FILTERS).modes.any).toBe(related.length);
  });
});
