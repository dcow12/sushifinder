import { describe, expect, it } from "vitest";
import { daysBetween, formatAgo, formatDate, formatMonths, formatPriceShort, isStale, midSentence } from "./format";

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
  it("rounds half a cent up, whatever the binary fraction", () => {
    expect([6.95, 8.95, 6.45, 9.95].map((price) => formatPriceShort(price / 2))).toEqual(["$3.48", "$4.48", "$3.23", "$4.98"]);
  });
  it("wraps seasons around the new year", () => {
    expect(formatMonths([12, 1, 2])).toBe("Dec to Feb");
    expect(formatMonths([6, 7, 8])).toBe("Jun to Aug");
    expect(formatMonths([])).toBe("All year");
  });
});

describe("formatAgo", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  it.each([
    ["2026-12-20T11:59:40Z", "just now"],
    ["2026-12-20T11:48:00Z", "12 min ago"],
    ["2026-12-20T08:30:00Z", "3 h ago"],
    ["2026-12-18T08:30:00Z", "Dec 18, 2026"],
  ])("%s reads as %s", (iso, text) => expect(formatAgo(iso, now)).toBe(text));
});

describe("midSentence", () => {
  it("lowers a label but keeps proper names", () => {
    expect(midSentence("Sea urchin, Otoro")).toBe("sea urchin, otoro");
    expect(midSentence("Japanese A5 wagyu")).toBe("Japanese A5 wagyu");
    expect(midSentence("Hokkaido uni and Spanish mackerel")).toBe("Hokkaido uni and Spanish mackerel");
  });
});
