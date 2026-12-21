import { daysBetween } from "./format";
import type { PlacePage } from "./places";

export type PricePoint = PlacePage["prices"][number];

export interface Seen {
  on: string;
  price: number;
  pieces: number | null;
  /** Compared with the time before. Null for the first one, or when the piece count changed. */
  change: number | null;
  /** Days without a reading before this one. */
  gap: number;
}

/** Longer than this between two readings, and the line between them is a guess. */
export const GAP_DAYS = 45;

/** One dish through time, oldest first. Only days on which the menu was read are here. */
export function history(points: PricePoint[], line: string): Seen[] {
  const mine = points.filter((p) => p.line === line).sort((a, b) => a.seenOn.localeCompare(b.seenOn));
  return mine.map((point, index) => {
    const before = mine[index - 1];
    const same = before && (before.pieces ?? null) === (point.pieces ?? null);
    return {
      on: point.seenOn,
      price: point.price,
      pieces: point.pieces ?? null,
      change: same ? Math.round((point.price - before.price) * 100) / 100 : null,
      gap: before ? daysBetween(before.seenOn, point.seenOn) : 0,
    };
  });
}

export interface Dot extends Seen {
  /** Shares of the drawing, from the left and from the top. */
  x: number;
  y: number;
}

/** Places the readings by date and price. Equal prices sit in the middle. */
export function plot(seen: Seen[]): Dot[] {
  if (!seen.length) return [];
  const span = daysBetween(seen[0].on, seen.at(-1)!.on);
  const prices = seen.map((s) => s.price);
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  return seen.map((s) => ({
    ...s,
    x: span ? daysBetween(seen[0].on, s.on) / span : 0.5,
    y: high === low ? 0.5 : 1 - (s.price - low) / (high - low),
  }));
}
