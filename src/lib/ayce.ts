import { getCut, pricePerPiece } from "./catalog";
import type { AyceTier, Cut, CutId, MenuItem } from "./types";

/** Planned pieces by cut. */
export type Plan = Record<CutId, number>;

export interface PlanLine {
  cut: Cut;
  pieces: number;
  /** À la carte price of one piece at this restaurant. */
  perPiece: number;
  /** Pieces the package pays for. */
  covered: number;
  /** Pieces ordered à la carte on top of the package. */
  extra: number;
  /** Why some pieces are not covered. */
  reason: "excluded" | "limit" | null;
}

export interface TierComparison {
  tier: AyceTier;
  lines: PlanLine[];
  /** Everything in the plan, ordered à la carte. */
  alaCarteTotal: number;
  /** Cost of the pieces this package does not cover. */
  extrasTotal: number;
  /** Package price plus extras. */
  ayceTotal: number;
  /** À la carte value of the covered pieces. */
  coveredValue: number;
  /** Positive when the package is cheaper. */
  savings: number;
  /**
   * More covered pieces needed before the package pays for itself, at the
   * average price of planned pieces that still have room. 0 once it pays off,
   * null when this plan has nothing left that the package would cover.
   */
  piecesToBreakEven: number | null;
}

const cents = (value: number) => Math.round(value * 100) / 100;

export function piecePrices(menu: MenuItem[]): Map<CutId, number> {
  const prices = new Map<CutId, number>();
  for (const item of menu) {
    if (item.style !== "nigiri") continue;
    const price = pricePerPiece(item);
    const known = prices.get(item.cut);
    if (known === undefined || price < known) prices.set(item.cut, price);
  }
  return prices;
}

export function compareTier(tier: AyceTier, menu: MenuItem[], plan: Plan): TierComparison {
  const prices = piecePrices(menu);
  const lines: PlanLine[] = [];

  for (const [cutId, pieces] of Object.entries(plan)) {
    const perPiece = prices.get(cutId);
    if (!pieces || pieces < 0 || perPiece === undefined) continue;
    const inclusion = tier.includes.find((i) => i.cut === cutId);
    const covered = inclusion ? Math.min(pieces, inclusion.limit ?? Infinity) : 0;
    lines.push({
      cut: getCut(cutId),
      pieces,
      perPiece,
      covered,
      extra: pieces - covered,
      reason: covered === pieces ? null : inclusion ? "limit" : "excluded",
    });
  }

  const sum = (pick: (line: PlanLine) => number) =>
    cents(lines.reduce((total, line) => total + pick(line) * line.perPiece, 0));

  const alaCarteTotal = sum((l) => l.pieces);
  const extrasTotal = sum((l) => l.extra);
  const coveredValue = sum((l) => l.covered);
  const ayceTotal = cents(tier.price + extrasTotal);

  return {
    tier,
    lines,
    alaCarteTotal,
    extrasTotal,
    ayceTotal,
    coveredValue,
    savings: cents(alaCarteTotal - ayceTotal),
    piecesToBreakEven: breakEven(tier, lines, coveredValue),
  };
}

function breakEven(tier: AyceTier, lines: PlanLine[], coveredValue: number): number | null {
  const gap = tier.price - coveredValue;
  if (gap <= 0) return 0;
  // Only cuts without a cap can be ordered again and again.
  const open = lines.filter(
    (l) => l.covered > 0 && tier.includes.find((i) => i.cut === l.cut.id)?.limit == null,
  );
  const pieces = open.reduce((n, l) => n + l.pieces, 0);
  if (!pieces) return null;
  const average = open.reduce((n, l) => n + l.pieces * l.perPiece, 0) / pieces;
  return Math.ceil(gap / average - 1e-9);
}

/** The plan ordered piece by piece. Cuts that are not on this menu cost nothing. */
export function alaCarteCost(menu: MenuItem[], plan: Plan): number {
  const prices = piecePrices(menu);
  return cents(Object.entries(plan).reduce((sum, [cut, pieces]) => sum + Math.max(0, pieces) * (prices.get(cut) ?? 0), 0));
}

export interface Recommendation {
  comparisons: TierComparison[];
  /** Cheapest way to eat this plan. Null means à la carte. */
  best: TierComparison | null;
  alaCarteTotal: number;
}

export function comparePlan(tiers: AyceTier[], menu: MenuItem[], plan: Plan): Recommendation {
  const comparisons = tiers
    .map((tier) => compareTier(tier, menu, plan))
    .sort((a, b) => a.tier.price - b.tier.price);
  const cheapest = comparisons.reduce<TierComparison | null>(
    (best, c) => (!best || c.ayceTotal < best.ayceTotal ? c : best),
    null,
  );
  return {
    comparisons,
    best: cheapest && cheapest.savings > 0 ? cheapest : null,
    alaCarteTotal: alaCarteCost(menu, plan),
  };
}
