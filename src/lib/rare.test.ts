import { describe, expect, it } from "vitest";
import { ayceTiers, getCut, items, restaurants } from "./catalog";
import { fromCatalog, inOrder, runs, seasonIn, timeAxis, type Check, blindSpots, compareCheck } from "./rare";

const check = (date: string, onMenu = true): Check => ({ date, onMenu, perPiece: onMenu ? 10 : null });

describe("seasonIn", () => {
  it.each([
    ["kinmedai", 12, true, "In season until Feb"],
    ["kinmedai", 2, true, "In season until the end of Feb"],
    ["kinmedai", 3, false, "Out of season until Dec"],
    ["nodoguro", 12, true, "In season until the end of Dec"],
    ["nodoguro", 1, false, "Out of season until Sep"],
    ["hokkaido-uni", 12, false, "Out of season until Jun"],
    ["a5-wagyu", 12, false, "No season, sold all year"],
  ])("%s in month %i", (cut, month, inSeason, text) => {
    expect(seasonIn(getCut(cut), month)).toEqual({ inSeason, text });
  });
});

describe("fromCatalog", () => {
  const rare = fromCatalog({ restaurants, items, ayceTiers });

  it("says what the service says, see api/tests/test_rare.py", () => {
    expect(rare.map((r) => r.cut).sort()).toEqual(["a5-wagyu", "hokkaido-uni", "kinmedai", "nodoguro"]);
    const { places } = rare.find((r) => r.cut === "nodoguro")!;
    expect(places.map((p) => [p.restaurant.id, p.onMenu, p.lastSeen, p.perPiece])).toEqual([
      ["f", true, "2026-12-16", 14],
      ["l", true, "2026-10-21", 11],
      ["j", false, "2026-11-05", 13],
    ]);
    expect(places[2].checks.map((c) => c.onMenu)).toEqual([true, true, false, false, false]);
    expect(places[2].lastChecked).toBe("2026-12-17");
  });

  it("puts what is in season first", () => {
    expect(inOrder(rare, 12).map((r) => r.cut)).toEqual(["kinmedai", "nodoguro", "hokkaido-uni", "a5-wagyu"]);
    expect(inOrder(rare, 7)[0].cut).toBe("hokkaido-uni");
  });
});

describe("the timeline", () => {
  it("runs from the first check to today and marks each month", () => {
    const place = { ...fromCatalog({ restaurants, items, ayceTiers })[0].places[0] };
    place.checks = [check("2026-11-15"), check("2026-12-20")];
    const axis = timeAxis([{ cut: "nodoguro", places: [place] }], "2027-01-04");
    expect(axis.at("2026-11-15")).toBe(0);
    expect(axis.at("2027-01-04")).toBe(1);
    expect(axis.at("2026-12-10")).toBe(0.5);
    expect(axis.months.map((m) => m.label)).toEqual(["Dec", "Jan"]);
  });

  it("breaks a run where a check came up empty", () => {
    expect(
      runs([check("2026-10-01"), check("2026-10-08"), check("2026-10-15", false), check("2026-10-22")]),
    ).toEqual([
      ["2026-10-01", "2026-10-08"],
      ["2026-10-22", "2026-10-22"],
    ]);
    expect(runs([check("2026-10-01", false)])).toEqual([]);
  });
});

describe("one check at a time", () => {
  const checks = [
    { date: "2026-08-01", onMenu: true, perPiece: 9 },
    { date: "2026-10-20", onMenu: false, perPiece: null },
    { date: "2026-11-01", onMenu: true, perPiece: 11 },
    { date: "2026-11-20", onMenu: true, perPiece: 11 },
    { date: "2026-12-01", onMenu: true, perPiece: 10.5 },
  ];

  it("compares with the last price before it", () => {
    expect(checks.map((_, index) => compareCheck(checks, index))).toEqual([
      "$9.00 a piece, the first one seen",
      "looked for, not on the menu",
      "$11.00 a piece, $2.00 more than on Aug 1, 2026",
      "$11.00 a piece, the same as on Nov 1, 2026",
      "$10.50 a piece, $0.50 less than on Nov 20, 2026",
    ]);
  });

  it("finds the stretches nobody looked at", () => {
    expect(blindSpots(checks)).toEqual([["2026-08-01", "2026-10-20"]]);
  });
});
