import { absentNames, cuts, groups, japaneseNames } from "./catalog";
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
  unlimited?: boolean;
  terms: CravingTerm[];
  /** Cuts that answer the craving directly. */
  cuts: CutId[];
  /** Close cousins, ranked below direct matches. */
  related: CutId[];
  /** Cuts named after "no", "without", "allergic to" and the like. */
  excluded: CutId[];
  /** Names the map knows but no menu lists, such as crab. */
  absent: string[];
  filters: Partial<Filters>;
  /** Words that matched nothing, so the UI can say so. */
  unknown: string[];
  /** Typing mistakes that were read as a name on the map. */
  corrected: { typed: string; name: string }[];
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
  `a allergy an and any are around at available best but can craving cravings do eat eating feel find for from fresh get give
  good great have i m in is it like looking me menu menus my near need of on one or per piece pieces place places
  please restaurant restaurants sell sells serve serves serving show some something spot spots sushi that the there
  thing to want we what where which who with would person pp each`.split(/\s+/),
);

const ONES = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const SPELLED = new RegExp(
  String.raw`\b(?:(${TENS.join("|")})(?:[\s-]+(${ONES.slice(0, 9).join("|")}))?|(${ONES.join("|")}))(?=\s+(?:mi|miles?|dollars|bucks)\b)`,
  "g",
);
const spelled = (_: string, tens?: string, unit?: string, small?: string) =>
  String(small ? ONES.indexOf(small) + 1 : (TENS.indexOf(tens!) + 2) * 10 + (unit ? ONES.indexOf(unit) + 1 : 0));

/** Write out numbers the way people type them into a search, not a menu. */
const readNumbers = (input: string) =>
  input
    .toLowerCase()
    .replace(SPELLED, spelled)
    // "$4-6" and "between $4 and $6" both become "$4 to 6".
    .replace(/\bbetween\s+(\$?\s*\d+(?:\.\d+)?)\s+and\s+\$?\s*(?=\d)/g, "$1 to ")
    .replace(/(\d)\s*(?:[-\u2013\u2014]|\bto\b)\s*\$?\s*(?=\d)/g, "$1 to ");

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

/** Ends just before a name that should be left out. */
const NEGATION =
  /(?:^|\s)(?:no|not|without|except(?: for)?|minus|avoid(?:ing)?|hates?|dislikes?|nothing with|anything but|allerg(?:ic|y) to|scared of|(?:i m )?not into|(?:do not|don t|dont|can t|cant|cannot) (?:eat|like|want|have))(?: any| the| raw| eating)? $/;

const unique = <T,>(values: T[]) => [...new Set(values)];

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
  ...absentNames.flatMap((a) =>
    a.aliases.map((alias) => ({
      alias: normalize(alias),
      label: a.label,
      cuts: [],
      related: a.related,
      qualifier: false,
      note: "",
    })),
  ),
].sort((a, b) => b.alias.length - a.alias.length);

/**
 * Words close to a name but meant as themselves, and names that sit too close
 * to ordinary words to be guessed at.
 */
const NOT_TYPOS = new Set(
  "flute founder founders madam saloon salon shake snapped squad swallows torso venerable".split(" "),
);
const SPELLINGS = unique([
  ...termIndex.map((t) => t.alias).filter((a) => /^[a-z]{5,}$/.test(a) && !NOT_TYPOS.has(a)),
  ...["toro", "tuna", "nigiri", "sashimi", "temaki", "gunkan"],
]).sort();

/** Letters added, dropped, changed or swapped to get from one word to the other. */
export function editDistance(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + change);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
    }
    rows.push(row);
  }
  return rows[a.length][b.length];
}

/** The name a mistyped word stands for: same first letter, one slip, or two in a long word. */
function spellingOf(word: string): string | null {
  if (word.length < 5 || FILLER.has(word) || NOT_TYPOS.has(word) || SPELLINGS.includes(word)) return null;
  let best: string | null = null;
  let distance = word.length >= 8 ? 2 : 1;
  for (const name of SPELLINGS) {
    if (name[0] !== word[0] || Math.abs(name.length - word.length) > distance) continue;
    const d = editDistance(word, name);
    if (d < distance || (d === distance && best === null)) {
      best = name;
      distance = d;
    }
  }
  return best;
}

/** Writes Japanese names in Latin letters, and lists the words that stay unreadable. */
function romanize(input: string): { latin: string; unreadable: string[] } {
  let latin = input.normalize("NFKC");
  for (const [name, reading] of japaneseNames) latin = latin.replaceAll(name, ` ${reading} `);
  const left = (latin.match(/\p{L}+/gu) ?? []).filter((word) => !normalize(word));
  // One or two hiragana are grammar, like the "no" in "toro no nigiri".
  return { latin, unreadable: left.filter((word) => !/^(?:[\u3041-\u309f]{1,2}|以下|以内)$/.test(word)) };
}

export function parseQuery(input: string): ParsedQuery {
  const { latin, unreadable } = romanize(input);
  const corrected: ParsedQuery["corrected"] = [];
  const words = normalize(readNumbers(latin)).split(" ").map((word) => {
    const name = spellingOf(word);
    if (name) corrected.push({ typed: word, name });
    return name ?? word;
  });
  let text = ` ${words.join(" ")} `;
  const filters: Partial<Filters> = {};

  const take = (pattern: RegExp): RegExpMatchArray | null => {
    const match = text.match(pattern);
    if (match) text = text.replace(pattern, " ");
    return match;
  };

  const distance = take(
    new RegExp(String.raw`\b(?:${CAP}\s+)?(?:\d+(?:\.\d+)?\s+to\s+)?${NUMBER}\s*(?:mi|mile|miles)\b(?:\s+(?:away|radius|or less))?`),
  );
  if (distance) filters.maxDistance = Number(distance[1]);

  const unlimited = /\b(?:unlimited|bottomless|endless)\b(?!\s+(?:time|minutes|hours)\b)/.test(text);
  const isAyce = AYCE_WORDS.test(text);
  if (isAyce) {
    filters.mode = "ayce";
    text = text.replace(new RegExp(AYCE_WORDS, "g"), " ");
  } else if (take(ALACARTE_WORDS)) {
    filters.mode = "alacarte";
  }

  // "2 for $17" is a price for two, so one piece is half of it.
  const order = isAyce
    ? null
    : take(new RegExp(String.raw`\b${NUMBER}\s+(?:(?:pieces?|pcs?)\s+)?for\s+(?:${CAP}\s+)?\$\s*${NUMBER}`));
  if (order && Number(order[1]) > 0) filters.maxPiecePrice = Math.round((Number(order[2]) / Number(order[1])) * 100) / 100;

  const price =
    order ??
    take(new RegExp(String.raw`(?:\b${CAP}\s+)?\$\s*\d+(?:\.\d+)?\s+to\s+${NUMBER}(?:\s*(?:dollars|bucks|usd)\b)?`)) ??
    take(new RegExp(String.raw`\b(?:for\s+)?${CAP}\s+\$\s*${NUMBER}`)) ??
    take(new RegExp(String.raw`\$\s*${NUMBER}(?:\s+(?:or less|max|and under))?`)) ??
    take(new RegExp(String.raw`\b(?:for\s+)?(?:${CAP}\s+)?${NUMBER}\s*(?:dollars|bucks|usd)\b`)) ??
    take(new RegExp(String.raw`\b(?:for\s+)?${CAP}\s+${NUMBER}\b`));
  if (price && !order) {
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

  // Longest names first. Each one is blanked out in place, so positions hold.
  const found: { entry: IndexedTerm; start: number; end: number }[] = [];
  for (const entry of termIndex) {
    const at = text.indexOf(` ${entry.alias} `);
    if (at === -1) continue;
    const start = at + 1;
    const end = start + entry.alias.length;
    text = text.slice(0, start) + "|".repeat(entry.alias.length) + text.slice(end);
    found.push({ entry, start, end });
  }
  found.sort((a, b) => a.start - b.start);

  const terms: CravingTerm[] = [];
  const excluded: CutId[] = [];
  let previous = { end: 0, negated: false };
  for (const { entry, start, end } of found) {
    const before = text.slice(previous.end, start);
    const negation = before.match(NEGATION);
    const negated = negation !== null || (previous.negated && /^\s+(?:or|nor)\s+$/.test(before));
    if (negated) {
      excluded.push(...entry.cuts);
      if (negation) {
        const from = start - negation[0].length;
        text = text.slice(0, from) + " ".repeat(negation[0].length) + text.slice(start);
      }
    } else {
      const { alias, ...term } = entry;
      terms.push({ text: alias, ...term });
    }
    previous = { end, negated };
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
  const out = new Set(excluded);
  direct = direct.filter((id) => !out.has(id));
  const related = unique(terms.flatMap((t) => t.related)).filter((id) => !direct.includes(id) && !out.has(id));
  const absent = terms.filter((t) => t.cuts.length === 0).map((t) => t.label);

  const unknown = unique([
    ...text.split(/[\s|]+/).filter((word) => word && !FILLER.has(word) && !/^[$\d.]+$/.test(word)),
    ...unreadable,
  ]);

  return { unlimited, terms, cuts: direct, related, excluded: unique(excluded), absent, filters, unknown, corrected };
}
