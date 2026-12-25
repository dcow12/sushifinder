import { describe, expect, it } from "vitest";
import {
  cleared,
  countDishes,
  formatPhone,
  linePrice,
  menuQuotes,
  offerLimits,
  placeChips,
  priceTag,
  quote,
  safeUrl,
  searchPath,
  sharedParams,
  wantsNearby,
  withParams,
  type PlaceLine,
  type PlaceResult,
} from "./places";

const HOME = { lat: 38.889931, lng: -77.009003 };

describe("a shared link", () => {
  it("holds the search and nothing about the visitor", () => {
    const params = new URLSearchParams("q=otoro&lat=38.88&lng=-77.01&visitor=abc&mi=5&view=map&box=1,2,3,4");
    expect(sharedParams(params).toString()).toBe("q=otoro&box=1%2C2%2C3%2C4&mi=5&view=map");
  });

  it("changes one part and keeps the others", () => {
    const params = new URLSearchParams("q=uni&mode=ayce");
    expect(withParams(params, { mode: "any", sort: "price" })).toBe("q=uni&mode=any&sort=price");
    expect(withParams(params, { q: null })).toBe("mode=ayce");
  });
});

describe("what the service is asked", () => {
  it("sends the spot rounded to about a hundred yards", () => {
    expect(searchPath(new URLSearchParams("q=uni&view=map"), HOME)).toBe("/places/search?q=uni&lat=38.890&lng=-77.009");
  });

  it("lets a named town win over the spot", () => {
    expect(searchPath(new URLSearchParams("near=Reston"), HOME)).toBe("/places/search?near=Reston");
  });
});

const line = (patch: Partial<PlaceLine>): PlaceLine => ({
  id: "1", place: "p", cut: "otoro", name: "Otoro", style: "nigiri", menuText: "Otoro 12", url: "https://a.example",
  readOn: "2026-12-21", firstSeen: "2026-12-21", certainty: "machine", seasonal: false, ingredients: [], ...patch,
}); // prettier-ignore
const result = (patch: Partial<PlaceResult>) => ({ match: "direct", lines: [], packages: [], inferred: false, ...patch }) as PlaceResult;

describe("prices", () => {
  it("never turns an order into a piece", () => {
    expect(priceTag(result({ lines: [line({ price: 12 })] }))).toEqual({ amount: "$12", unit: "an order" });
    expect(priceTag(result({ lines: [line({ price: 12, pieces: 2 })], perPiece: 6 }))).toEqual({ amount: "$6.00", unit: "a piece" });
    expect(priceTag(result({ lines: [line({})] }))).toBeNull();
  });

  it("leads with the package when that is the answer", () => {
    const offer = { price: 26.99 } as PlaceResult["packages"] extends (infer T)[] | undefined ? T : never;
    expect(priceTag(result({ packages: [offer] }))).toEqual({ amount: "$26.99", unit: "per person", ayce: true });
    expect(priceTag(result({ packages: [offer], lines: [line({ price: 8 })], inferred: true }))?.ayce).toBe(true);
  });

  it("says what a menu leaves out", () => {
    expect(linePrice({ price: null, pieces: null })).toBe("No price on the menu");
    expect(linePrice({ price: 9, pieces: 1 })).toBe("$9 a piece");
    expect(linePrice({ price: 9, pieces: 2 })).toBe("$9 for 2");
    expect(linePrice({ price: 9, pieces: null })).toBe("$9");
  });
});

describe("filters in words", () => {
  it("names each one and clears it over the sentence", () => {
    const filters = { maxDistance: 10, maxPiecePrice: 5, mode: "any", sort: "match", kind: "Omakase" } as const;
    expect(placeChips(filters, true).map((c) => c.label)).toEqual(["Only the map area", "Within 10 mi", "Up to $5 a piece", "Omakase"]);
    expect([cleared("box"), cleared("mi")]).toEqual([null, "any"]);
  });
});

describe("text from other sites", () => {
  it("only links to the web", () => {
    expect(safeUrl("https://sushi.example")).toBe("https://sushi.example");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });

  it("shortens a long line at a word", () => {
    expect(quote("Otoro  nigiri\n12")).toBe("Otoro nigiri 12");
    expect(quote("one two three four", 12)).toBe("one two…");
  });

  it("writes phone numbers for reading", () => {
    expect(formatPhone("+17038654937")).toBe("703-865-4937");
    expect(formatPhone("12")).toBe("12");
  });
});

it.each([
  ["bluefin near me", true],
  ["closest uni", true],
  ["uni near Reston", false],
])("%s asks for a location: %s", (query, expected) => expect(wantsNearby(query)).toBe(expected));

it("counts a dish sold as nigiri or sashimi once", () => {
  const url = "https://example.com/menu";
  const both = { name: "Salmon", menuText: "Salmon $6 Tuna $7", url };
  expect(countDishes([both, { ...both }, { ...both, name: "Tuna" }])).toBe(2);
});


describe("menu evidence in search previews", () => {
  it("quotes a shared nigiri/sashimi source once without removing serving options", () => {
    const nigiri = line({ id: "n", price: 12, pieces: 2 });
    const sashimi = line({ id: "s", price: 12, pieces: 3, style: "sashimi" });
    const otherPrice = line({ id: "p", price: 15 });
    const otherSource = line({ id: "u", price: 12, url: "https://b.example" });
    const variants = [nigiri, sashimi, otherPrice, otherSource];
    expect(menuQuotes(variants)).toEqual([nigiri, otherPrice, otherSource]);
    expect(variants).toHaveLength(4);
    expect(variants[1].pieces).toBe(3);
  });
});

describe("the limits of a set price", () => {
  const note = { text: "Sashimi +$10", url: "https://a.example" };

  it("names each one that was found", () => {
    expect(offerLimits({ timeLimitMinutes: 90, weekdaysOnly: note, sashimiExtra: note })).toEqual(["90 minutes", "weekdays only", "sashimi costs extra"]);
  });

  it("does not turn silence into a promise", () => {
    expect(offerLimits({ timeLimitMinutes: null, weekdaysOnly: null, sashimiExtra: null })).toEqual([]);
  });
});
