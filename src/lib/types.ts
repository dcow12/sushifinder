export type Style = "nigiri" | "sashimi" | "roll" | "handroll";

export type CutId = string;

/** Which drawing the Nigiri component uses for a cut. */
export type Neta =
  | "otoro" | "chutoro" | "akami" | "negitoro" | "albacore" | "salmon" | "hamachi"
  | "uni" | "ikura" | "hotate" | "amaebi" | "ebi" | "unagi" | "saba" | "whitefish"
  | "kinmedai" | "nodoguro" | "wagyu" | "tamago" | "tako" | "ika" | "kani";

export interface Season {
  /** Calendar months, 1 to 12. */
  months: number[];
  note: string;
}

export interface Cut {
  id: CutId;
  label: string;
  species: string;
  family: string;
  neta: Neta;
  aliases: string[];
  /** 0 (lean) to 5 (fattiest). */
  fat: number;
  texture: string[];
  flavor: string[];
  preparation: string;
  ingredients: string[];
  note: string;
  /** What it looks like on the plate. */
  look: string;
  season?: Season | null;
  rare?: boolean;
  /** Stands for a menu that says only "tuna" or "toro". */
  unspecified?: boolean;
  related: CutId[];
}

export interface CutGroup {
  id: string;
  label: string;
  aliases: string[];
  cuts: CutId[];
  related: CutId[];
  note: string;
  /** The cut a menu means when it gives only the name of the group. */
  plain?: CutId | null;
  /** Qualifiers narrow the other words: "bluefin" in "bluefin fatty tuna". */
  qualifier?: boolean;
}

/** A name people ask for that no sample menu lists. */
export interface AbsentName {
  id: string;
  label: string;
  aliases: string[];
  related: CutId[];
}

/** Where an imported menu came from. */
export interface MenuSource {
  kind: "photo" | "page" | "text";
  label: string;
  url?: string | null;
}

export interface Restaurant {
  id: string;
  name: string;
  kind: string;
  lat: number;
  lng: number;
  /** Derived from the sample origin, rounded to a tenth of a mile. */
  distanceMi: number;
  /** Missing for the bundled samples. */
  source?: MenuSource | null;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  cut: CutId;
  name: string;
  style: Style;
  /** Price of the whole order as printed on the menu. */
  price: number;
  /** Pieces in that order. */
  pieces: number;
  menuText: string;
  lastVerified: string;
  seasonal?: boolean;
  /** Only when the menu says so. The cut has its usual preparation. */
  preparation?: string | null;
  ingredients?: string[];
}

export interface TierInclusion {
  cut: CutId;
  /** Pieces allowed per person. Unlimited when absent. */
  limit?: number | null;
}

/** House rules that change whether a package is worth it. */
export interface TierRules {
  days?: "weekend" | "weekday" | null;
  /** Charged for every piece left on the plate. */
  leftoverFee?: number | null;
  /** Everyone at the table has to order it. */
  wholeTable?: boolean | null;
}

export interface Catalog {
  restaurants: Restaurant[];
  items: MenuItem[];
  ayceTiers: AyceTier[];
}

export interface AyceTier {
  id: string;
  restaurantId: string;
  name: string;
  /** Flat price per person. */
  price: number;
  /** Null when the menu gives no time limit. */
  timeLimitMinutes: number | null;
  includes: TierInclusion[];
  excludes: CutId[];
  rules: TierRules;
  styles: Style[];
  menuText: string;
  lastVerified: string;
}

export type Mode = "any" | "alacarte" | "ayce";
export type Sort = "match" | "price" | "distance" | "verified";

export interface Filters {
  maxDistance: number | null;
  /** Cap on one à la carte piece. Never applied to AYCE. */
  maxPiecePrice: number | null;
  /** Cap on the flat AYCE price per person. Never applied to à la carte. */
  maxAycePrice: number | null;
  mode: Mode;
  style: Style | null;
  sort: Sort;
}
