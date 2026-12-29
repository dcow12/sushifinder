"use client";

import { useId, useRef } from "react";
import { Piece } from "@/components/art/piece";
import { getCut } from "@/lib/catalog";
import type { Finding } from "@/lib/omakase";
import type { Order } from "@/lib/order";
import type { CutId } from "@/lib/types";
import type { Grab } from "@/lib/use-grab";

/** The search field and the trays of fish it leaves. */
export function FishCase({
  typed,
  onType,
  found,
  order,
  held,
  onGrab,
  dropped,
  onAdd,
}: {
  typed: string;
  onType: (typed: string) => void;
  found: Finding;
  order: Order;
  held: CutId | null;
  onGrab: Grab<CutId>["start"];
  dropped: Grab<CutId>["dropped"];
  onAdd: (cut: CutId) => void;
}) {
  const id = useId();
  const trays = useRef<HTMLUListElement>(null);
  return (
    <section aria-label="Fish" className="fish-case">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (typed.trim() && found.cuts[0]) onAdd(found.cuts[0]);
        }}
      >
        <label htmlFor={id} className="sr-only">
          Search for a fish. Enter adds the first one
        </label>
        <input
          id={id}
          type="search"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={60}
          spellCheck={false}
          placeholder="Fatty tuna, uni, eel"
          value={typed}
          aria-describedby={`${id}-note`}
          onChange={(event) => {
            onType(event.target.value);
            trays.current?.scrollTo({ top: 0, left: 0 });
          }}
          className="field w-full text-lg"
        />
      </form>
      <p id={`${id}-note`} className="fish-note" aria-live="polite">
        {found.note}
      </p>
      {found.cuts.length > 0 && (
        <ul ref={trays} className="fish-trays on-dark" aria-label="Pick a fish">
          {found.cuts.map((cut) => {
            const { label } = getCut(cut);
            const pieces = order[cut] ?? 0;
            return (
              <li key={cut}>
                <button
                  type="button"
                  className="fish-tray"
                  data-held={held === cut || undefined}
                  aria-label={`Add ${label}${pieces ? `, ${pieces} on the plate` : ""}`}
                  onPointerDown={(event) => onGrab(cut, event)}
                  onClick={() => !dropped() && onAdd(cut)}
                >
                  <Piece cut={cut} className="fish-tray-art" />
                  <span className="min-w-0 wrap-anywhere">{label}</span>
                  {pieces > 0 && <span className="display tabular fish-tray-count">{pieces}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
