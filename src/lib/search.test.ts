import { describe, expect, it } from "vitest";
import { parseQuery } from "./parse-query";
import { DEFAULT_FILTERS, lowestPiecePrice, search } from "./search";
import { readSearchState, writeSearchParams } from "./search-params";
import type { Filters } from "./types";

const run = (query: string, overrides: Partial<Filters> = {}) => {
  const parsed = parseQuery(query);
  return search(parsed, { ...DEFAULT_FILTERS, ...parsed.filters, ...overrides });
};

describe("search", () => {
  it("finds the three rows from the project description", () => {
    const { results } = run("bluefin tuna");
    const a = results.find((r) => r.id === "a-otoro-nigiri");
    const b = results.find((r) => r.id === "b-chutoro-nigiri");
    const c = results.find((r) => r.id === "c-premium");
    expect(a).toMatchObject({ kind: "piece", perPiece: 8.5, restaurant: { distanceMi: 2.3 } });
    expect(b).toMatchObject({ kind: "piece", perPiece: 6, restaurant: { distanceMi: 4.1 } });
    expect(c).toMatchObject({ kind: "ayce", tier: { price: 65 }, restaurant: { distanceMi: 5.2 } });
  });

  it("answers the unlimited bluefin sentence with packages only", () => {
    const { results } = run("Find unlimited bluefin tuna within 20 miles for under $70.");
    expect(results.map(r => r.id)).toContain("c-premium");
    expect(results.map(r => r.id)).not.toContain("e-all");
    for (const r of results) {
      expect(r.kind).toBe("ayce");
      expect(r.restaurant.distanceMi).toBeLessThanOrEqual(20);
      if (r.kind === "ayce") expect(r.tier.price).toBeLessThanOrEqual(70);
      expect(r.cut.species).toBe("Bluefin tuna");
      expect(r.title).toMatch(/AYCE$/);
    }
  });

  it("applies the piece cap to single pieces and leaves AYCE alone", () => {
    const { results } = run("bluefin", { maxPiecePrice: 6 });
    const pieces = results.filter((r) => r.kind === "piece");
    expect(pieces.every((r) => r.kind === "piece" && r.perPiece <= 6)).toBe(true);
    expect(results.some((r) => r.kind === "ayce")).toBe(true);
  });

  it("lists a package once, with its unlimited cuts first", () => {
    const { results } = run("bluefin ayce");
    expect(new Set(results.map((r) => r.id)).size).toBe(results.length);
    const reserve = results.find((r) => r.id === "h-reserve");
    expect(reserve?.kind === "ayce" && reserve.inclusions).toEqual([
      { cut: "akami" },
      { cut: "otoro", limit: 2 },
      { cut: "chutoro", limit: 4 },
    ]);
  });

  it("names packages that leave the craving out", () => {
    const { exclusions } = run("otoro ayce");
    expect(exclusions.map((e) => e.tier.id)).toContain("c-premium");
    expect(exclusions.map((e) => e.tier.id)).not.toContain("h-reserve");
  });

  it("ranks direct matches above close cousins", () => {
    const { results } = run("fatty tuna");
    const firstRelated = results.findIndex((r) => r.match === "related");
    expect(firstRelated).toBeGreaterThan(0);
    expect(results.slice(firstRelated).every((r) => r.match === "related")).toBe(true);
  });

  it("returns nothing for a craving it does not know", () => {
    expect(run("pepperoni pizza").results).toEqual([]);
  });

  it("never lists a cut that was ruled out", () => {
    const { results } = run("no shellfish");
    expect(results.length).toBeGreaterThan(40);
    expect(results.some((r) => r.kind === "piece" && r.cut.family === "shellfish")).toBe(false);
  });

  it("offers only close cousins for a name no menu lists", () => {
    const { results } = run("philadelphia roll");
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.match === "related")).toBe(true);
  });

  it("lists everything when there is no craving", () => {
    expect(run("").results.length).toBeGreaterThan(80);
  });

  it("keeps close cousins below the cut that was asked for in every order", () => {
    for (const sort of ["match", "price", "distance", "verified"] as const) {
      const { results } = run("otoro", { sort });
      const kinds = results.map((r) => r.match === "related");
      expect(kinds[0], sort).toBe(false);
      expect(kinds, sort).toEqual([...kinds].sort((a, b) => Number(a) - Number(b)));
    }
  });

  it("lists packages for an AYCE sentence with words it does not know", () => {
    const { results } = run("ayce with no time limit");
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.kind === "ayce")).toBe(true);
  });

  it("does not answer with everything when a known name is on no menu", () => {
    expect(run("omakase").results).toEqual([]);
  });

  it("sorts by price with packages after pieces", () => {
    const results = run("bluefin", { sort: "price" }).results.filter((r) => r.match !== "related");
    const firstAyce = results.findIndex((r) => r.kind === "ayce");
    expect(results.slice(firstAyce).every((r) => r.kind === "ayce")).toBe(true);
    const prices = results.slice(0, firstAyce).map((r) => (r.kind === "piece" ? r.perPiece : 0));
    expect(prices).toEqual([...prices].sort((x, y) => x - y));
    expect(lowestPiecePrice(results)).toBe(prices[0]);
  });
});

describe("search params", () => {
  const read = (query: string) => readSearchState(new URLSearchParams(query));

  it("keeps only what differs from the sentence", () => {
    const state = read("q=otoro+under+%2410");
    expect(writeSearchParams(state.query, state.filters)).toBe("q=otoro+under+%2410");
    expect(writeSearchParams(state.query, { ...state.filters, maxPiecePrice: null })).toBe(
      "q=otoro+under+%2410&pc=any",
    );
  });

  it("round-trips every filter", () => {
    const filters: Filters = {
      maxDistance: 15, maxPiecePrice: 10, maxAycePrice: 70, mode: "any", style: "nigiri", sort: "distance",
    };
    expect(read(writeSearchParams("fatty tuna", filters)).filters).toEqual(filters);
  });

  it("ignores values that make no sense", () => {
    expect(read("q=uni&mi=-4&pc=abc&mode=x&style=y&sort=z").filters).toEqual(DEFAULT_FILTERS);
  });
});

it("keeps only proven answers under every sort", () => {
  for (const sort of ["match", "price", "distance"] as const) {
    for (const word of ["UNLIMITED", "Bottomless", "endless"]) {
      const { results } = run(`${word}, bluefin!`, { sort });
      expect(results.filter(r => r.id === "h-reserve")).toMatchObject([
        { inclusions: [{ cut: "akami" }] },
      ]);
      expect(run(`${word} otoro`).results.some(r => r.id === "h-reserve")).toBe(false);
    }
  }
  expect(run("bluefin AYCE").results.some(r => r.id === "e-all")).toBe(true);
  expect(run("unlimited bluefin", { mode: "alacarte" }).results).toEqual([]);
});

it("distinguishes time from fish quantity and honors exclusions", () => {
  expect(parseQuery("ENDLESS! bluefin").unlimited).toBe(true);
  expect(parseQuery("unlimited time AYCE bluefin").unlimited).toBe(false);
  expect(run("unlimited bluefin under $1").results).toEqual([]);
  expect(run("unlimited bluefin without akami").results.map(r => r.id)).not.toContain("h-reserve");
});
