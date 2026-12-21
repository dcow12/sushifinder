/** Counts the last import measured. The service passes the file on as it is. */
export interface CoverageArea {
  state: string;
  name?: string;
  city?: string;
  sushi: number;
  japanese: number;
}

export interface Coverage {
  asOf: string;
  definitions: Record<string, string>;
  totals: { sushi: number; japanese: number; unsure: number; closed: number };
  states: (CoverageArea & { name: string; counties: number; countiesWithNone: number })[];
  counties: (CoverageArea & { name: string; geoid: string })[];
  cities: (CoverageArea & { city: string })[];
  overlap: { openstreetmap: number; overture: number; both: number; estimatedTotal: number; note: string };
  leftOut: Record<string, number>;
  knownGaps: string[];
}

export type AreaKind = "counties" | "cities";

/** Areas of one state, or all, that carry these letters. Most sushi first. */
export function areas(coverage: Coverage, kind: AreaKind, state: string, text: string): (CoverageArea & { name: string })[] {
  const wanted = text.trim().toLowerCase();
  return coverage[kind]
    .map((area) => ({ ...area, name: "city" in area && kind === "cities" ? area.city! : area.name! }))
    .filter((area) => (!state || area.state === state) && area.name.toLowerCase().includes(wanted))
    .sort((a, b) => b.sushi - a.sushi || a.name.localeCompare(b.name));
}
