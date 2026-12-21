import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { areas, type Coverage } from "./coverage";

const real = JSON.parse(readFileSync(new URL("../../data/real/coverage.json", import.meta.url), "utf8")) as Coverage;

it("adds up the same way by county and by state", () => {
  for (const state of real.states) {
    const counties = areas(real, "counties", state.state, "");
    expect(counties.reduce((sum, c) => sum + c.sushi, 0)).toBe(state.sushi);
    expect(counties.filter((c) => c.sushi === 0)).toHaveLength(state.countiesWithNone);
  }
});

it("filters by state and name, the largest first", () => {
  const found = areas(real, "counties", "VA", "fair");
  expect(found[0].name).toBe("Fairfax County");
  expect(found.every((a) => a.state === "VA" && /fair/i.test(a.name))).toBe(true);
  expect(areas(real, "cities", "DC", "")[0].name).toBe("Washington");
});
