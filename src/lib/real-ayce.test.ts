import { describe, expect, it } from "vitest";
import type { Formats } from "./ordering";
import { confirmedAyce, realAyce } from "./real-ayce";

const place = (id: string, state: string, status: "open" | "closed" = "open") => ({ id, name: id, city: null, countyName: "Test", state, status });
const formats = (id: string, state?: "yes" | "suspended"): Formats => ({
  place: id,
  checked: "2026-12-21",
  ...(state && { ayce: { state, quote: "AYCE", url: "https://example.com/", source: "own-site", checked: "2026-12-21" } }),
});

describe("real restaurants with all you can eat", () => {
  it("lists only what is confirmed, open and running", () => {
    const places = [place("b", "VA"), place("a", "VA"), place("c", "DC"), place("shut", "VA", "closed"), place("paused", "VA"), place("named", "VA")];
    const found = [formats("b", "yes"), formats("a", "yes"), formats("c", "yes"), formats("shut", "yes"), formats("paused", "suspended"), formats("named"), formats("lost", "yes")];
    expect(confirmedAyce(places, found).map((f) => f.place.id)).toEqual(["c", "a", "b"]);
  });

  it("reads the committed files", () => {
    const names = realAyce().map((f) => f.place.id);
    expect(names).toContain("sushi-masa-henrico");
    expect(names).not.toContain("ocean-samurai-blacksburg");
  });
});
