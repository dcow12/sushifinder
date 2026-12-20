import type { components } from "@/lib/api-schema";
import { cuts } from "@/lib/catalog";
import { plural } from "@/lib/format";

type Schemas = components["schemas"];

export type ImportDetail = Schemas["ImportDetail"];
export type ImportSummary = Schemas["ImportSummary"];
export type DraftItem = Required<Schemas["DraftItem"]>;
export type DraftTier = Required<Schemas["DraftTier"]>;
export type Started = Schemas["Started"];
export type Saved = Schemas["Saved"];

export const CUTS_BY_LABEL = [...cuts].sort((a, b) => a.label.localeCompare(b.label));

/** "9 lines and 2 packages", without the part there is none of. */
export const countOf = (lines: number, packages: number) =>
  [(lines > 0 || packages === 0) && plural(lines, "line"), packages > 0 && plural(packages, "package")]
    .filter(Boolean)
    .join(" and ");

/** A draft line as it is being reviewed. Numbers stay text while they are typed. */
export interface Row {
  /** The draft line, or null for one added by hand. */
  draft: DraftItem | null;
  key: string;
  keep: boolean;
  name: string;
  cut: string;
  style: DraftItem["style"];
  price: string;
  pieces: string;
  preparation: string;
  ingredients: string;
  seasonal: boolean;
}

export const toRow = (draft: DraftItem): Row => ({
  draft,
  key: draft.id,
  keep: draft.keep,
  name: draft.name,
  cut: draft.cut ?? "",
  style: draft.style,
  price: draft.price === null ? "" : draft.price.toFixed(2),
  pieces: draft.pieces.toString(),
  preparation: draft.preparation ?? "",
  ingredients: draft.ingredients.join(", "),
  seasonal: draft.seasonal,
});

export const emptyRow = (key: string): Row => ({
  draft: null,
  key,
  keep: true,
  name: "",
  cut: "",
  style: "nigiri",
  price: "",
  pieces: "1",
  preparation: "",
  ingredients: "",
  seasonal: false,
});

const number = (text: string) => Number(text.trim().replace(",", "."));

/** What still has to be filled in before this line can be saved. */
export function missing(row: Row): string[] {
  const price = number(row.price);
  const pieces = number(row.pieces);
  return [
    ...(row.name.trim() ? [] : ["a name"]),
    ...(row.cut ? [] : ["a cut"]),
    ...(price > 0 && price <= 1000 ? [] : ["a price"]),
    ...(Number.isInteger(pieces) && pieces > 0 && pieces <= 50 ? [] : ["a piece count"]),
  ];
}

export const toPayload = (row: Row) => ({
  draftId: row.draft?.id ?? null,
  name: row.name.trim(),
  cut: row.cut,
  style: row.style,
  price: number(row.price),
  pieces: number(row.pieces),
  preparation: row.preparation.trim() || null,
  ingredients: row.ingredients
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean),
  seasonal: row.seasonal,
});

/** An all-you-can-eat package under review. */
export interface PackageRow {
  draft: DraftTier;
  key: string;
  keep: boolean;
  name: string;
  price: string;
  minutes: string;
  /** For each cut: "" for unlimited, a number of pieces, or "out". */
  cuts: { cut: string; allowance: string }[];
}

export const toPackageRow = (draft: DraftTier): PackageRow => ({
  draft,
  key: draft.id,
  keep: draft.keep,
  name: draft.name,
  price: draft.price === null ? "" : draft.price.toFixed(2),
  minutes: draft.minutes?.toString() ?? "",
  cuts: [
    ...draft.includes.map(({ cut, limit }) => ({ cut, allowance: limit?.toString() ?? "" })),
    ...draft.excludes.map((cut) => ({ cut, allowance: "out" })),
  ],
});

export function missingInPackage(row: PackageRow): string[] {
  const price = number(row.price);
  const minutes = number(row.minutes || "1");
  return [
    ...(row.name.trim() ? [] : ["a name"]),
    ...(price > 0 && price <= 1000 ? [] : ["a price"]),
    ...(Number.isInteger(minutes) && minutes > 0 && minutes <= 600 ? [] : ["a time limit in minutes, or none"]),
    ...(row.cuts.some((c) => c.allowance !== "out") ? [] : ["at least one cut"]),
  ];
}

export const toPackagePayload = (row: PackageRow) => ({
  draftId: row.draft.id,
  name: row.name.trim(),
  price: number(row.price),
  minutes: row.minutes.trim() ? number(row.minutes) : null,
  includes: row.cuts
    .filter((c) => c.allowance !== "out")
    .map(({ cut, allowance }) => ({ cut, limit: allowance ? Number(allowance) : null })),
  excludes: row.cuts.filter((c) => c.allowance === "out").map((c) => c.cut),
});

/** Where a line or package stands in the source, and what it says there. */
export interface Spot {
  key: string;
  keep: boolean;
  source: string;
  box?: readonly number[] | null;
  drop: number;
}

export const toSpot = ({ key, keep, draft }: { key: string; keep: boolean; draft: DraftItem | DraftTier }): Spot => ({
  key,
  keep,
  source: draft.source,
  box: draft.box,
  drop: draft.drop,
});
