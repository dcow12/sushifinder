/**
 * Opening hours arrive in OpenStreetMap's notation ("Mo-Th 11:00-21:30; Fr-Sa 11:00-22:00").
 * This turns the common forms into words people read at a glance ("Mon to Thu, 11 AM to 9:30 PM").
 * Anything it does not fully understand is shown as written, so nothing is ever guessed.
 */

const DAYS: Record<string, string> = { Mo: "Mon", Tu: "Tue", We: "Wed", Th: "Thu", Fr: "Fri", Sa: "Sat", Su: "Sun", PH: "Holidays" };
const DAY = "(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)";
const SPAN = `${DAY}(?:-${DAY})?`;
const DAY_SPEC = `${SPAN}(?:\\s*,\\s*${SPAN})*`;
const TIME = "\\d{1,2}:\\d{2}-\\d{1,2}:\\d{2}";
const TIMES = `${TIME}(?:\\s*,\\s*${TIME})*`;
/** One stretch of days and what happens on them. A comma may also separate two stretches. */
const PART = new RegExp(`(?:^|\\s*,\\s*)(?:(${DAY_SPEC})\\s+)?(off|closed|unknown|${TIMES})(?=\\s*,|\\s*$)`, "gy");

function clock(text: string): string {
  const [h, m] = text.split(":").map(Number);
  const hour = h % 24;
  if (m === 0 && hour === 0) return "midnight";
  if (m === 0 && hour === 12) return "noon";
  const shown = hour % 12 || 12;
  return `${shown}${m ? `:${String(m).padStart(2, "0")}` : ""} ${hour < 12 ? "AM" : "PM"}`;
}

function days(spec: string | undefined): string {
  if (!spec || spec === "Mo-Su") return "Every day";
  return spec
    .split(/\s*,\s*/)
    .map((span) => span.split("-").map((day) => DAYS[day]).join(" to "))
    .join(", ");
}

function hoursOf(what: string): string {
  if (what === "off" || what === "closed") return "closed";
  if (what === "unknown") return "hours not known";
  return what
    .split(/\s*,\s*/)
    .map((range) => range.split("-").map(clock).join(" to "))
    .join(" and ");
}

/** One line per rule, in words where the rule is understood and as written where not. */
export function readableHours(text: string): string[] {
  return text
    .split(/\s*;\s*/)
    .filter(Boolean)
    .flatMap((rule) => {
      const parts: string[] = [];
      PART.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = PART.exec(rule))) {
        parts.push(`${days(match[1])}, ${hoursOf(match[2])}`);
        if (PART.lastIndex >= rule.length) return parts;
      }
      return [rule.replace(/,(?=\S)/g, ", ")];
    });
}

/** Which of readableHours' lines say what happens on this weekday (0 is Monday). A later rule replaces an earlier one. */
export function todaysLines(text: string, day: number): boolean[] {
  const rules = text
    .split(/\s*;\s*/)
    .filter(Boolean)
    .map((rule) => {
      const covers: boolean[] = [];
      PART.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = PART.exec(rule))) {
        covers.push(daysIn(match[1]).has(day));
        if (PART.lastIndex >= rule.length) return covers;
      }
      return [false];
    });
  const last = rules.findLastIndex((covers) => covers.some(Boolean));
  return rules.flatMap((covers, index) => covers.map((on) => on && index === last));
}

function daysIn(spec: string | undefined): Set<number> {
  const found = new Set<number>();
  for (const span of (spec ?? "Mo-Su").split(/\s*,\s*/)) {
    if (span.includes("PH")) continue;
    const [first, last = first] = span.split("-").map((name) => ORDER.indexOf(name));
    for (let day = first, n = 0; n < 7; day = (day + 1) % 7, n++) {
      found.add(day);
      if (day === last) break;
    }
  }
  return found;
}

const ORDER = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const minutes = (text: string) => {
  const [h, m] = text.split(":").map(Number);
  return h * 60 + m;
};

/** Weekday (0 is Monday) to the stretches it is open, in minutes from midnight. An end past 24:00 runs into the next day. */
type Week = Map<number, [number, number][]>;

/** Two sets of stretches share some time. */
const overlap = (a: [number, number][], b: [number, number][]) => a.some(([from, to]) => b.some(([f, t]) => from < t && f < to));

/**
 * The whole week, or null when anyone would have to guess. In this notation a comma adds
 * to the days it names and a semicolon replaces them. People often write a semicolon and
 * mean "also", as in "Mo-Sa 11:00-15:00; Mo-Th 15:00-22:00", so a replacement that shares
 * no time with what it replaces is not trusted. Nor is a sushi bar that opens before 6 AM,
 * which is nearly always 4 PM written as 04:00, or a stretch shorter than an hour and a half
 * or longer than 18 hours, which is a typing slip. Holidays are left aside.
 */
export function weekOf(text: string): Week | null {
  const week: Week = new Map();
  for (const rule of text.split(/\s*;\s*/).filter(Boolean)) {
    const fromRule: Week = new Map();
    PART.lastIndex = 0;
    let match: RegExpExecArray | null;
    let read = false;
    while ((match = PART.exec(rule))) {
      const [, spec, what] = match;
      if (what === "unknown") return null;
      const ranges: [number, number][] =
        what === "off" || what === "closed"
          ? []
          : what.split(/\s*,\s*/).map((range) => {
              const [from, to] = range.split("-").map(minutes);
              return [from, to <= from ? to + 24 * 60 : to];
            });
      if (ranges.some(([from, to]) => (from >= 2 * 60 && from < 6 * 60) || to - from < 90 || to - from > 18 * 60)) return null;
      const spans = (spec ?? "Mo-Su").split(/\s*,\s*/).filter((span) => span !== "PH");
      if (spans.some((span) => span.includes("PH"))) return null;
      for (const span of spans) {
        const [first, last = first] = span.split("-").map((day) => ORDER.indexOf(day));
        for (let day = first, n = 0; n < 7; day = (day + 1) % 7, n++) {
          fromRule.set(day, ranges.length ? [...(fromRule.get(day) ?? []), ...ranges] : []);
          if (day === last) break;
        }
      }
      if (PART.lastIndex >= rule.length) {
        read = true;
        break;
      }
    }
    if (!read) return null;
    for (const [day, ranges] of fromRule) {
      const before = week.get(day);
      if (before?.length && ranges.length && !overlap(before, ranges)) return null;
      week.set(day, ranges);
    }
  }
  return week;
}

/** Weekday (0 is Monday) and minutes past midnight in Washington, where every restaurant here is. */
export function easternNow(now: Date): { day: number; minute: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday);
  return { day, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** "Open now, until 9 PM", "Closed now", or null when the hours do not say. Days the hours leave out count as unknown. */
export function openNow(text: string, now: Date): string | null {
  const week = weekOf(text);
  if (!week) return null;
  const { day, minute } = easternNow(now);
  const today = week.get(day);
  const yesterday = week.get((day + 6) % 7);
  if (!today) return null;
  const open =
    today.find(([from, to]) => minute >= from && minute < to) ??
    yesterday?.map(([from, to]): [number, number] => [from - 24 * 60, to - 24 * 60]).find(([from, to]) => minute >= from && minute < to);
  if (!open) return "Closed now";
  return `Open now, until ${clock(`${Math.floor((open[1] % (24 * 60)) / 60)}:${open[1] % 60}`)}`;
}
