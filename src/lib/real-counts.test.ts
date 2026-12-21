import { expect, it } from "vitest";
import { countReal, realCounts } from "./real-counts";

type Menus = Parameters<typeof countReal>[0];

it("counts menus, and prices only pieces it can count", () => {
  const line = (cut: string, price: number, pieces: number | null, style = "nigiri") => ({ cut, price, pieces, style });
  const menus = [
    { place: "a", status: "read", lines: [line("hotate", 6, 2), line("hotate", 1, null)] },
    { place: "b", status: "read", lines: [line("hotate", 1, 1, "roll"), line("ikura", 9, null)] },
    { place: "c", status: "nothing", lines: [] },
  ] as unknown as Menus;
  const { read, rows } = countReal(menus);
  expect(read).toBe(2);
  expect(rows).toEqual([{ name: "Scallop", neta: "hotate", places: 1, from: 3 }]);
});

it("reads the committed data", () => {
  const { sushi, read, rows } = realCounts();
  expect(sushi).toBeGreaterThan(1000);
  expect(read).toBeGreaterThan(100);
  expect(rows.length).toBeGreaterThan(4);
});
