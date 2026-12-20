import { describe, expect, it } from "vitest";
import { daysBetween, formatDate, formatMonths, formatPriceShort, isStale } from "./format";

describe("format", () => {
  it("formats dates without a timezone shift", () => expect(formatDate("2026-12-01")).toBe("Dec 1, 2026"));
  it("counts days across a month", () => expect(daysBetween("2026-11-28", "2026-12-02")).toBe(4));
  it("flags old checks", () => {
    expect(isStale("2026-10-21", "2026-12-18")).toBe(true);
    expect(isStale("2026-12-01", "2026-12-18")).toBe(false);
  });
  it("keeps round prices short", () => {
    expect(formatPriceShort(65)).toBe("$65");
    expect(formatPriceShort(65.5)).toBe("$65.50");
  });
  it("wraps seasons around the new year", () => {
    expect(formatMonths([12, 1, 2])).toBe("Dec to Feb");
    expect(formatMonths([6, 7, 8])).toBe("Jun to Aug");
    expect(formatMonths([])).toBe("All year");
  });
});
