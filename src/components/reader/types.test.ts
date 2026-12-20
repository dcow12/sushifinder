import { describe, expect, it } from "vitest";
import { countOf, missingInPackage, toPackagePayload, toPackageRow, type DraftTier } from "./types";

const draft: DraftTier = {
  id: "p0",
  source: "PREMIUM AYCE 58 pp. Salmon and otoro (4 pc). No uni.",
  box: null,
  drop: 0,
  name: "Premium AYCE",
  price: 58,
  minutes: null,
  includes: [{ cut: "salmon", limit: null }, { cut: "otoro", limit: 4 }],
  excludes: ["uni"],
  also: [],
  styles: ["nigiri"],
  rules: {},
  issues: [],
  keep: true,
};

describe("packages under review", () => {
  it("sends back what was read when nothing is changed", () => {
    const { draftId, ...rest } = toPackagePayload(toPackageRow(draft));
    expect(draftId).toBe("p0");
    expect(rest).toEqual({
      name: draft.name,
      price: draft.price,
      minutes: null,
      includes: draft.includes,
      excludes: draft.excludes,
    });
  });

  it("moves a cut between unlimited, capped and left out", () => {
    const row = toPackageRow(draft);
    row.cuts = [{ cut: "salmon", allowance: "out" }, { cut: "otoro", allowance: "" }, { cut: "uni", allowance: "2" }];
    const { includes, excludes } = toPackagePayload(row);
    expect(includes).toEqual([{ cut: "otoro", limit: null }, { cut: "uni", limit: 2 }]);
    expect(excludes).toEqual(["salmon"]);
  });

  it("says what is missing before it can be saved", () => {
    const row = toPackageRow({ ...draft, price: null });
    expect(missingInPackage(row)).toEqual(["a price"]);
    expect(missingInPackage({ ...row, price: "58", minutes: "soon" })).toEqual(["a time limit in minutes, or none"]);
    expect(missingInPackage({ ...row, price: "58", cuts: [{ cut: "uni", allowance: "out" }] })).toEqual(["at least one cut"]);
  });

  it("counts lines and packages in one phrase", () => {
    expect([countOf(1, 0), countOf(0, 2), countOf(9, 1), countOf(0, 0)]).toEqual([
      "1 line",
      "2 packages",
      "9 lines and 1 package",
      "0 lines",
    ]);
  });
});
