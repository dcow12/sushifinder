import type { components } from "./api-schema";
import { cuts, getCut, pricePerPiece } from "./catalog";
import { isStale } from "./format";
import type { Catalog, Cut, CutId, MenuItem, Restaurant } from "./types";

export type Verdict = "love" | "no";
export type TraitKind = "texture" | "flavor" | "preparation" | "family" | "extra";
/** A kind and a word, such as "texture:melting". */
export type Trait = `${TraitKind}:${string}`;

export interface Taste {
  ratings: Record<CutId, Verdict>;
  /** Wanted fattiness from 0 to 5, or null to go by the ratings. */
  fat: number | null;
  /** Asked for by hand. Counts as much as a trait shared by everything you love. */
  wants: Trait[];
  /** Ruled out by hand. Nothing with this trait is ever picked. */
  never: Trait[];
}

export const NO_TASTE: Taste = { ratings: {}, fat: null, wants: [], never: [] };

/** How much each side of a piece counts towards its score. */
const WEIGHTS = { fat: 3, texture: 3, flavor: 3, preparation: 1.5, family: 1.5, extra: 1 };
const TOTAL = 13;
/** Below this a piece has too little in common with the profile to be a pick. */
const MIN_SCORE = 0.08;
const PER_FAMILY = 2;

export const word = (trait: Trait) => trait.slice(trait.indexOf(":") + 1);
const trait = (kind: TraitKind, value: string): Trait => `${kind}:${value}`;

/** What a menu line adds to what its cut says. */
export interface Served {
  preparation?: string | null;
  ingredients?: string[];
}

/** What can be said about a cut, or about one menu line when it says more. */
export function traitsOf(cut: Cut, item?: Served): Trait[] {
  return [
    ...cut.texture.map((t) => trait("texture", t)),
    ...cut.flavor.map((t) => trait("flavor", t)),
    trait("preparation", item?.preparation || cut.preparation),
    trait("family", cut.family),
    ...(item?.ingredients ?? []).map((t) => trait("extra", t)),
  ];
}

export const ratedAs = (taste: Taste, verdict: Verdict): CutId[] =>
  Object.keys(taste.ratings).filter((id) => taste.ratings[id] === verdict);

/** Whether there is anything positive to go on. Dislikes alone do not say what to eat. */
export const hasTaste = (taste: Taste) =>
  taste.fat !== null || taste.wants.length > 0 || ratedAs(taste, "love").length > 0;

export interface Lean {
  trait: Trait;
  /** From -1 (disliked) to 1 (wanted). */
  value: number;
  loved: CutId[];
  disliked: CutId[];
  asked: boolean;
}

/** How a person leans on one trait. A single rating moves it half way. */
export function leanOn(taste: Taste, t: Trait): Lean {
  const having = (verdict: Verdict) => ratedAs(taste, verdict).filter((id) => traitsOf(getCut(id)).includes(t));
  const loved = having("love");
  const disliked = having("no");
  const asked = taste.wants.includes(t);
  const value = asked ? 1 : (loved.length - disliked.length) / (loved.length + disliked.length + 1);
  return { trait: t, value, loved, disliked, asked };
}

/** Loved cuts pull towards their own fattiness, not towards an average nobody asked for. */
function fatFit(taste: Taste, fat: number): { value: number; like: CutId | null } {
  const closeness = (other: number) => Math.max(-1, 1 - Math.abs(fat - other) / 2);
  if (taste.fat !== null) return { value: closeness(taste.fat), like: null };
  const nearest = (verdict: Verdict) =>
    ratedAs(taste, verdict)
      .map((id) => ({ id, value: closeness(getCut(id).fat) }))
      .sort((a, b) => b.value - a.value)[0];
  const love = nearest("love");
  const no = nearest("no");
  if (!love) return { value: 0, like: null };
  return { value: Math.max(-1, love.value - Math.max(0, no?.value ?? 0) / 2), like: love.id };
}

export interface Reason {
  /** Against the pick: worth knowing before ordering. */
  against: boolean;
  traits: Trait[];
  /** The rated cuts this rests on. Empty when it was asked for by hand. */
  because: CutId[];
  fat?: "fatty" | "lean" | "fattier" | "leaner";
}

export interface Pick {
  item: MenuItem;
  restaurant: Restaurant;
  cut: Cut;
  perPiece: number;
  score: number;
  reasons: Reason[];
  /** Menu lines for this cut that fit the limits, this one included. */
  lines: number;
}

function judge(taste: Taste, cut: Cut, item: Served): { score: number; reasons: Reason[] } {
  const leans = traitsOf(cut, item).map((t) => leanOn(taste, t));
  let sum = 0;
  for (const kind of ["texture", "flavor", "preparation", "family", "extra"] as const) {
    const ofKind = leans.filter((l) => l.trait.startsWith(`${kind}:`));
    if (ofKind.length) sum += (WEIGHTS[kind] * ofKind.reduce((s, l) => s + l.value, 0)) / ofKind.length;
  }
  const fat = fatFit(taste, cut.fat);
  sum += WEIGHTS.fat * fat.value;

  // Raw is the normal state of sushi, so sharing it explains nothing unless it was asked for.
  const telling = leans.filter((l) => l.asked || (l.trait !== "preparation:raw" && l.value !== 0));
  const reasons: Reason[] = [];
  for (const lean of telling.sort((a, b) => Math.abs(b.value) - Math.abs(a.value))) {
    const against = lean.value < 0;
    const because = lean.asked ? [] : against ? lean.disliked : lean.loved;
    // Traits resting on the same cuts share a sentence. The kind of fish gets its own.
    const family = lean.trait.startsWith("family:");
    const same = reasons.find(
      (r) => !family && !r.traits[0].startsWith("family:") && r.against === against && r.because.join() === because.join(),
    );
    if (same) same.traits.push(lean.trait);
    else reasons.push({ against, traits: [lean.trait], because });
  }

  const target = taste.fat ?? (fat.like ? getCut(fat.like).fat : null);
  if (target !== null) {
    const because = fat.like ? [fat.like] : [];
    const gap = cut.fat - target;
    if (Math.abs(gap) < 1) reasons.push({ against: false, traits: [], because, fat: target > 2 ? "fatty" : "lean" });
    else if (Math.abs(gap) >= 2) reasons.push({ against: true, traits: [], because, fat: gap > 0 ? "fattier" : "leaner" });
  }
  reasons.sort((a, b) => Number(a.against) - Number(b.against));
  return { score: sum / TOTAL, reasons };
}

const rolled = ({ item }: Pick) => Number(item.style === "roll" || item.style === "handroll");

/** Suits better, then the fish itself before a roll with it, then a recent check, then the lower price. */
const compareLines = (a: Pick, b: Pick, today: string) => {
  if (Math.abs(a.score - b.score) > 1e-9) return b.score - a.score;
  const old = (p: Pick) => Number(isStale(p.item.lastVerified, today));
  return rolled(a) - rolled(b) || old(a) - old(b) || a.perPiece - b.perPiece;
};

export interface Limits {
  maxDistance: number | null;
  maxPiecePrice: number | null;
}

/**
 * Cuts that have not been rated yet, best match first, each with the menu line that
 * suits best. At most two of a family come before the others get a turn.
 */
export function recommend(
  { restaurants, items }: Catalog,
  taste: Taste,
  limits: Limits,
  today: string,
  count = 6,
): Pick[] {
  if (!hasTaste(taste)) return [];
  const places = new Map(restaurants.map((r) => [r.id, r]));
  const best = new Map<CutId, Pick>();
  for (const item of items) {
    const restaurant = places.get(item.restaurantId);
    const perPiece = pricePerPiece(item);
    if (!restaurant || taste.ratings[item.cut]) continue;
    if (limits.maxDistance !== null && restaurant.distanceMi > limits.maxDistance) continue;
    if (limits.maxPiecePrice !== null && perPiece > limits.maxPiecePrice) continue;
    const cut = getCut(item.cut);
    if (traitsOf(cut, item).some((t) => taste.never.includes(t))) continue;

    const pick: Pick = { item, restaurant, cut, perPiece, lines: 1, ...judge(taste, cut, item) };
    const other = best.get(cut.id);
    if (other) pick.lines = other.lines += 1;
    if (!other || compareLines(pick, other, today) < 0) best.set(cut.id, pick);
  }

  return shortlist([...best.values()], taste, count);
}

type Judged = { cut: Cut; score: number; reasons: Reason[]; perPiece: number | null };

function shortlist<T extends Judged>(judged: T[], taste: Taste, count: number): T[] {
  const price = (p: T) => p.perPiece ?? Number.MAX_VALUE;
  const ranked = judged
    // Being as fatty as something you love is not enough on its own, unless you asked for it.
    .filter((p) => p.score >= MIN_SCORE && p.reasons.some((r) => !r.against && (!r.fat || taste.fat !== null)))
    .sort((a, b) => b.score - a.score || price(a) - price(b));
  const first: T[] = [];
  const later: T[] = [];
  for (const pick of ranked) {
    const family = first.filter((p) => p.cut.family === pick.cut.family).length;
    (family < PER_FAMILY ? first : later).push(pick);
  }
  return [...first, ...later].slice(0, count);
}

export type OnMenus = components["schemas"]["CutOnMenus"];

export interface RealPick extends OnMenus {
  of: Cut;
  score: number;
  reasons: Reason[];
}

/** The same picks from real menus. Cuts that a menu leaves vague, such as plain tuna, are no advice. */
export function recommendReal(onMenus: OnMenus[], taste: Taste, count = 6): RealPick[] {
  if (!hasTaste(taste)) return [];
  const judged = onMenus.flatMap((entry) => {
    const cut = getCut(entry.cut);
    if (cut.unspecified || taste.ratings[entry.cut] || traitsOf(cut, entry.best.line).some((t) => taste.never.includes(t))) return [];
    return [{ entry, cut, perPiece: entry.perPiece ?? null, ...judge(taste, cut, entry.best.line) }];
  });
  return shortlist(judged, taste, count).map(({ entry, cut, score, reasons }) => ({ ...entry, of: cut, score, reasons }));
}

/** The request for picks: limits, and the words about how it is served that a menu line can settle. */
export function cutsPath(taste: Taste, limits: Limits, place: { near?: string | null; lat?: number; lng?: number } = {}): string {
  const words = (traits: Trait[]) => traits.filter((t) => /^(extra|preparation):/.test(t)).map(word).join(",");
  const query = new URLSearchParams();
  if (words(taste.wants)) query.set("wanted", words(taste.wants));
  if (words(taste.never)) query.set("without", words(taste.never));
  if (limits.maxPiecePrice !== null) query.set("pc", String(limits.maxPiecePrice));
  if (place.near) query.set("near", place.near);
  else if (place.lat !== undefined && place.lng !== undefined) {
    query.set("lat", place.lat.toFixed(3));
    query.set("lng", place.lng.toFixed(3));
  }
  if (limits.maxDistance !== null && (query.has("near") || query.has("lat"))) query.set("mi", String(limits.maxDistance));
  return `/places/cuts?${query}`;
}

export const listWords = (words: string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : (words[0] ?? "");

/** Families by the name people use for them. */
export const FAMILY_LABELS: Record<string, string> = {
  tuna: "tuna",
  salmon: "salmon",
  jack: "yellowtail and amberjack",
  silver: "mackerel",
  "white fish": "white fish",
  shellfish: "shellfish",
  roe: "fish roe",
  eel: "eel",
  beef: "beef",
  egg: "egg",
};

/** A cut's name inside a sentence. */
export const lower = (id: CutId) => {
  const { label } = getCut(id);
  return /^(Hokkaido|Japanese)/.test(label) ? label : label.toLowerCase();
};
export const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

/** A reason as a sentence that names what it rests on. */
export function explain({ against, traits, because, fat }: Reason): string {
  const cited = listWords(because.slice(0, 3).map(lower));
  if (fat) {
    if (fat === "fatty" || fat === "lean") return cited ? `As ${fat} as ${cited}` : `As ${fat} as you asked for`;
    return `${capitalize(fat)} than ${cited ? `the ${cited} you love` : "you asked for"}`;
  }
  const family = traits[0].startsWith("family:") ? FAMILY_LABELS[word(traits[0])] : null;
  if (family) {
    if (!cited) return `${capitalize(family)}, as you asked`;
    // Naming the fish twice, as in "Salmon again, like salmon belly", says nothing more.
    if (family.split(" ").some((name) => cited.split(" ").includes(name))) {
      if (against) return `The same family as the ${cited} you passed on`;
      return family.includes(" ") ? `The same family as ${cited}` : `${capitalize(family)} again`;
    }
    return against ? `${capitalize(family)}, like the ${cited} you passed on` : `${capitalize(family)} again, like ${cited}`;
  }
  const words = capitalize(listWords(traits.map((t) => (t.startsWith("extra:") ? `with ${word(t)}` : word(t)))));
  if (!cited) return `${words}, as you asked`;
  return against ? `${words}, like the ${cited} you passed on` : `${words}, like ${cited}`;
}

/** The strongest leanings, for a sentence about the person. */
export function strongest(taste: Taste, limit = 3): { likes: Trait[]; dislikes: Trait[] } {
  const all = [...new Set(cuts.flatMap((c) => traitsOf(c)))]
    .filter((t) => (t.startsWith("texture:") || t.startsWith("flavor:") || t.startsWith("preparation:")) && t !== "preparation:raw")
    .map((t) => leanOn(taste, t))
    .filter((l) => !taste.never.includes(l.trait));
  const pick = (sign: 1 | -1) =>
    all
      .filter((l) => l.value * sign > 0)
      .sort((a, b) => (b.value - a.value) * sign)
      .slice(0, limit)
      .map((l) => l.trait);
  return { likes: pick(1), dislikes: pick(-1) };
}
