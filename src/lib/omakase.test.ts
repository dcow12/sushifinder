import { describe, expect, it } from "vitest";
import { addPiece, ayceGroups, aycePath, billFor, drawn, findCuts, gapNote, lowestOffer, namePicks, offerCatch, pickGroups, piecesOn, platePath, readPlate, setPieces, type AycePlace } from "./omakase";
import { MOST_CUTS, MOST_PIECES, type OrderItem, type Quote } from "./order";
import { cuts } from "./catalog";

describe("searching for a fish", () => {
  const first = (typed: string) => findCuts(typed).cuts[0];

  it("knows every name of a cut, and puts the plain one first", () => {
    expect(findCuts("fatty tuna").cuts.slice(0, 3)).toEqual(["toro-any", "otoro", "chutoro"]);
    expect(first("tuna")).toBe("maguro");
    expect(first("sea urchin")).toBe("uni");
    expect(first("いくら")).toBe("ikura");
    expect(first("medium fatty tuna")).toBe("chutoro");
  });

  it("answers while a name is still being typed, and through a slip", () => {
    expect(first("sal")).toBe("salmon");
    expect(findCuts("fatty t").cuts).toContain("toro-any");
    expect(findCuts("yelowtail")).toMatchObject({ cuts: expect.arrayContaining(["hamachi"]), note: "Showing yellowtail" });
  });

  it("offers everything before a word is typed", () => {
    expect(findCuts("  ").cuts).toHaveLength(cuts.length);
    expect(new Set(findCuts("").cuts).size).toBe(cuts.length);
  });

  it("says so when there is no such fish, or when it is no single piece", () => {
    expect(findCuts("zzz")).toEqual({ cuts: [], note: expect.stringContaining("“zzz”") });
    expect(findCuts("california roll").note).toContain("not a piece of fish");
    expect(findCuts("salmon roll")).toMatchObject({ cuts: expect.arrayContaining(["salmon"]), note: expect.stringContaining("not the roll") });
  });
});

describe("the plate", () => {
  it("adds, takes off, and leaves the old plate alone for undo", () => {
    const one = addPiece({}, "salmon").order;
    const two = addPiece(one, "salmon").order;
    expect([one, two]).toEqual([{ salmon: 1 }, { salmon: 2 }]);
    expect(setPieces(two, "salmon", 0)).toEqual({ order: {}, problem: null });
    expect(piecesOn({ salmon: 2, uni: 1 })).toBe(3);
  });

  it("stops at the limits of an order and says why", () => {
    const full = Object.fromEntries(cuts.slice(0, MOST_CUTS).map((cut) => [cut.id, 1]));
    const extra = addPiece(full, cuts[MOST_CUTS].id);
    expect(extra.order).toBe(full);
    expect(extra.problem).toContain(String(MOST_CUTS));
    expect(addPiece(full, cuts[0].id)).toMatchObject({ order: { [cuts[0].id]: 2 }, problem: null });
    expect(addPiece({ uni: MOST_PIECES }, "uni")).toMatchObject({ order: { uni: MOST_PIECES }, problem: expect.stringContaining(String(MOST_PIECES)) });
  });

  it("keeps the plate in the address, whichever way it is paid for", () => {
    const plate = readPlate(new URLSearchParams("want=salmon:2,uni:1&way=ayce&near=Reston&at=aki"));
    expect(plate).toEqual({ order: { salmon: 2, uni: 1 }, way: "ayce", near: "Reston", at: "aki" });
    expect(readPlate(new URLSearchParams(platePath(plate).split("?")[1]))).toEqual(plate);
    expect(platePath({ ...plate, way: "piece", at: null, near: null })).toBe("/omakase?want=salmon%3A2%2Cuni%3A1");
    expect(platePath(readPlate(new URLSearchParams("way=free")))).toBe("/omakase");
  });

  it("draws some of every kind when there is no room for all", () => {
    expect(drawn({ salmon: 40, uni: 1, tako: 3 }, 6)).toEqual(["salmon", "salmon", "salmon", "uni", "tako", "tako"]);
    expect(drawn({ salmon: 2 }, 6)).toEqual(["salmon", "salmon"]);
  });
});

const item = (cut: string, state: OrderItem["state"], cost: number | null = null, line: object | null = null) => ({ cut, pieces: 2, state, cost, line }) as OrderItem;
const quote = (id: string, total: number | null, ...items: OrderItem[]) =>
  ({ place: { id, name: id }, total, complete: items.every((i) => i.state === "priced"), items }) as Quote;

describe("the total by the piece", () => {
  const dear = quote("dear", 20, item("salmon", "priced", 12), item("uni", "priced", 8));
  const cheap = quote("cheap", 15, item("salmon", "priced", 9), item("uni", "priced", 6));
  const partial = quote("partial", 4, item("salmon", "priced", 4), item("uni", "no-count", null, { price: 10 }));

  it("takes the cheapest menu that prices everything, not a lower total with a hole in it", () => {
    expect(billFor({ quotes: [partial, dear, cheap] }, null)).toMatchObject({ quote: cheap, total: 15, complete: true, gaps: [], lost: false });
  });

  it("uses the restaurant the visitor picked, and says when it is gone", () => {
    expect(billFor({ quotes: [cheap, dear] }, "dear")).toMatchObject({ quote: dear, total: 20, lost: false });
    expect(billFor({ quotes: [cheap, dear] }, "closed")).toMatchObject({ quote: cheap, lost: true });
  });

  it("shows part of a total with what is missing, and never adds a price without a count", () => {
    const bill = billFor({ quotes: [partial] }, null)!;
    expect(bill).toMatchObject({ total: 4, complete: false });
    expect(bill.gaps.map(gapNote)).toEqual(["$10.00 an order, but the menu does not say how many pieces"]);
    expect(billFor({ quotes: [quote("none", null, item("uni", "no-price", null, {}))] }, null)).toMatchObject({ total: null, complete: false });
    expect(billFor({ quotes: [] }, "dear")).toBeNull();
  });

  it("names the fish in a sentence", () => {
    expect(namePicks([{ cut: "salmon", pieces: 2 }, { cut: "uni", pieces: 1 }, { cut: "tako" }])).toBe("2 salmon, 1 sea urchin and octopus");
  });
});

describe("all you can eat", () => {
  it("asks about the kinds of fish, not how many pieces", () => {
    expect(aycePath({ salmon: 4, uni: 2 }, "Reston", null)).toBe("/places/ayce?want=salmon%3A1%2Cuni%3A1&near=Reston");
    expect(aycePath({ salmon: 9, uni: 2 }, "Reston", null)).toBe(aycePath({ salmon: 4, uni: 2 }, "Reston", null));
    expect(aycePath({}, "Reston", null)).toBeNull();
  });

  const place = (id: string, answer: AycePlace["answer"], ...prices: number[]) =>
    ({ place: { id }, answer, picks: [], packages: prices.map((price) => ({ price, name: "AYCE" })) }) as unknown as AycePlace;

  it("puts menus that name the fish first and keeps the order of the service", () => {
    const groups = ayceGroups([place("b", "named"), place("a", "named"), place("c", "roll"), place("e", "unknown"), place("d", "unknown")]);
    expect(groups.map((group) => [group.answer, group.places.map((p) => p.place.id)])).toEqual([
      ["named", ["b", "a"]],
      ["roll", ["c"]],
      ["unknown", ["e", "d"]],
    ]);
    expect(groups[0].note).toContain("does not mean the set price covers it");
    expect(ayceGroups([])).toEqual([]);
  });

  it("gathers the picks by how far they are known", () => {
    const picks = [["salmon", "unlisted"], ["uni", "listed"], ["tako", "included"], ["ebi", "listed"]].map(([cut, state]) => ({ cut, state })) as AycePlace["picks"];
    expect(pickGroups(picks)).toEqual([
      { state: "included", cuts: ["tako"] },
      { state: "listed", cuts: ["uni", "ebi"] },
      { state: "unlisted", cuts: ["salmon"] },
    ]);
  });

  it("finds the lowest set price, and none where none was read", () => {
    expect(lowestOffer([place("a", "named"), place("b", "roll", 30, 16), place("c", "unknown", 20)])).toMatchObject({ place: { id: "b" }, offer: { price: 16 } });
    expect(lowestOffer([place("a", "named")])).toBeNull();
  });

  it("does not offer a set price that leaves out a fish from the plate", () => {
    const without = place("b", "named", 12);
    without.picks = [{ cut: "uni", state: "excluded", line: null }];
    without.packages[0].excludes = ["uni"];
    expect(lowestOffer([without, place("a", "named", 20)])).toMatchObject({ place: { id: "a" } });
    expect(lowestOffer([without])).toBeNull();
  });

  it("says how much of the plate the place with that price is known to have", () => {
    const say = (...states: AycePlace["picks"][number]["state"][]) => offerCatch(states.map((state) => ({ cut: "salmon", state, line: null })));
    expect(say("listed", "included")).toBe("Its menu names all 2 fish");
    expect(say("listed", "roll", "unlisted")).toBe("Its menu names 1 of 3 fish");
    expect(say("roll", "roll", "roll", "unlisted", "unlisted")).toBe("3 of 5 fish, only in rolls");
    expect(say("unread", "unread")).toBe("Not known if it has your fish");
    expect(say("unlisted")).toBe("Your fish is not in what we read");
  });
});
