import { expect, it } from "vitest";
import { countReal, ownMenus, realCounts } from "./real-counts";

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

it("leaves out a menu that belongs to another business", () => {
  const menus = [
    { place: "a", urls: ["https://a.com/menu"] },
    { place: "gone", urls: ["https://barcelona.example/menu"] },
    { place: "moved", urls: ["https://www.new.com/menu"] },
  ] as unknown as Menus;
  const formats = [
    { place: "gone", site: {} },
    { place: "moved", site: { url: "https://new.com/" } },
  ];
  expect(ownMenus(menus, formats).map((menu) => menu.place)).toEqual(["a", "moved"]);
});
