import { describe, expect, it } from "vitest";
import { readableHours } from "./hours";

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
