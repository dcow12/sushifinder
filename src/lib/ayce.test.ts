import { describe, expect, it } from "vitest";
import { compareTier, comparePlan } from "./ayce";
import { ayceTiers, items } from "./catalog";

const tier = (id: string) => ayceTiers.find((t) => t.id === id)!;
const menu = (restaurantId: string) => items.filter((i) => i.restaurantId === restaurantId);

describe("compareTier", () => {
  it("charges excluded cuts on top and keeps them out of break-even", () => {
    // Restaurant C: otoro 9.50, bluefin 4.75 a piece. Premium is 65 without otoro.
    const result = compareTier(tier("c-premium"), menu("c"), { otoro: 4, akami: 4 });
    expect(result.alaCarteTotal).toBe(57);
    expect(result.coveredValue).toBe(19);
    expect(result.extrasTotal).toBe(38);
    expect(result.ayceTotal).toBe(103);
    expect(result.savings).toBe(-46);
    expect(result.lines.find((l) => l.cut.id === "otoro")).toMatchObject({ covered: 0, extra: 4, reason: "excluded" });
    // (65 - 19) / 4.75 = 9.68, so ten more pieces of bluefin.
    expect(result.piecesToBreakEven).toBe(10);
  });

  it("charges pieces above a per-person limit", () => {
    const result = compareTier(tier("c-premium"), menu("c"), { uni: 5 });
    expect(result.lines[0]).toMatchObject({ covered: 2, extra: 3, reason: "limit" });
    expect(result.extrasTotal).toBe(24);
  });

  it("has no break-even when only capped or excluded cuts are planned", () => {
    expect(compareTier(tier("c-premium"), menu("c"), { uni: 2, otoro: 2 }).piecesToBreakEven).toBeNull();
    expect(compareTier(tier("c-premium"), menu("c"), {}).piecesToBreakEven).toBeNull();
  });

  it("reports 0 once the package has paid for itself", () => {
    const result = compareTier(tier("c-classic"), menu("c"), { salmon: 8, hamachi: 6 });
    expect(result.coveredValue).toBe(47);
    expect(result.piecesToBreakEven).toBe(0);
    expect(result.savings).toBe(9);
  });
});

describe("comparePlan", () => {
  const tiers = (id: string) => ayceTiers.filter((t) => t.restaurantId === id);

  it("recommends à la carte for a small plan", () => {
    const result = comparePlan(tiers("c"), menu("c"), { salmon: 4 });
    expect(result.best).toBeNull();
    expect(result.alaCarteTotal).toBe(13);
  });

  it("picks the cheaper of two tiers", () => {
    const result = comparePlan(tiers("c"), menu("c"), { salmon: 10, hamachi: 8 });
    expect(result.best?.tier.id).toBe("c-classic");
  });

  it("picks the premium tier when the plan leans on premium cuts", () => {
    const result = comparePlan(tiers("c"), menu("c"), { akami: 10, ikura: 4, hotate: 4, uni: 2 });
    expect(result.best?.tier.id).toBe("c-premium");
  });
});
