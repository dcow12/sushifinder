import { describe, expect, it } from "vitest";
import { history, plot, type PricePoint } from "./timeline";

const at = (seenOn: string, price: number, pieces: number | null = 2, line = "a"): PricePoint => ({ line, place: "p", seenOn, price, pieces });

describe("price history", () => {
  it("keeps one dish, in order, with what changed", () => {
    const seen = history([at("2026-12-01", 9), at("2026-11-01", 8), at("2026-11-15", 5, 2, "b")], "a");
    expect(seen.map((s) => [s.on, s.price, s.change, s.gap])).toEqual([
      ["2026-11-01", 8, null, 0],
      ["2026-12-01", 9, 1, 30],
    ]);
  });

  it("does not compare orders of a different size", () => {
    expect(history([at("2026-11-01", 8, 2), at("2026-12-01", 12, 3)], "a")[1].change).toBeNull();
  });

  it("places dots by date, not by turn", () => {
    const dots = plot(history([at("2026-01-01", 10), at("2026-01-11", 20), at("2026-04-11", 15)], "a"));
    expect(dots.map((d) => [Math.round(d.x * 100), d.y])).toEqual([
      [0, 1],
      [10, 0],
      [100, 0.5],
    ]);
  });

  it("centers a single reading", () => {
    expect(plot(history([at("2026-01-01", 10)], "a"))[0]).toMatchObject({ x: 0.5, y: 0.5 });
    expect(plot([])).toEqual([]);
  });
});
