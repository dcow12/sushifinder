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
