import type { components } from "./api-schema";

/** How a restaurant sells its sushi: all you can eat, by the piece, by the plate. */

type Schemas = components["schemas"];
export type Formats = Schemas["Formats"];
export type FormatClaim = Schemas["FormatClaim"];

const CHANNELS = { "dine-in": "dine-in only", takeout: "takeout only" } as const;

const sold = (claim: FormatClaim | null | undefined): claim is FormatClaim => claim?.state === "yes";
const limits = (claim: FormatClaim) => [claim.channel && CHANNELS[claim.channel], claim.when].filter(Boolean).join(", ");
const named = (name: string, claim: FormatClaim) => (limits(claim) ? `${name} (${limits(claim)})` : name);

export interface OrderingLine {
  /** What a page confirms, such as "AYCE (dine-in only) and by the piece". */
  confirmed: string | null;
  /** What it does not settle. Said out loud, so half an answer never reads as a whole one. */
  open: string | null;
  proof: FormatClaim | null;
}

/** One line for lists. Without research there is nothing to say, and this says so. */
export function ordering(formats: Formats | null | undefined): OrderingLine {
  const { ayce, byPiece, byPlate } = formats ?? {};
  const ways = [
    sold(ayce) && named("AYCE", ayce),
    sold(byPiece) && named("by the piece", byPiece),
    sold(byPlate) && named("by the plate", byPlate),
  ].filter((way): way is string => Boolean(way));
  if (!ways.length) return { confirmed: null, open: "How it sells sushi is not confirmed", proof: null };
  const text = ways.join(" and ");
  const open =
    ayce?.state === "suspended"
      ? "AYCE is paused for now"
      : ayce?.state === "no"
        ? "No AYCE"
        : byPlate
          ? null
          : !ayce
            ? "AYCE not confirmed"
            : !byPiece
              ? "By the piece not confirmed"
              : null;
  return {
    confirmed: text[0].toUpperCase() + text.slice(1),
    open,
    proof: [ayce, byPiece, byPlate].find(sold) ?? null,
  };
}

export interface OrderingFact {
  name: string;
  answer: string;
  claim: FormatClaim | null;
}

/** Every way of ordering with its answer, for the restaurant's own page. */
export function orderingFacts(formats: Formats | null | undefined): OrderingFact[] {
  const fact = (name: string, claim: FormatClaim | null | undefined): OrderingFact => ({
    name,
    claim: claim ?? null,
    answer: !claim
      ? "Not confirmed"
      : claim.state === "suspended"
        ? "Paused for now"
        : claim.state === "no"
          ? "No"
          : ["Yes", limits(claim)].filter(Boolean).join(", "),
  });
  const facts = [fact("All you can eat", formats?.ayce), fact("By the piece", formats?.byPiece)];
  return formats?.byPlate ? [fact("By the plate", formats.byPlate), ...facts.filter((f) => f.claim)] : facts;
}
