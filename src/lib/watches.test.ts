import { expect, it } from "vitest";
import { watchNote } from "./watches";

it("says what an alert covers", () => {
  expect(watchNote({})).toBe("Anywhere in Virginia, Maryland and D.C.");
  expect(watchNote({ near: "Reston", mi: "10", pc: "8" })).toBe("Within 10 mi of Reston, up to $8 a piece");
  expect(watchNote({ near: "22030", pc: "7.5", style: "nigiri" })).toBe("Near 22030, up to $7.50 a piece, only nigiri");
});
