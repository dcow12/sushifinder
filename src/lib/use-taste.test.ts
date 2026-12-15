import { describe, expect, it } from "vitest";
import { NO_TASTE } from "./taste";
import { parseTaste } from "./use-taste";

describe("parseTaste", () => {
  it.each([null, "", "not json", "null", "[]", '"text"', "{}"])("starts empty from %s", (text) => {
    expect(parseTaste(text)).toEqual(NO_TASTE);
  });

  it("keeps what it knows and drops the rest", () => {
    const saved = {
      ratings: { otoro: "love", uni: "no", "gone-cut": "love", ika: "maybe" },
      fat: 9,
      wants: ["texture:melting", 4, "nonsense"],
      never: "family:tuna",
    };
    expect(parseTaste(JSON.stringify(saved))).toEqual({
      ratings: { otoro: "love", uni: "no" },
      fat: null,
      wants: ["texture:melting"],
      never: [],
    });
  });
});
