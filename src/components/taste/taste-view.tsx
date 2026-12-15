"use client";

import { useState } from "react";
import { FAMILY_LABELS, hasTaste, listWords, NO_TASTE, strongest, word, type Limits, type Taste } from "@/lib/taste";
import { setTaste, useTaste } from "@/lib/use-taste";
import { Belt } from "./belt";
import { Picks } from "./picks";
import { Traits } from "./traits";

const STARTS: { label: string; taste: Partial<Taste> }[] = [
  { label: "Fatty and melting", taste: { fat: 5, wants: ["texture:melting", "flavor:rich"] } },
  { label: "Light and clean", taste: { fat: 1, wants: ["flavor:clean"] } },
  { label: "Sweet and smoky", taste: { wants: ["flavor:sweet", "flavor:smoky"] } },
];

/** The profile in one sentence, or null when there is nothing to say yet. */
function describe(taste: Taste): string | null {
  const { likes, dislikes } = strongest(taste);
  const ruledOut = taste.never.map((t) => (t.startsWith("family:") ? FAMILY_LABELS[word(t)] : word(t)));
  const parts = [
    likes.length && `You like it ${listWords(likes.map(word))}`,
    dislikes.length && `${likes.length ? "less so" : "You care less for"} ${listWords(dislikes.map(word))}`,
    ruledOut.length && `${likes.length || dislikes.length ? "never" : "Never"} ${listWords(ruledOut)}`,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

export function TasteView() {
  const taste = useTaste();
  const [limits, setLimits] = useState<Limits>({ maxDistance: null, maxPiecePrice: null });
  const sentence = describe(taste);
  const touched = sentence !== null || taste.fat !== null;

  return (
    <>
      <div className="wrap pt-10 md:pt-16">
        <h1 className="display text-[clamp(3.5rem,11.5vw,11rem)]">What do you love?</h1>
        <p className="quiet mt-6 min-h-[2.4em] max-w-[34ch] text-[clamp(1.375rem,2.4vw,2rem)]!" aria-live="polite">
          {sentence ?? "Take a plate you love, pass on one you don’t. Two or three are enough to start."}
        </p>
      </div>

      <Belt taste={taste} />

      <div className="wrap pb-28">
        {!hasTaste(taste) && (
          <div className="mt-8 flex flex-wrap items-center gap-2">
            <p className="mr-2 text-lg font-light">Or start from a mood:</p>
            {STARTS.map((start) => (
              <button
                key={start.label}
                type="button"
                className="chip min-h-11"
                onClick={() => setTaste({ ...taste, ...start.taste })}
              >
                {start.label}
              </button>
            ))}
          </div>
        )}
        <Picks taste={taste} limits={limits} onLimits={setLimits} />
        <Traits taste={taste} />
        <p className="mt-12 max-w-[60ch] text-muted">
          Kept in this browser only.{" "}
          {touched && (
            <button type="button" className="link text-soy" onClick={() => setTaste(NO_TASTE)}>
              Forget everything
            </button>
          )}
        </p>
      </div>
    </>
  );
}
