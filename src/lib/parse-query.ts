import { cuts, groups } from "./catalog";
import type { CutId, Filters, Sort, Style } from "./types";

/**
 * Deterministic query reader. It pulls distances, prices, styles and AYCE
 * words out of a sentence, then looks the remaining words up in the craving
 * map (data/ontology.json). Nothing here is learned or guessed.
 */

export interface CravingTerm {
  /** The words the visitor typed. */
  text: string;
  /** What the craving map calls it. */
  label: string;
  cuts: CutId[];
  related: CutId[];
  qualifier: boolean;
  note: string;
}

export interface ParsedQuery {
  terms: CravingTerm[];
  /** Cuts that answer the craving directly. */
  cuts: CutId[];
  /** Close cousins, ranked below direct matches. */
  related: CutId[];
  filters: Partial<Filters>;
  /** Words that matched nothing, so the UI can say so. */
  unknown: string[];
}

const NUMBER = String.raw`(\d+(?:\.\d+)?)`;
const CAP = String.raw`(?:under|below|less than|up to|at most|max(?:imum)?|within|no more than|cheaper than)`;

const AYCE_WORDS = /\b(?:ayce|all you can eat|unlimited|bottomless|endless|buffet)\b/;
const ALACARTE_WORDS = /\b(?:a la carte|by the piece|per piece)\b/;

const STYLE_WORDS: [RegExp, Style][] = [
  [/\b(?:hand ?rolls?|temaki)\b/, "handroll"],
  [/\b(?:rolls?|maki|makimono)\b/, "roll"],
  [/\bsashimi\b/, "sashimi"],
  [/\b(?:nigiri|gunkan)\b/, "nigiri"],
];

const SORT_WORDS: [RegExp, Sort][] = [
  [/\b(?:cheap(?:est)?|lowest price|best price|best value|affordable)\b/, "price"],
  [/\b(?:near(?:est|by)?|closest|close by|near me|around me)\b/, "distance"],
  [/\b(?:recently verified|most recent|freshest menu)\b/, "verified"],
];

const FILLER = new Set(
  `a an and any are around at available best can craving cravings do eat eating feel find for from fresh get give
  good great have i in is it like looking me menu menus my near need of on one or per piece pieces place places
  please restaurant restaurants sell sells serve serves serving show some something spot spots sushi that the there
  thing to want we what where which who with would person pp each`.split(/\s+/),
);

export function normalize(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/all-you-can-eat/g, "all you can eat")
    .replace(/[^a-z0-9$.\s-]/g, " ")
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface IndexedTerm extends Omit<CravingTerm, "text"> {
  alias: string;
}

const termIndex: IndexedTerm[] = [
  ...groups.flatMap((g) =>
    g.aliases.map((alias) => ({
      alias: normalize(alias),
      label: g.label,
      cuts: g.cuts,
      related: g.related,
      qualifier: g.qualifier ?? false,
      note: g.note,
    })),
  ),
  ...cuts.flatMap((c) =>
    c.aliases.map((alias) => ({
      alias: normalize(alias),
      label: c.label,
      cuts: [c.id],
      related: c.related,
      qualifier: false,
      note: c.note,
    })),
  ),
].sort((a, b) => b.alias.length - a.alias.length);

const unique = <T,>(values: T[]) => [...new Set(values)];

export function parseQuery(input: string): ParsedQuery {
  let text = ` ${normalize(input)} `;
  const filters: Partial<Filters> = {};

  const take = (pattern: RegExp): RegExpMatchArray | null => {
    const match = text.match(pattern);
    if (match) text = text.replace(pattern, " ");
    return match;
  };

  const distance = take(
    new RegExp(String.raw`\b(?:${CAP}\s+)?${NUMBER}\s*(?:mi|mile|miles)\b(?:\s+(?:away|radius|or less))?`),
  );
  if (distance) filters.maxDistance = Number(distance[1]);

  const isAyce = AYCE_WORDS.test(text);
  if (isAyce) {
    filters.mode = "ayce";
    text = text.replace(new RegExp(AYCE_WORDS, "g"), " ");
  } else if (take(ALACARTE_WORDS)) {
    filters.mode = "alacarte";
  }

  const price =
    take(new RegExp(String.raw`\b(?:for\s+)?${CAP}\s+\$\s*${NUMBER}`)) ??
    take(new RegExp(String.raw`\$\s*${NUMBER}(?:\s+(?:or less|max|and under))?`)) ??
    take(new RegExp(String.raw`\b(?:for\s+)?(?:${CAP}\s+)?${NUMBER}\s*(?:dollars|bucks|usd)\b`)) ??
    take(new RegExp(String.raw`\b(?:for\s+)?${CAP}\s+${NUMBER}\b`));
  if (price) {
    // A dollar cap means the package price when the sentence is about AYCE,
    // and the price of one piece otherwise.
    if (isAyce) filters.maxAycePrice = Number(price[1]);
    else filters.maxPiecePrice = Number(price[1]);
  }

  for (const [pattern, style] of STYLE_WORDS) {
    if (take(pattern)) {
      filters.style = style;
      break;
    }
  }
  for (const [pattern, sort] of SORT_WORDS) {
    if (take(pattern)) {
      filters.sort = sort;
      break;
    }
  }

  const terms: CravingTerm[] = [];
  for (const entry of termIndex) {
    const at = text.indexOf(` ${entry.alias} `);
    if (at === -1) continue;
    text = `${text.slice(0, at)} | ${text.slice(at + entry.alias.length + 2)}`;
    terms.push({
      text: entry.alias,
      label: entry.label,
      cuts: entry.cuts,
      related: entry.related,
      qualifier: entry.qualifier,
      note: entry.note,
    });
  }

  const plain = terms.filter((t) => !t.qualifier);
  const qualifiers = terms.filter((t) => t.qualifier);

  let direct = unique((plain.length ? plain : qualifiers).flatMap((t) => t.cuts));
  if (plain.length) {
    for (const q of qualifiers) {
      const narrowed = direct.filter((id) => q.cuts.includes(id));
      direct = narrowed.length ? narrowed : unique([...direct, ...q.cuts]);
    }
  }
  const related = unique(terms.flatMap((t) => t.related)).filter((id) => !direct.includes(id));

  const unknown = unique(
    text.split(/[\s|]+/).filter((word) => word && !FILLER.has(word) && !/^[$\d.]+$/.test(word)),
  );

  return { terms, cuts: direct, related, filters, unknown };
}
