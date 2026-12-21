import { expect, it } from "vitest";
import { best, cheapest, sharedCuts } from "./compare";
import { parseKept } from "./kept";
import type { PlaceLine, PlacePage } from "./places";

const line = (cut: string, price: number | null, pieces: number | null, style = "nigiri") => ({ id: `${cut}${price}`, cut, price, pieces, style }) as PlaceLine;
const page = (...lines: PlaceLine[]) => ({ menu: { lines } }) as PlacePage;

it("compares by the piece and never guesses a count", () => {
  const menu = page(line("salmon", 5, null), line("salmon", 7, 2), line("salmon", 2, 1, "roll"));
  expect(cheapest(menu, "salmon")?.price).toBe(7);
  expect(cheapest(menu, "uni")).toBeNull();
  expect(best([line("salmon", 7, 2), line("salmon", 3, 1), line("salmon", 2, null)])).toBe(1);
  expect(best([line("salmon", 7, 2), line("salmon", 2, null)])).toBeNull();
  expect(best([line("salmon", 6, 2), line("salmon", 3, 1)])).toBeNull();
});

it("puts what the menus share first", () => {
  expect(sharedCuts([page(line("uni", 9, 1), line("salmon", 3, 1)), page(line("salmon", 4, 1), line("ebi", 3, 1, "roll"))])).toEqual(["salmon", "uni"]);
});

it("reads the saved list and ignores what is broken", () => {
  expect(parseKept('[{"id":"a","name":"A","extra":1},{"id":"a","name":"A"},{"id":3},null]')).toEqual([{ id: "a", name: "A" }]);
  expect(parseKept("{")).toEqual([]);
  expect(parseKept(null)).toEqual([]);
});
