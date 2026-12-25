import { describe, expect, it } from "vitest";
import { FIRST_FISH, hungerPath, hungerRequest, payoffNote, payoffs, piecesToReach, readHunger, spread, type Hunger } from "./payoff";
import type { PlacePackage } from "./places";
import type { CutId } from "./types";
import type { AyceWorth } from "./worth";

const FISH = ["salmon", "maguro"] as CutId[];
const HUNGER: Hunger = { fish: FISH, pieces: 10, day: "weekday", meal: null, miles: null, budget: null, near: null };
const note = { text: "Mon–Fri", url: "https://a.example" };
const offer = (id: string, price: number, more: Partial<PlacePackage> = {}) => ({ id, name: id, price, excludes: [], menuText: id, ...more }) as PlacePackage;
const quote = (salmon: number, maguro: number | null) => ({
  place: { id: "near", name: "Near", distanceMi: 2 },
  items: [salmon, maguro].map((price, i) => ({ cut: FISH[i], pieces: 5, state: price ? "priced" : "no-count", line: { price, pieces: price ? 2 : null } })),
  total: 30,
  complete: maguro !== null,
});
const place = (packages: PlacePackage[], elsewhere: unknown[] = [quote(6, 4)], own: unknown = null, distanceMi: number | null = null) =>
  ({ place: { id: "here", distanceMi }, packages, picks: [], own, elsewhere }) as unknown as AyceWorth;

describe("pieces to pay off a set price", () => {
  it("takes the fish in turn", () => {
    // Three dollars, two, three, two: ten after four.
    expect(piecesToReach(10, [3, 2])).toBe(4);
    expect(piecesToReach(10.01, [3, 2])).toBe(5);
    expect(piecesToReach(0.3, [0.1])).toBe(3);
  });

  it("gives up instead of naming a silly number", () => {
    expect(piecesToReach(500, [2])).toBeNull();
    expect(piecesToReach(20, [])).toBeNull();
  });

  it("spreads an appetite evenly, with some of every fish", () => {
    expect(spread(FISH, 5)).toEqual({ salmon: 3, maguro: 2 });
    expect(Object.values(spread(FIRST_FISH, 2))).toEqual([1, 1, 1, 1]);
  });
});

describe("which set prices fit", () => {
  const one = (packages: PlacePackage[], patch: Partial<Hunger> = {}, distanceMi: number | null = null) => payoffs([place(packages, undefined, null, distanceMi)], { ...HUNGER, ...patch });

  it("puts the one paid off soonest first", () => {
    const { fits } = one([offer("dinner", 25), offer("lunch", 15)]);
    expect(fits.map((fit) => [fit.offer.id, fit.after, fit.worth])).toEqual([["lunch", 6, 25], ["dinner", 10, 25]]);
  });

  it("says why the others do not", () => {
    const lunch = offer("lunch", 15, { meal: "lunch", weekdaysOnly: note });
    expect(one([lunch], { day: "weekend" }).passed[0].reason).toBe("Weekdays only");
    expect(one([lunch], { meal: "dinner" }).passed[0].reason).toBe("Lunch price");
    expect(one([offer("dear", 40)], { budget: 30 }).passed[0].reason).toBe("Costs more than $30");
    expect(one([offer("far", 20)], { miles: 10 }, 31).passed[0].reason).toBe("31 mi away");
    expect(one([offer("less", 20, { excludes: ["maguro"] })]).passed[0].reason).toMatch(/^Leaves out/);
  });

  it("leaves a Sunday brunch out on weekdays and asks when no day is named", () => {
    const brunch = (menuText: string) => offer("brunch", 85, { meal: "brunch", menuText });
    expect(one([brunch("ALL YOU CAN EAT BRUNCH AVAILABLE EVERY SUNDAY")]).passed[0].reason).toBe("Sundays only");
    expect(one([brunch("Bottomless brunch, weekends only")]).passed[0].reason).toBe("Weekends only");
    expect(one([brunch("Every Sunday")], { day: "weekend" }).fits).toHaveLength(1);
    expect(one([brunch("Brunch $85")]).fits[0].ask).toContain("which days");
    // Being closed on Sundays, or a Sunday price next to it, says nothing about this one.
    expect(one([brunch("Closed Sunday. Lunch $15")]).fits).toHaveLength(1);
  });

  it("asks where the menu is silent about the day", () => {
    const lunch = offer("lunch", 15, { meal: "lunch" });
    expect(one([lunch], { day: "weekend" }).fits[0].ask).toContain("does not say");
    expect(one([lunch]).fits[0].ask).toBeNull();
    // A price without a meal is offered at any of them.
    expect(one([offer("any", 20)], { meal: "dinner", day: "weekend" }).fits).toHaveLength(1);
  });

  it("gives no count when no menu prices all of the fish", () => {
    const { fits } = payoffs([place([offer("a", 20)], [], quote(6, null)), place([offer("b", 30)])], HUNGER);
    expect(fits.map((fit) => [fit.offer.id, fit.after])).toEqual([["b", 12], ["a", null]]);
    expect(payoffNote(fits[1], 10)).toContain("No menu within 40 miles");
    expect(payoffNote(fits[0], 10)).toBe("Would take 12 pieces, 2 more than you eat");
    expect(payoffNote(fits[0], 12)).toBe("Would pay off with your last piece");
    expect(payoffNote(fits[0], 14)).toBe("Would pay off after 12 pieces, 2 to spare");
  });
});

describe("the address", () => {
  it("survives a round trip and ignores what it does not know", () => {
    const hunger: Hunger = { ...HUNGER, meal: "dinner", miles: 25, budget: 30, near: "Norfolk, VA" };
    expect(readHunger(new URL(hungerPath(hunger), "https://a.example").searchParams)).toEqual(hunger);
    expect(readHunger(new URLSearchParams("fish=salmon,pizza&n=999&mi=3"))).toMatchObject({ fish: ["salmon"], pieces: 14, miles: null });
    expect(readHunger(new URLSearchParams("fish="))).toMatchObject({ fish: [] });
  });

  it("asks nothing without a fish and rounds where the visitor is", () => {
    expect(hungerRequest({ ...HUNGER, fish: [] }, null)).toBeNull();
    expect(hungerRequest(HUNGER, { lat: 38.88993, lng: -77.00901 })).toContain("lat=38.890&lng=-77.009");
  });
});
