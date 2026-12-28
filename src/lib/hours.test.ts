import { describe, expect, it } from "vitest";
import { openNow, readableHours, todaysLines } from "./hours";

describe("readableHours", () => {
  it.each([
    ["Mo-Su 11:00-21:00", ["Every day, 11 AM to 9 PM"]],
    ["11:00-21:30", ["Every day, 11 AM to 9:30 PM"]],
    ["Mo-Sa 11:00-22:00; Su 12:00-21:00", ["Mon to Sat, 11 AM to 10 PM", "Sun, noon to 9 PM"]],
    ["Mo-Th,Su 11:00-21:00", ["Mon to Thu, Sun, 11 AM to 9 PM"]],
    ["Fr, Sa 11:00-23:00", ["Fri, Sat, 11 AM to 11 PM"]],
    ["Mo-Fr 11:00-14:30,17:00-21:30", ["Mon to Fri, 11 AM to 2:30 PM and 5 PM to 9:30 PM"]],
    ["Mo-Fr 11:00-14:30, 17:00-21:30", ["Mon to Fri, 11 AM to 2:30 PM and 5 PM to 9:30 PM"]],
    ["Mo-Sa 11:00-22:00, Su 12:00-21:00", ["Mon to Sat, 11 AM to 10 PM", "Sun, noon to 9 PM"]],
    ["Mo off", ["Mon, closed"]],
    ["Mo closed; Tu-Su 11:00-24:00", ["Mon, closed", "Tue to Sun, 11 AM to midnight"]],
    ["Fr-Sa 17:00-01:00", ["Fri to Sat, 5 PM to 1 AM"]],
    ["PH off", ["Holidays, closed"]],
    ["Mo,We-Su 11:00-21:00, Tu off", ["Mon, Wed to Sun, 11 AM to 9 PM", "Tue, closed"]],
  ])("%s", (text, lines) => {
    expect(readableHours(text)).toEqual(lines);
  });

  it("shows a rule it does not understand as written", () => {
    expect(readableHours("Mo-Fr 11:00-21:00; sunrise-sunset; Sa 10:00+")).toEqual([
      "Mon to Fri, 11 AM to 9 PM",
      "sunrise-sunset",
      "Sa 10:00+",
    ]);
  });
});

describe("openNow", () => {
  // Tuesday 22 December 2026. Eastern time is five hours behind UTC then.
  const at = (time: string) => new Date(`2026-12-22T${time}:00-05:00`);

  it("says until when a place is open", () => {
    expect(openNow("Mo-Su 11:00-21:00", at("14:00"))).toBe("Open now, until 9 PM");
    expect(openNow("Mo-Fr 11:00-14:30,17:00-21:30", at("18:15"))).toBe("Open now, until 9:30 PM");
  });

  it("says closed between stretches, before opening and on a day off", () => {
    expect(openNow("Mo-Fr 11:00-14:30,17:00-21:30", at("15:00"))).toBe("Closed now");
    expect(openNow("Mo-Su 11:00-21:00", at("09:00"))).toBe("Closed now");
    expect(openNow("Tu off; We-Mo 11:00-21:00", at("14:00"))).toBe("Closed now");
    expect(openNow("Mo-Su 11:00-21:00", at("21:00"))).toBe("Closed now");
  });

  it("lets a later rule override an earlier one", () => {
    expect(openNow("Mo-Su 11:00-21:00; Tu off", at("14:00"))).toBe("Closed now");
  });

  it("follows a night past midnight into the next day", () => {
    // Monday's hours run until 1 AM on Tuesday.
    expect(openNow("Mo 17:00-01:00; Tu 17:00-22:00", at("00:30"))).toBe("Open now, until 1 AM");
    expect(openNow("Mo-Su 17:00-24:00", at("23:00"))).toBe("Open now, until midnight");
  });

  it("does not guess", () => {
    expect(openNow("We-Su 11:00-21:00", at("14:00"))).toBeNull();
    expect(openNow('Mo-Fr 11:30-15:00 open "lunch"', at("12:00"))).toBeNull();
    expect(openNow("Mo-Su 11:00-21:00; PH off", at("14:00"))).toBe("Open now, until 9 PM");
  });
});

describe("openNow with hours written loosely", () => {
  const at = (time: string) => new Date(`2026-12-22T${time}:00-05:00`);

  it("adds stretches joined by a comma", () => {
    expect(openNow("Mo-Fr 11:00-15:00, Mo-Th 16:30-21:30, Fr 16:30-22:30", at("14:00"))).toBe("Open now, until 3 PM");
    expect(openNow("Mo-Fr 11:00-15:00, Mo-Th 16:30-21:30, Fr 16:30-22:30", at("17:00"))).toBe("Open now, until 9:30 PM");
  });

  it("does not trust a semicolon that was meant as also", () => {
    expect(openNow("Mo-Sa 11:00-15:00; Mo-Th 15:00-22:00", at("14:00"))).toBeNull();
  });

  it("does not trust an opening at 4 in the morning", () => {
    expect(openNow("Mo off; Tu 04:00-12:00", at("14:00"))).toBeNull();
  });
});

it("does not trust a stretch that is far too short or too long", () => {
  const at = new Date("2026-12-22T14:00:00-05:00");
  expect(openNow("11:30-12:00", at)).toBeNull();
  expect(openNow("Su 13:00-20:00; Tu-Th 23:00-21:00", at)).toBeNull();
});

describe("todaysLines", () => {
  // Tuesday is 1.
  it("marks the line that covers today", () => {
    expect(todaysLines("Mo-Th 11:00-21:30; Fr-Sa 11:00-22:00; Su 12:00-21:00", 1)).toEqual([true, false, false]);
    expect(todaysLines("Mo-Th 11:00-21:30; Fr-Sa 11:00-22:00; Su 12:00-21:00", 6)).toEqual([false, false, true]);
  });
  it("lets a later rule replace an earlier one", () => {
    expect(todaysLines("Mo-Su 11:00-21:00; Tu off", 1)).toEqual([false, true]);
  });
  it("marks every stretch of the same rule that covers today", () => {
    expect(todaysLines("Mo-Fr 11:00-15:00, Mo-Th 16:30-21:30, Fr 16:30-22:30", 1)).toEqual([true, true, false]);
  });
  it("marks nothing it cannot read", () => {
    expect(todaysLines('Mo-Fr 11:30-15:00 open "lunch"', 1)).toEqual([false]);
  });
});
