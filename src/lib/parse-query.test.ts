import { describe, expect, it } from "vitest";
import shared from "../../data/query-cases.json";
import { parseQuery } from "./parse-query";

interface Case {
  query: string;
  cuts: string[];
  excluded?: string[];
  related?: string[];
  filters: Record<string, unknown>;
  unknown: string[];
}

describe("parseQuery", () => {
  it.each(shared.cases as Case[])("reads $query", ({ query, cuts, excluded, related, filters, unknown }) => {
    const parsed = parseQuery(query);
    expect([...parsed.cuts].sort()).toEqual(cuts);
    expect([...parsed.excluded].sort()).toEqual(excluded ?? []);
    if (related) expect([...parsed.related].sort()).toEqual(related);
    expect(parsed.filters).toEqual(filters);
    expect(parsed.unknown).toEqual(unknown);
  });

  it("offers close cousins separately from direct matches", () => {
    const parsed = parseQuery("fatty tuna");
    expect(parsed.related).toContain("akami");
    expect(parsed.cuts).not.toContain("akami");
  });

  it("uses the longest name it knows", () => {
    expect(parseQuery("salmon belly").cuts).toEqual(["salmon-belly"]);
    expect(parseQuery("sweet shrimp").cuts).toEqual(["amaebi"]);
  });

  it("reads a dollar cap as the package price only when AYCE is mentioned", () => {
    expect(parseQuery("tuna under $60").filters).toEqual({ maxPiecePrice: 60 });
    expect(parseQuery("ayce tuna under $60").filters).toEqual({ maxAycePrice: 60, mode: "ayce" });
  });

  it("does not mistake a distance for a price", () => {
    expect(parseQuery("otoro under 10 miles").filters).toEqual({ maxDistance: 10 });
  });

  it("knows names that no menu lists", () => {
    expect(parseQuery("california roll").absent).toEqual(["California roll"]);
    expect(parseQuery("omakase or uni").cuts).toEqual(["uni"]);
  });

  it("reports words it does not know next to words it does", () => {
    const parsed = parseQuery("otoro with truffle");
    expect(parsed.cuts).toEqual(["otoro"]);
    expect(parsed.unknown).toEqual(["truffle"]);
  });
});
