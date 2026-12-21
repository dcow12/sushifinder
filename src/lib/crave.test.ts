import { expect, it } from "vitest";
import { cravePath, wishNote, type Nearest } from "./crave";

const params = (text: string) => new URLSearchParams(text);

it("asks only once a known fish is chosen", () => {
  expect(cravePath(params("style=nigiri"), null)).toBeNull();
  expect(cravePath(params("cut=dragon"), null)).toBeNull();
  expect(cravePath(params("cut=otoro&budget=9"), null)).toBe("/places/crave?cut=otoro&budget=9");
});

it("prefers a named town over the spot, and rounds the spot", () => {
  const spot = { lat: 38.900012, lng: -77.03 };
  expect(cravePath(params("cut=uni&near=Reston"), spot)).toBe("/places/crave?cut=uni&near=Reston");
  expect(cravePath(params("cut=uni"), spot)).toBe("/places/crave?cut=uni&lat=38.900&lng=-77.030");
});

it("says what is off and stays quiet about what fits", () => {
  const near = { line: { style: "handroll", price: 12 }, perPiece: 10.5, place: { distanceMi: 14 } } as Nearest;
  const asked = { fish: "Otoro", budget: 9 };
  expect(wishNote({ wish: "fish", state: "met" }, near, asked)).toBeNull();
  expect(wishNote({ wish: "fish", state: "close" }, near, asked)).toBe("Not Otoro by name");
  expect(wishNote({ wish: "style", state: "missed" }, near, asked)).toBe("Served as a hand roll");
  expect(wishNote({ wish: "budget", state: "close" }, near, asked)).toBe("$1.50 over your limit");
  expect(wishNote({ wish: "budget", state: "unknown" }, near, asked)).toBe("Pieces not stated, so the price for one is unknown");
  expect(wishNote({ wish: "budget", state: "unknown" }, { ...near, line: { ...near.line, style: "roll" } }, asked)).toBe("Priced as a whole roll");
  expect(wishNote({ wish: "distance", state: "close" }, near, asked)).toBe("14 mi away");
});
