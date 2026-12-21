import { describe, expect, it } from "vitest";
import { AS_OF, ayceTiers, cuts, getCut, items, restaurants } from "./catalog";
import { cutsPath, recommendReal, type OnMenus, explain, hasTaste, leanOn, NO_TASTE, recommend, strongest, traitsOf, type Limits, type Pick, type Taste, type Trait } from "./taste";

const catalog = { restaurants, items, ayceTiers };
const anywhere = { maxDistance: null, maxPiecePrice: null };
const taste = (love: string[], no: string[] = [], more: Partial<Taste> = {}): Taste => ({
  ...NO_TASTE,
  ratings: Object.fromEntries([...love.map((id) => [id, "love"]), ...no.map((id) => [id, "no"])]),
  ...more,
});
const picks = (t: Taste, limits: Limits = anywhere, count = 6) => recommend(catalog, t, limits, AS_OF, count);
const ids = (list: Pick[]) => list.map((p) => p.cut.id);

describe("recommend", () => {
  it.each([
    ["fatty and melting", ["otoro", "salmon-belly"], ["hamachi-belly", "nodoguro", "chutoro"], ["ebi", "tako", "tai"]],
    ["smoky", ["unagi", "kinmedai"], ["nodoguro", "a5-wagyu"], ["uni", "ikura", "akami"]],
    ["clean and lean", ["tai", "kampachi"], ["hamachi", "aji"], ["otoro", "a5-wagyu", "uni"]],
    ["sweet shellfish", ["hotate", "amaebi"], ["ika"], ["otoro", "saba", "a5-wagyu"]],
  ])("suits someone who likes it %s", (_, love, expected, unexpected) => {
    const found = ids(picks(taste(love)));
    expect(found).toEqual(expect.arrayContaining(expected));
    for (const id of unexpected) expect(found).not.toContain(id);
  });

  it("says nothing until there is something to like", () => {
    expect(hasTaste(taste([], ["uni"]))).toBe(false);
    expect(picks(taste([], ["uni"]))).toEqual([]);
  });

  it("works from traits alone", () => {
    const found = picks(taste([], [], { wants: ["flavor:smoky", "texture:melting"], fat: 5 }));
    expect(ids(found).slice(0, 2).sort()).toEqual(["a5-wagyu", "nodoguro"]);
    expect(explain(found[0].reasons[0])).toBe("Melting and smoky, as you asked");
  });

  it("never picks a cut that was already rated", () => {
    const t = taste(["otoro", "chutoro", "salmon"], ["uni"]);
    for (const id of ids(picks(t, anywhere, 30))) expect(t.ratings[id]).toBeUndefined();
  });

  it("keeps out everything ruled out by hand", () => {
    const never: Trait[] = ["family:tuna", "flavor:smoky", "extra:jalapeño"];
    const found = picks(taste(["salmon-belly", "hotate"], [], { never }), anywhere, 30);
    expect(found.length).toBeGreaterThan(3);
    for (const pick of found) for (const t of traitsOf(pick.cut, pick.item)) expect(never).not.toContain(t);
    // Yellowtail is still there, from a place that serves it plain.
    expect(found.find((p) => p.cut.id === "hamachi")?.item.ingredients ?? []).toEqual([]);
  });

  it("stays within distance and price", () => {
    const found = picks(taste(["otoro"]), { maxDistance: 5, maxPiecePrice: 8 }, 30);
    expect(found.length).toBeGreaterThan(0);
    for (const pick of found) {
      expect(pick.restaurant.distanceMi).toBeLessThanOrEqual(5);
      expect(pick.perPiece).toBeLessThanOrEqual(8);
    }
  });

  it("gives other fish a turn after two of a family", () => {
    const found = picks(taste(["otoro"]));
    expect(found.slice(0, 4).filter((p) => p.cut.family === "tuna").length).toBeLessThanOrEqual(2);
  });

  it("prefers the fish itself to a cheaper roll with it", () => {
    expect(picks(taste(["salmon-belly"])).find((p) => p.cut.id === "salmon")!.item.style).not.toBe("roll");
  });

  it("takes the cheapest line when several suit as well", () => {
    const uni = picks(taste(["hokkaido-uni"])).find((p) => p.cut.id === "uni")!;
    const prices = items.filter((i) => i.cut === "uni").map((i) => i.price / i.pieces);
    expect(uni.perPiece).toBe(Math.min(...prices));
    expect(uni.lines).toBe(prices.length);
  });

  it("prefers the line with an ingredient that was asked for", () => {
    const plain = picks(taste(["amaebi"])).find((p) => p.cut.id === "hotate")!;
    const yuzu = picks(taste(["amaebi"], [], { wants: ["extra:yuzu"] })).find((p) => p.cut.id === "hotate")!;
    expect(plain.item.ingredients).toBeUndefined();
    expect(yuzu.item.ingredients).toContain("yuzu");
  });

  it("moves away from what was disliked", () => {
    const before = ids(picks(taste(["hotate"]), anywhere, 30));
    const after = ids(picks(taste(["hotate"], ["tako"]), anywhere, 30));
    const place = (list: string[]) => (list.includes("ika") ? list.indexOf("ika") : 99);
    expect(place(after)).toBeGreaterThan(place(before));
  });
});

describe("reasons", () => {
  // Every pair of loved and disliked cuts, so no combination can invent a reason.
  it("only cite rated cuts that have the trait", () => {
    for (const love of cuts)
      for (const no of cuts) {
        if (love === no) continue;
        const t = taste([love.id], [no.id]);
        for (const pick of picks(t)) {
          expect(pick.reasons.some((r) => !r.against && !r.fat)).toBe(true);
          for (const reason of pick.reasons) {
            expect(reason.because.length).toBeGreaterThan(0);
            for (const id of reason.because) {
              if (!reason.fat) expect(t.ratings[id]).toBe(reason.against ? "no" : "love");
              for (const shared of reason.traits) {
                expect(traitsOf(getCut(id))).toContain(shared);
                expect(traitsOf(pick.cut, pick.item)).toContain(shared);
              }
            }
          }
        }
      }
  });

  it("read as sentences", () => {
    const nodoguro = picks(taste(["otoro", "salmon-belly"], ["saba"])).find((p) => p.cut.id === "nodoguro")!;
    expect(nodoguro.reasons.map(explain)).toEqual([
      "Melting, silky and rich, like otoro and salmon belly",
      "As fatty as otoro",
    ]);
    const wagyu = picks(taste(["otoro"], ["akami"])).find((p) => p.cut.id === "a5-wagyu")!;
    expect(wagyu.reasons.map(explain)).toEqual([
      "Melting and rich, like otoro",
      "As fatty as otoro",
      "Tender, like the bluefin akami you passed on",
    ]);
    const tako = picks(taste(["tamago", "ebi"])).find((p) => p.cut.id === "tako")!;
    expect(tako.reasons.map(explain)).toContain("As lean as shrimp");
  });
});

describe("old menu lines", () => {
  const nodoguro = (today: string) =>
    recommend(catalog, taste(["otoro", "salmon-belly"]), anywhere, today).find((p) => p.cut.id === "nodoguro")!;

  it("lose to a recent check of the same cut, even when they are cheaper", () => {
    expect(nodoguro("2026-11-01")).toMatchObject({ perPiece: 11, restaurant: { id: "l" }, lines: 2 });
    expect(nodoguro(AS_OF)).toMatchObject({ perPiece: 14, restaurant: { id: "f" }, lines: 2 });
  });
});

describe("leanings", () => {
  it("grow with each rating and cancel out", () => {
    expect(leanOn(taste(["otoro"]), "flavor:rich").value).toBe(0.5);
    expect(leanOn(taste(["otoro", "chutoro"]), "flavor:rich").value).toBeCloseTo(0.67, 2);
    expect(leanOn(taste(["otoro"], ["chutoro"]), "flavor:rich").value).toBe(0);
    expect(leanOn(taste([], ["chutoro"], { wants: ["flavor:rich"] }), "flavor:rich").value).toBe(1);
  });

  it("sum up as likes and dislikes", () => {
    const { likes, dislikes } = strongest(taste(["otoro", "salmon-belly"], ["uni", "ikura"]));
    expect(likes.sort()).toEqual(["flavor:rich", "texture:melting", "texture:silky"]);
    expect(dislikes[0]).toBe("flavor:briny");
  });

  it("never names the same fish twice in a family reason", () => {
    const say = (id: string, loved: string[]) =>
      explain({ against: false, traits: [`family:${getCut(id).family}`], because: loved });
    expect(say("salmon-belly", ["salmon"])).toBe("Salmon again");
    expect(say("hamachi", ["kampachi"])).toBe("The same family as amberjack");
    expect(say("akami", ["otoro"])).toBe("Tuna again, like otoro");
  });
});

describe("picks from real menus", () => {
  const entry = (cut: string, perPiece: number | null, line = {}) => ({ cut, perPiece, menus: 1, best: { place: { id: "p" }, line } }) as unknown as OnMenus;
  const loves = taste(["otoro"], []);

  it("ranks what menus have and skips what is rated or vague", () => {
    const found = recommendReal([entry("otoro", 9), entry("toro-any", 5), entry("chutoro", 7), entry("ika", 2), entry("salmon-belly", null)], loves);
    const cuts = found.map((p) => p.cut);
    expect(cuts).toContain("chutoro");
    expect(cuts).toContain("salmon-belly");
    expect(cuts).not.toContain("otoro");
    expect(cuts).not.toContain("toro-any");
    expect(cuts).not.toContain("ika");
  });

  it("never picks a line with something ruled out", () => {
    const never = { ...loves, never: ["preparation:torched"] } as typeof loves;
    expect(recommendReal([entry("chutoro", 7, { preparation: "torched" })], never)).toEqual([]);
  });

  it("asks for what a menu line can settle, and a distance only from a place", () => {
    const asked = { ...loves, wants: ["extra:yuzu", "texture:melting"], never: ["preparation:torched"] } as typeof loves;
    expect(cutsPath(asked, { maxDistance: 10, maxPiecePrice: 8 })).toBe("/places/cuts?wanted=yuzu&without=torched&pc=8");
    expect(cutsPath(loves, { maxDistance: 10, maxPiecePrice: null }, { near: "Reston" })).toBe("/places/cuts?near=Reston&mi=10");
  });
});
