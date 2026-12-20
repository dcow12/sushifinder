import { comparePlan, piecePrices, type Plan, type Recommendation } from "./ayce";
import { getCut } from "./catalog";
import { formatPriceShort } from "./format";
import type { AyceTier, Catalog, CutId, MenuItem, Restaurant } from "./types";

export interface Appetite {
  pieces: number;
  /** Nobody wants eighteen pieces of the same fish. */
  maxPerCut: number;
  day: "weekday" | "weekend";
  maxDistance: number | null;
  budget: number | null;
  /** Has to be in the package, whatever it is worth. */
  mustHave: CutId | null;
  leaveOut: CutId[];
}

export interface PlateGroup {
  cut: CutId;
  pieces: number;
  perPiece: number;
  /** The package allows no more than this. */
  limit: number | null;
}

export interface PackagePlan {
  tier: AyceTier;
  restaurant: Restaurant;
  /** Most valuable first, which is also the order to eat in to be paid up soonest. */
  plate: PlateGroup[];
  /** À la carte value after each piece. */
  running: number[];
  value: number;
  /** Value minus the package price. */
  gain: number;
  /** The piece that pays off the package, even if it is past this appetite. */
  breakEvenAt: number | null;
  /** Included cuts without a price per piece here, so their value is unknown. */
  unpriced: CutId[];
  /** Null when the package has no time limit. */
  minutesPerPiece: number | null;
}

export interface RuledOut {
  tier: AyceTier;
  restaurant: Restaurant;
  reason: string;
}

const cents = (value: number) => Math.round(value * 100) / 100;

/** How many pieces of a must-have cut are set aside before value decides the rest. */
const MUST_HAVE_PIECES = 2;

/**
 * The most valuable plate a package allows. Every piece takes one place on the
 * plate, so taking the highest price first is optimal, not just a good guess.
 */
export function bestPlate(
  tier: AyceTier,
  menu: MenuItem[],
  { pieces, maxPerCut, mustHave, leaveOut }: Pick<Appetite, "pieces" | "maxPerCut" | "mustHave" | "leaveOut">,
): PlateGroup[] {
  const prices = piecePrices(menu);
  const open = tier.includes
    .filter(({ cut }) => prices.has(cut) && !leaveOut.includes(cut))
    .map(({ cut, limit }) => ({
      cut,
      perPiece: prices.get(cut)!,
      limit: limit ?? null,
      room: Math.min(limit ?? Infinity, maxPerCut),
      pieces: 0,
    }))
    .sort((a, b) => b.perPiece - a.perPiece || getCut(a.cut).label.localeCompare(getCut(b.cut).label));

  let left = pieces;
  const take = (group: (typeof open)[number], wanted: number) => {
    const count = Math.min(wanted, group.room - group.pieces, left);
    group.pieces += count;
    left -= count;
  };
  const wanted = open.find((g) => g.cut === mustHave);
  if (wanted) take(wanted, MUST_HAVE_PIECES);
  for (const group of open) take(group, left);

  return open
    .filter((g) => g.pieces > 0)
    .map(({ cut, pieces, perPiece, limit }) => ({ cut, pieces, perPiece, limit }));
}

function runningValue(plate: PlateGroup[]): number[] {
  let total = 0;
  return plate.flatMap((g) => Array.from({ length: g.pieces }, () => cents((total += g.perPiece))));
}

function ruleOut(tier: AyceTier, restaurant: Restaurant, appetite: Appetite): string | null {
  const { day, maxDistance, budget, mustHave } = appetite;
  if (tier.rules.days && tier.rules.days !== day)
    return tier.rules.days === "weekend" ? "Saturdays and Sundays only" : "Weekdays only";
  if (maxDistance !== null && restaurant.distanceMi > maxDistance) return `${restaurant.distanceMi} miles away`;
  if (budget !== null && tier.price > budget) return `${formatPriceShort(tier.price)} per person`;
  if (mustHave && !tier.includes.some((i) => i.cut === mustHave)) return `Leaves out ${getCut(mustHave).label.toLowerCase()}`;
  return null;
}

/** Ranks every package by what the best possible plate is worth beyond its price. */
export function optimize(catalog: Catalog, appetite: Appetite): { plans: PackagePlan[]; ruledOut: RuledOut[] } {
  const plans: PackagePlan[] = [];
  const ruledOut: RuledOut[] = [];

  for (const tier of catalog.ayceTiers) {
    const restaurant = catalog.restaurants.find((r) => r.id === tier.restaurantId);
    if (!restaurant) continue;
    const reason = ruleOut(tier, restaurant, appetite);
    if (reason) {
      ruledOut.push({ tier, restaurant, reason });
      continue;
    }
    const menu = catalog.items.filter((i) => i.restaurantId === restaurant.id);
    const prices = piecePrices(menu);
    if (!tier.includes.some((i) => prices.has(i.cut))) {
      ruledOut.push({ tier, restaurant, reason: "No prices by the piece to weigh it against" });
      continue;
    }
    const plate = bestPlate(tier, menu, appetite);
    const running = runningValue(plate);
    const value = running.at(-1) ?? 0;
    const endless = runningValue(bestPlate(tier, menu, { ...appetite, pieces: 200 }));
    const paidAt = [running, endless].map((r) => r.findIndex((total) => total >= tier.price)).find((i) => i >= 0);
    plans.push({
      tier,
      restaurant,
      plate,
      running,
      value,
      gain: cents(value - tier.price),
      breakEvenAt: paidAt === undefined ? null : paidAt + 1,
      unpriced: tier.includes.map((i) => i.cut).filter((cut) => !prices.has(cut)),
      minutesPerPiece: tier.timeLimitMinutes && tier.timeLimitMinutes / Math.max(1, running.length),
    });
  }

  plans.sort((a, b) => b.gain - a.gain || a.restaurant.distanceMi - b.restaurant.distanceMi);
  ruledOut.sort((a, b) => a.restaurant.distanceMi - b.restaurant.distanceMi || a.tier.price - b.tier.price);
  return { plans, ruledOut };
}

export interface PlaceComparison extends Recommendation {
  restaurant: Restaurant;
  /** Planned cuts this restaurant does not sell by the piece. */
  missing: CutId[];
  /** The cheaper of the best package and ordering by the piece. */
  total: number;
}

/** The same order at every restaurant that sells at least part of it. Complete ones first. */
export function comparePlaces(catalog: Catalog, plan: Plan): PlaceComparison[] {
  const wanted = Object.keys(plan).filter((cut) => plan[cut] > 0);
  return catalog.restaurants
    .map((restaurant) => {
      const menu = catalog.items.filter((i) => i.restaurantId === restaurant.id);
      const prices = piecePrices(menu);
      const missing = wanted.filter((cut) => !prices.has(cut));
      const tiers = catalog.ayceTiers.filter((t) => t.restaurantId === restaurant.id);
      const result = comparePlan(tiers, menu, plan);
      return { ...result, restaurant, missing, total: result.best?.ayceTotal ?? result.alaCarteTotal };
    })
    .filter((place) => place.missing.length < wanted.length)
    .sort((a, b) => a.missing.length - b.missing.length || a.total - b.total);
}

/** House rules in words. */
export function describeRules(tier: Pick<AyceTier, "rules">): string[] {
  const { days, leftoverFee, wholeTable } = tier.rules;
  return [
    ...(days ? [days === "weekend" ? "Saturdays and Sundays only" : "Weekdays only"] : []),
    ...(wholeTable ? ["Everyone at the table has to take it"] : []),
    ...(leftoverFee ? [`Leftovers cost ${formatPriceShort(leftoverFee)} a piece`] : []),
  ];
}
