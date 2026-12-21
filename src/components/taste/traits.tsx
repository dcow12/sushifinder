"use client";

import { useRef } from "react";
import { cuts } from "@/lib/catalog";
import type { components } from "@/lib/api-schema";
import { cutsPath, FAMILY_LABELS, NO_TASTE, leanOn, ratedAs, word, type Taste, type Trait, type TraitKind } from "@/lib/taste";
import { useApi } from "@/lib/use-api";
import { setTaste } from "@/lib/use-taste";

const unique = (words: string[]) => [...new Set(words)].sort();
const of = (kind: TraitKind, words: string[]) => unique(words).map((w): Trait => `${kind}:${w}`);

const TEXTURES = of("texture", cuts.flatMap((c) => c.texture));
const FLAVORS = of("flavor", cuts.flatMap((c) => c.flavor));
const PREPARATIONS = of("preparation", cuts.map((c) => c.preparation));
const FAMILIES = of("family", cuts.map((c) => c.family));

const FATTINESS = ["as lean as squid", "as lean as akami", "like amberjack", "like salmon", "like chutoro", "like otoro"];

export function Traits({ taste }: { taste: Taste }) {
  const { data } = useApi<components["schemas"]["CutsOnMenus"]>(cutsPath(NO_TASTE, { maxDistance: null, maxPiecePrice: null }));
  // What was asked for stays in view, also when menus stop using it.
  const chosen = [...taste.wants, ...taste.never].filter((t) => t.startsWith("extra:")).map(word);
  const extras = of("extra", [...(data?.extras ?? []), ...chosen]);
  const loved = ratedAs(taste, "love").map((id) => cuts.find((c) => c.id === id)!.fat);
  const guess = loved.length ? Math.round(loved.reduce((a, b) => a + b, 0) / loved.length) : 3;
  const fat = taste.fat ?? guess;
  const slider = useRef<HTMLInputElement>(null);

  return (
    <section className="mt-24 md:mt-32" aria-labelledby="traits">
      <h2 id="traits" className="display text-section">
        Fine-tune it
      </h2>
      <p className="mt-5 max-w-[52ch] text-lg font-light">
        Shaded words come from your plates. Press one to ask for more of it, press again to rule it out, and once more
        to let go.
      </p>

      <div className="mt-8 border-t border-soy">
        <Row label="Fattiness">
          <div className="max-w-md">
            <input
              ref={slider}
              type="range"
              min={0}
              max={5}
              step={1}
              value={fat}
              aria-label="Fattiness"
              aria-valuetext={taste.fat === null ? "Going by your plates" : FATTINESS[fat]}
              className={`range ${taste.fat === null ? "opacity-50" : ""}`}
              style={{ "--at": `${(fat / 5) * 100}%` } as React.CSSProperties}
              onChange={(event) => setTaste({ ...taste, fat: Number(event.target.value) })}
            />
            <p className="mt-1 flex min-h-7 justify-between gap-4">
              <span>{taste.fat === null ? "Going by your plates" : FATTINESS[fat]}</span>
              {taste.fat !== null && (
                <button type="button" className="link text-muted" onClick={() => {
                  slider.current?.focus();
                  setTaste({ ...taste, fat: null });
                }}>
                  Go by my plates
                </button>
              )}
            </p>
          </div>
        </Row>
        <TraitRow label="Texture" traits={TEXTURES} taste={taste} />
        <TraitRow label="Flavor" traits={FLAVORS} taste={taste} />
        <TraitRow label="Preparation" traits={PREPARATIONS} taste={taste} />
        <TraitRow label="Main ingredient" traits={FAMILIES} taste={taste} />
        <TraitRow label="Served with" traits={extras} taste={taste} />
      </div>
      <p className="mt-5 max-w-[60ch] text-muted">
        Ruling something out hides what the menu mentions. A menu can leave things out, so tell the restaurant about any
        allergy.
      </p>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="grid gap-3 border-b border-line py-6 md:grid-cols-[14rem_1fr] md:gap-8">
      <p className="text-xl font-light">{label}</p>
      {children}
    </div>
  );
}

const STATES = { want: "wanted", never: "ruled out", up: "liked, from your plates", down: "less liked, from your plates", none: "" };

function TraitRow({ label, traits, taste }: { label: string; traits: Trait[]; taste: Taste }) {
  if (!traits.length) return null;
  return (
    <Row label={label}>
      <div className="flex flex-wrap gap-2">
        {traits.map((trait) => {
          const lean = leanOn(taste, trait).value;
          const state = taste.never.includes(trait)
            ? "never"
            : taste.wants.includes(trait)
              ? "want"
              : lean > 0
                ? "up"
                : lean < 0
                  ? "down"
                  : "none";
          const name = trait.startsWith("family:") ? FAMILY_LABELS[word(trait)] : word(trait);
          return (
            <button
              key={trait}
              type="button"
              className="chip trait min-h-11"
              data-state={state}
              aria-label={STATES[state] ? `${name}, ${STATES[state]}` : name}
              onClick={() => setTaste(next(taste, trait, state))}
            >
              {name}
            </button>
          );
        })}
      </div>
    </Row>
  );
}

/** Nothing, then wanted, then ruled out, then nothing again. */
function next(taste: Taste, trait: Trait, state: keyof typeof STATES): Taste {
  const wants = taste.wants.filter((t) => t !== trait);
  const never = taste.never.filter((t) => t !== trait);
  if (state === "want") never.push(trait);
  else if (state !== "never") wants.push(trait);
  return { ...taste, wants, never };
}
