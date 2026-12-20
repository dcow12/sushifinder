import { describe, expect, it } from "vitest";
import { AS_OF, ayceTiers, cuts, getCut, getRestaurant, groups, items, restaurants } from "./catalog";
import { pricePerPiece } from "./catalog";

describe("sample catalog", () => {
  it("only references cuts and restaurants that exist", () => {
    for (const item of items) {
      expect(() => getCut(item.cut)).not.toThrow();
      expect(() => getRestaurant(item.restaurantId)).not.toThrow();
    }
    for (const tier of ayceTiers) {
      getRestaurant(tier.restaurantId);
      for (const id of [...tier.includes.map((i) => i.cut), ...tier.excludes]) getCut(id);
      const included = new Set(tier.includes.map((i) => i.cut));
      expect(tier.excludes.filter((id) => included.has(id))).toEqual([]);
    }
    for (const id of [...groups.flatMap((g) => [...g.cuts, ...g.related]), ...cuts.flatMap((c) => c.related)])
      getCut(id);
  });

  it("keeps restaurants generic", () => {
    for (const r of restaurants) expect(r.name).toMatch(/^Sushi Restaurant [A-Z]$/);
  });

  it("never claims a check later than the dataset itself", () => {
    for (const row of [...items, ...ayceTiers]) expect(row.lastVerified <= AS_OF).toBe(true);
  });

  it("derives the distances from the coordinates", () => {
    expect(getRestaurant("a").distanceMi).toBe(2.3);
    expect(getRestaurant("b").distanceMi).toBe(4.1);
    expect(getRestaurant("c").distanceMi).toBe(5.2);
  });

  it("gives every alias a single owner", () => {
    const aliases = [...cuts, ...groups].flatMap((entry) => entry.aliases);
    expect(aliases.length).toBe(new Set(aliases).size);
  });

  it("normalizes an order to the price of one piece", () => {
    expect(pricePerPiece({ price: 17, pieces: 2 })).toBe(8.5);
    expect(pricePerPiece({ price: 6, pieces: 1 })).toBe(6);
  });
});
