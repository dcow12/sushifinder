import type { PlaceLine, PlacePage } from "./places";

/** The cheapest way one menu sells a cut on rice or on its own. A price a piece wins over one without a count. */
export function cheapest(page: PlacePage, cut: string): PlaceLine | null {
  const fit = (page.menu.lines ?? []).filter((l) => l.cut === cut && l.style !== "roll" && l.style !== "handroll");
  const each = (l: PlaceLine) => (l.price != null && l.pieces ? l.price / l.pieces : Infinity);
  return fit.sort((a, b) => each(a) - each(b) || (a.price ?? Infinity) - (b.price ?? Infinity) || a.id.localeCompare(b.id))[0] ?? null;
}

/** Cuts worth a row: those most of the menus share come first. */
export function sharedCuts(pages: PlacePage[], most = 14): string[] {
  const count = new Map<string, number>();
  for (const page of pages) for (const cut of new Set((page.menu.lines ?? []).filter((l) => l.style !== "roll" && l.style !== "handroll").map((l) => l.cut))) count.set(cut, (count.get(cut) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, most).map(([cut]) => cut);
}

/** Which column has the lowest price a piece. Null when fewer than two can be compared. */
export function best(lines: (PlaceLine | null)[]): number | null {
  const each = lines.map((l) => (l?.price != null && l.pieces ? l.price / l.pieces : null));
  const known = each.filter((p) => p !== null);
  if (known.length < 2) return null;
  const low = Math.min(...known);
  return each.filter((p) => p === low).length === 1 ? each.indexOf(low) : null;
}
