import { describe, expect, it } from "vitest";
import type { Formats } from "./ordering";
import { confirmedAyce, pricedAyce, realAyce, realPriced } from "./real-ayce";

const place = (id: string, state: string, status: "open" | "closed" = "open") => ({ id, name: id, city: null, countyName: "Test", state, status });
const formats = (id: string, state?: "yes" | "suspended"): Formats => ({
  place: id,
  checked: "2026-12-21",
  ...(state && { ayce: { state, quote: "AYCE", url: "https://example.com/", source: "own-site", checked: "2026-12-21" } }),
});

describe("real restaurants with all you can eat", () => {
  it("lists only what is confirmed, open and running", () => {
    const places = [place("b", "VA"), place("a", "VA"), place("c", "DC"), place("shut", "VA", "closed"), place("paused", "VA"), place("named", "VA")];
    const found = [formats("b", "yes"), formats("a", "yes"), formats("c", "yes"), formats("shut", "yes"), formats("paused", "suspended"), formats("named"), formats("lost", "yes")];
    expect(confirmedAyce(places, found).map((f) => f.place.id)).toEqual(["c", "a", "b"]);
  });

  it("offers the calculator only places whose set price was read", () => {
    const found = confirmedAyce([place("a", "VA"), place("b", "VA"), place("c", "VA")], ["a", "b", "c"].map((id) => formats(id, "yes")));
    const line = { style: "nigiri", price: 5, pieces: 2 };
    const menus = [
      { place: "a", packages: [{ price: 20 }], lines: [{ ...line, cut: "salmon" }, { ...line, cut: "salmon", style: "sashimi" }, { ...line, cut: "uni", pieces: null }, { ...line, cut: "ebi", style: "roll" }] },
      { place: "b", packages: [], lines: [{ ...line, cut: "salmon" }] },
      { place: "c", packages: [{ price: 20 }] },
    ] as unknown as Parameters<typeof pricedAyce>[1];
    expect(pricedAyce(found, menus).map((p) => [p.id, p.pieces])).toEqual([["a", 1], ["c", 0]]);
  });

  it("has places to compare in the committed files", () => {
    const confirmed = new Set(realAyce().map((f) => f.place.id));
    const priced = realPriced();
    expect(priced.length).toBeGreaterThan(0);
    // Which places these are changes with every import, so none is named here.
    expect(priced.every((p) => confirmed.has(p.id))).toBe(true);
  });

  it("reads the committed files", () => {
    const names = realAyce().map((f) => f.place.id);
    expect(names).toContain("sushi-masa-henrico");
    expect(names).not.toContain("ocean-samurai-blacksburg");
  });
});
