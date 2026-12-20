import { formatPriceShort } from "@/lib/format";
import type { components } from "@/lib/api-schema";

type Schemas = components["schemas"];

export type ImportDetail = Schemas["ImportDetail"];
export type ImportSummary = Schemas["ImportSummary"];
export type DraftItem = Required<Schemas["DraftItem"]>;
export type Started = Schemas["Started"];
export type Saved = Schemas["Saved"];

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
  price: draft.price === null ? "" : formatPriceShort(draft.price).slice(1),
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
