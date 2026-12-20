const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatPrice(value: number): string {
  return `$${value.toFixed(2)}`;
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

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
