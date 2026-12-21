export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatPrice(value: number): string {
  // Half a cent goes up. 8.95 / 2 is stored as a little less than 4.475.
  return `$${(Math.round(value * 100 + 1e-6) / 100).toFixed(2)}`;
}

/** "$65" for round menu prices, "$65.50" otherwise. */
export function formatPriceShort(value: number): string {
  return Number.isInteger(value) ? `$${value}` : formatPrice(value);
}

/** Formats an ISO date without going through the local timezone. */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

export function daysBetween(fromIso: string, toIso: string): number {
  const day = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  return Math.round((day(toIso) - day(fromIso)) / 86_400_000);
}

/** Menus change often, so anything unchecked for this long is flagged. */
export const STALE_AFTER_DAYS = 45;

export function isStale(lastVerified: string, asOf: string): boolean {
  return daysBetween(lastVerified, asOf) > STALE_AFTER_DAYS;
}

/** "Jun to Aug", "Nov to Feb", "All year". */
export function formatMonths(months: number[]): string {
  if (months.length === 0 || months.length === 12) return "All year";
  const set = new Set(months);
  const start = months.find((m) => !set.has(m === 1 ? 12 : m - 1)) ?? months[0];
  let end = start;
  while (set.has(end === 12 ? 1 : end + 1)) end = end === 12 ? 1 : end + 1;
  return start === end ? MONTHS[start - 1] : `${MONTHS[start - 1]} to ${MONTHS[end - 1]}`;
}

/** "just now", "12 min ago", "3 h ago", then the date. */
export function formatAgo(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return formatDate(iso);
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Mid-sentence case that leaves AYCE alone. */
export const lowerFirst = (text: string) => (text.startsWith("AYCE") ? text : text[0].toLowerCase() + text.slice(1));

const CAPITAL = /\b(?!A5\b|AYCE\b|Hokkaido\b|Japanese\b|Spanish\b)[A-Z]/g;

/** "Sea urchin" as it reads inside a sentence. Names such as "Hokkaido" keep their capital. */
export function midSentence(label: string): string {
  return label.replace(CAPITAL, (letter) => letter.toLowerCase());
}
