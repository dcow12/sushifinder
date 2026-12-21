import { expect, it } from "vitest";
import { itemNote, orderPath, parseOrder, writeOrder, type OrderItem } from "./order";

it("keeps an order in the address and drops what it does not know", () => {
  const order = parseOrder("salmon:4,uni:2,dragon:3,otoro:-1,ebi:1.5,tako:900");
  expect(order).toEqual({ salmon: 4, uni: 2, tako: 60 });
  expect(writeOrder(order)).toBe("salmon:4,uni:2,tako:60");
  expect(parseOrder(null)).toEqual({});
});

it("asks near a named place, or a rounded spot, or everywhere", () => {
  const spot = { lat: 38.889931, lng: -77.009003 };
  expect(orderPath({ salmon: 2 }, "Reston", spot)).toBe("/places/order?want=salmon%3A2&near=Reston");
  expect(orderPath({ salmon: 2 }, null, spot)).toBe("/places/order?want=salmon%3A2&lat=38.890&lng=-77.009");
  expect(orderPath({}, "Reston", null)).toBeNull();
});

it("says what a menu leaves open", () => {
  const item = (patch: object) => ({ cut: "salmon", pieces: 3, state: "priced", ...patch }) as OrderItem;
  expect(itemNote(item({ line: { price: 7, pieces: 2 }, orders: 2 }))).toBe("2 × 2 pieces at $7.00, 1 more than you asked");
  expect(itemNote(item({ line: { price: 3, pieces: 1 }, orders: 3 }))).toBe("$3.00 a piece");
  expect(itemNote(item({ state: "no-count", line: { price: 9 } }))).toBe("$9.00 an order, pieces not stated");
  expect(itemNote(item({ state: "missing" }))).toBe("Not on the menu we read");
});
