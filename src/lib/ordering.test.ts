import { describe, expect, it } from "vitest";
import { ordering, orderingFacts, type FormatClaim, type Formats } from "./ordering";

const claim = (more: Partial<FormatClaim> = {}): FormatClaim => ({
  state: "yes",
  quote: "All you can eat",
  url: "https://example.com/",
  source: "own-site",
  checked: "2026-12-21",
  ...more,
});
const formats = (more: Partial<Formats>): Formats => ({ place: "a", checked: "2026-12-21", ...more });

describe("how a restaurant sells sushi", () => {
  it("names both ways when both are confirmed", () => {
    const line = ordering(formats({ ayce: claim(), byPiece: claim() }));
    expect(line).toMatchObject({ confirmed: "AYCE and by the piece", open: null });
  });

  it("keeps a split between the dining room and takeout", () => {
    const line = ordering(formats({ ayce: claim({ channel: "dine-in" }), byPiece: claim({ channel: "takeout" }) }));
    expect(line.confirmed).toBe("AYCE (dine-in only) and by the piece (takeout only)");
  });

  it("never lets half an answer pass for a whole one", () => {
    expect(ordering(formats({ ayce: claim({ when: "Sunday brunch" }) }))).toMatchObject({
      confirmed: "AYCE (Sunday brunch)",
      open: "By the piece not confirmed",
    });
    expect(ordering(formats({ byPiece: claim() }))).toMatchObject({ confirmed: "By the piece", open: "AYCE not confirmed" });
  });

  it("does not offer all you can eat that has been paused", () => {
    const line = ordering(formats({ ayce: claim({ state: "suspended" }), byPiece: claim({ url: "https://example.com/menu" }) }));
    expect(line).toMatchObject({ confirmed: "By the piece", open: "AYCE is paused for now" });
    expect(line.proof?.url).toBe("https://example.com/menu");
  });

  it("says nothing is confirmed when nothing is", () => {
    for (const found of [null, undefined, formats({ note: "Its name says AYCE." })])
      expect(ordering(found)).toEqual({ confirmed: null, open: "How it sells sushi is not confirmed", proof: null });
  });

  it("lists every way with its answer", () => {
    expect(orderingFacts(null).map((f) => [f.name, f.answer])).toEqual([
      ["All you can eat", "Not confirmed"],
      ["By the piece", "Not confirmed"],
    ]);
    expect(orderingFacts(formats({ ayce: claim({ state: "suspended" }) }))[0].answer).toBe("Paused for now");
    expect(orderingFacts(formats({ byPlate: claim() })).map((f) => f.name)).toEqual(["By the plate"]);
  });
});
