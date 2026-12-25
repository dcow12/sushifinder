import { describe, expect, it } from "vitest";
import type { Order, Quote } from "./order";
import { answerFor, FIRST_ORDER, gapNote, gapTo, orderFrom, worthPath, yardstick, yardstickNote } from "./worth";

const ORDER = { salmon: 4, unagi: 2 } as Order;
const quote = (id: string, total: number | null, complete = true, channel: string | null = null) =>
  ({
    place: { id, name: id, distanceMi: 3.1, formats: channel ? { byPiece: { state: "yes", channel } } : null },
    items: [
      { cut: "salmon", pieces: 4, state: total === null ? "no-count" : "priced" },
      { cut: "unagi", pieces: 2, state: complete ? "priced" : "no-count" },
    ],
    total,
    complete,
  }) as unknown as Quote;
const at = (price: number, excludes: string[] = []) => ({ price, excludes }) as Parameters<typeof gapTo>[0];

describe("what a set price is held against", () => {
  it("prefers its own menu when that prices everything", () => {
    expect(yardstick({ own: quote("here", 30), elsewhere: [quote("near", 20)] })).toMatchObject({ total: 30, own: true });
  });

  it("goes to the nearest full price before half of its own", () => {
    expect(yardstick({ own: quote("here", 10, false), elsewhere: [quote("near", 20)] })).toMatchObject({ total: 20, own: false });
    expect(yardstick({ own: quote("here", 10, false), elsewhere: [] })).toMatchObject({ total: 10, complete: false });
  });

  it("has nothing without a single price", () => {
    expect(yardstick({ own: quote("here", null, false), elsewhere: [] })).toBeNull();
    expect(answerFor([at(20)], null)).toBe("open");
  });

  it("names whose prices they are", () => {
    const own = yardstick({ own: quote("here", 30, true, "takeout"), elsewhere: [] })!;
    expect(yardstickNote(own, ORDER)).toBe("6 pieces cost $30.00 by the piece on its own take-out menu.");
    const other = yardstick({ own: null, elsewhere: [quote("Near", 20)] })!;
    expect(yardstickNote(other, ORDER)).toContain("on the menu of Near, 3.1 mi away");
  });
});

describe("the answer", () => {
  const full = yardstick({ own: quote("here", 20), elsewhere: [] })!;
  const half = yardstick({ own: quote("here", 20, false), elsewhere: [] })!;

  it("can differ between lunch and dinner", () => {
    expect(answerFor([at(15), at(18)], full)).toBe("set");
    expect(answerFor([at(15), at(25)], full)).toBe("split");
    expect(answerFor([at(20), at(25)], full)).toBe("piece");
  });

  it("stays open while a missing price could turn it", () => {
    expect(gapTo(at(25), half)).toBeNull();
    expect(answerFor([at(15), at(25)], half)).toBe("open");
    // The part with a price already costs more.
    expect(gapNote(at(15), half)).toBe("At least $5.00 less than by the piece");
  });

  it("stays open when the price leaves out a fish on the order", () => {
    expect(gapTo(at(15, ["unagi"]), full)).toBeNull();
    expect(gapNote(at(15, ["unagi"]), full)).toMatch(/^Leaves out/);
    expect(gapTo(at(25, ["unagi"]), full)).toBe(-5);
  });
});

describe("the address", () => {
  it("starts with an example and keeps a cleared order empty", () => {
    expect(orderFrom(null)).toBe(FIRST_ORDER);
    expect(orderFrom("")).toEqual({});
    expect(worthPath({}, "here")).toBeNull();
    expect(worthPath(ORDER, "here")).toBe("/places/ayce/worth?want=salmon%3A4%2Cunagi%3A2&at=here");
  });
});
