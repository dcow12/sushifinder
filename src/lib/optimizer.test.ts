import { describe, expect, it } from "vitest";
import { ayceTiers, items, restaurants } from "./catalog";
import { bestPlate, comparePlaces, optimize, type Appetite } from "./optimizer";
import type { AyceTier, MenuItem } from "./types";

const catalog = { restaurants, items, ayceTiers };
const tier = (id: string) => ayceTiers.find((t) => t.id === id)!;
const menu = (id: string) => items.filter((i) => i.restaurantId === id);
const HUNGRY: Appetite = {
  pieces: 18,
  maxPerCut: 6,
  day: "weekend",
  maxDistance: null,
  budget: null,
  mustHave: null,
  leaveOut: [],
};

describe("bestPlate", () => {
  it("takes the priciest pieces first and stops at the package limits", () => {
    const plate = bestPlate(tier("h-reserve"), menu("h"), HUNGRY);
    const counts = Object.fromEntries(plate.map((g) => [g.cut, g.pieces]));
    expect(counts).toMatchObject({ otoro: 2, chutoro: 4, uni: 2 });
    expect(plate.reduce((n, g) => n + g.pieces, 0)).toBe(18);
    const prices = plate.map((g) => g.perPiece);
    expect(prices).toEqual([...prices].sort((a, b) => b - a));
  });

  it("is never beaten by another plate that keeps to the limits", () => {
    // Every possible plate of a small package, against the greedy one.
    const line = (cut: string, price: number): MenuItem => ({ ...items[0], id: cut, cut, price, pieces: 1, style: "nigiri" });
    const small = [line("otoro", 9), line("uni", 8), line("salmon", 3), line("tamago", 2)];
    const limits: Record<string, number | undefined> = { otoro: 1, uni: 2 };
    const pack: AyceTier = {
      ...tier("c-classic"),
      includes: small.map((i) => ({ cut: i.cut, limit: limits[i.cut] })),
    };
    for (const pieces of [1, 3, 5, 7]) {
      let best = 0;
      for (let o = 0; o <= 1; o++)
        for (let u = 0; u <= 2; u++)
          for (let s = 0; s <= 3; s++)
            for (let t = 0; t <= 3; t++) if (o + u + s + t <= pieces) best = Math.max(best, 9 * o + 8 * u + 3 * s + 2 * t);
      const plate = bestPlate(pack, small, { pieces, maxPerCut: 3, mustHave: null, leaveOut: [] });
      expect(plate.reduce((sum, g) => sum + g.pieces * g.perPiece, 0)).toBe(best);
    }
  });

  it("sets two pieces aside for a must-have and drops what is left out", () => {
    const plate = bestPlate(tier("c-premium"), menu("c"), { ...HUNGRY, pieces: 6, mustHave: "tamago", leaveOut: ["uni"] });
    expect(plate.find((g) => g.cut === "tamago")?.pieces).toBe(2);
    expect(plate.some((g) => g.cut === "uni")).toBe(false);
  });
});

describe("optimize", () => {
  it("ranks by value beyond the price", () => {
    const { plans } = optimize(catalog, HUNGRY);
    expect(plans).toHaveLength(6);
    const gains = plans.map((p) => p.gain);
    expect(gains).toEqual([...gains].sort((a, b) => b - a));
    for (const p of plans) expect(p.gain).toBeCloseTo(p.value - p.tier.price, 2);
  });

  it("finds the piece that pays off the package", () => {
    for (const p of optimize(catalog, HUNGRY).plans) {
      if (p.breakEvenAt === null || p.breakEvenAt > p.running.length) {
        expect(p.gain).toBeLessThan(0);
        continue;
      }
      expect(p.running[p.breakEvenAt - 1]).toBeGreaterThanOrEqual(p.tier.price);
      expect(p.running[p.breakEvenAt - 2] ?? 0).toBeLessThan(p.tier.price);
    }
  });

  it("says why a package is out", () => {
    const { plans, ruledOut } = optimize(catalog, {
      ...HUNGRY,
      day: "weekday",
      maxDistance: 10,
      budget: 60,
      mustHave: "hotate",
    });
    const reason = (id: string) => ruledOut.find((r) => r.tier.id === id)?.reason;
    expect(reason("k-weekend")).toBe("Saturdays and Sundays only");
    expect(reason("c-premium")).toBe("$65 per person");
    expect(reason("c-classic")).toBe("Leaves out scallop");
    expect(plans.length + ruledOut.length).toBe(6);
  });

  it("does not put a worth on a package without prices by the piece", () => {
    const only = { restaurants, items: items.filter((i) => i.restaurantId !== "h"), ayceTiers: [tier("h-reserve")] };
    const { plans, ruledOut } = optimize(only, HUNGRY);
    expect(plans).toEqual([]);
    expect(ruledOut[0].reason).toBe("No prices by the piece to weigh it against");
  });

  it("gives no pace when the menu gives no time limit", () => {
    const open = { ...catalog, ayceTiers: [{ ...tier("h-reserve"), timeLimitMinutes: null }] };
    expect(optimize(open, HUNGRY).plans[0].minutesPerPiece).toBeNull();
  });

  it("counts a small appetite as a loss", () => {
    expect(optimize(catalog, { ...HUNGRY, pieces: 6 }).plans.every((p) => p.gain < 0)).toBe(true);
  });
});

describe("comparePlaces", () => {
  it("puts complete orders first, then the cheapest", () => {
    const places = comparePlaces(catalog, { akami: 6, salmon: 6, unagi: 2 });
    const complete = places.filter((p) => p.missing.length === 0);
    expect(places.slice(0, complete.length)).toEqual(complete);
    const totals = complete.map((p) => p.total);
    expect(totals).toEqual([...totals].sort((a, b) => a - b));
    expect(comparePlaces(catalog, {})).toEqual([]);
  });

  it("prices an order at restaurants without a package", () => {
    const places = comparePlaces(catalog, { hamachi: 4 });
    expect(places.some((p) => p.comparisons.length === 0)).toBe(true);
    for (const p of places) expect(p.total).toBeGreaterThan(0);
  });
});
