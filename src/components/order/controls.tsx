"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Nigiri } from "@/components/art/nigiri";
import { cuts, getCut } from "@/lib/catalog";
import { COMMON, MOST_CUTS, MOST_PIECES, type Order } from "@/lib/order";
import { toast, undoable } from "@/lib/toast";
import type { CutId } from "@/lib/types";

/** The fish on an order, with their counts, and the way to add another. */
export function OrderEditor({ order, onChange }: { order: Order; onChange: (order: Order) => void }) {
  const chosen = Object.keys(order).filter((cut) => order[cut as CutId]) as CutId[];
  const others = [...COMMON.filter((cut) => !order[cut]), ...cuts.map((c) => c.id).filter((cut) => !order[cut] && !COMMON.includes(cut))];

  // Buttons that add, take off or clear a cut go away when pressed, and focus would go with them.
  // It moves to the new row's + button, or to the heading of the order, once the address has changed.
  const heading = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef<CutId | "heading" | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    const element = target === "heading" ? heading.current : document.getElementById(`order-more-${target}`);
    if (target !== "heading" && !element) return;
    focusNext.current = null;
    element?.focus({ preventScroll: true });
  });
  const set = (cut: CutId, pieces: number) => onChange({ ...order, [cut]: Math.max(0, Math.min(MOST_PIECES, pieces)) });
  const add = (cut: CutId) => {
    focusNext.current = cut;
    set(cut, 2);
  };
  const change = (cut: CutId, pieces: number) => {
    if (pieces <= 0) focusNext.current = "heading";
    set(cut, pieces);
  };

  return (
    <>
      <div className="flex items-baseline justify-between gap-4 border-b border-soy pb-3">
        <h2 ref={heading} id="yours" tabIndex={-1} className="text-xl font-light outline-none">
          Your order
        </h2>
        {chosen.length > 0 && (
          <button
            type="button"
            className="link min-h-8 text-muted"
            onClick={() => {
              focusNext.current = "heading";
              onChange({});
              undoable("Cleared your order", () => onChange(order));
            }}
          >
            Clear
          </button>
        )}
      </div>
      <ul>
        {chosen.map((cut) => (
          <li key={cut} className="flex items-center gap-3 border-b border-line py-2.5">
            <Nigiri neta={getCut(cut).neta} simple className="w-14 shrink-0" />
            <span className="min-w-0 flex-1 text-lg leading-tight">{getCut(cut).label}</span>
            <Stepper cut={cut} label={getCut(cut).label} value={order[cut]!} onChange={(pieces) => change(cut, pieces)} />
          </li>
        ))}
      </ul>
      {chosen.length < MOST_CUTS && <AddCut cuts={others} first={chosen.length === 0} onAdd={add} />}
    </>
  );
}

function AddCut({ cuts: options, first, onAdd }: { cuts: CutId[]; first: boolean; onAdd: (cut: CutId) => void }) {
  const id = useId();
  // On some systems the arrow keys change a closed list, one change per press. Adding a cut
  // on each of those would fill the order with every fish passed on the way, so a choice made
  // with the arrows waits for Enter, or for leaving the list.
  const [pending, setPending] = useState<CutId | "">("");
  const arrowed = useRef(false);
  const commit = (cut: CutId | "") => {
    setPending("");
    if (cut) onAdd(cut);
  };
  return (
    <div className="mt-5">
      <div className="flex flex-wrap gap-2">
        {options.slice(0, first ? 8 : 4).map((cut) => (
          <button key={cut} type="button" className="chip min-h-11" onClick={() => onAdd(cut)}>
            {getCut(cut).label}
          </button>
        ))}
      </div>
      <label htmlFor={id} className="mt-4 block text-sm text-muted">
        Or any other cut
      </label>
      <select
        id={id}
        value={pending}
        onKeyDown={(event) => {
          if (/^(Arrow|Home$|End$|Page)/.test(event.key)) arrowed.current = true;
          if (event.key === "Enter" && pending) {
            event.preventDefault();
            commit(pending);
          }
        }}
        onChange={(event) => {
          const cut = event.target.value as CutId | "";
          if (arrowed.current) {
            arrowed.current = false;
            setPending(cut);
          } else commit(cut);
        }}
        onBlur={() => commit(pending)}
        className="min-h-11 w-full border-b-2 border-soy bg-transparent text-lg text-soy outline-none focus:border-glaze"
      >
        <option value="">Choose</option>
        {[...options]
          .sort((a, b) => getCut(a).label.localeCompare(getCut(b).label))
          .map((cut) => (
            <option key={cut} value={cut} className="bg-shari text-soy">
              {getCut(cut).label}
            </option>
          ))}
      </select>
    </div>
  );
}

const STEP = "grid size-11 place-items-center rounded-md border border-soy text-2xl leading-none transition-colors hover:bg-soy hover:text-shari";

function Stepper({ cut, label, value, onChange }: { cut: CutId; label: string; value: number; onChange: (value: number) => void }) {
  return (
    <span className="flex items-center">
      <button type="button" className={STEP} aria-label={value === 1 ? `Take ${label} off` : `One less ${label}`} onClick={() => onChange(value - 1)}>
        &minus;
      </button>
      <span className="display tabular w-10 text-center text-2xl" aria-live="polite">
        {value}
        {/* A bare number heard after pressing + says nothing about which fish it counts. */}
        <span className="sr-only"> {label}</span>
      </span>
      {/* At the most an order holds, + stays in reach and says why it adds nothing, instead of doing nothing. */}
      <button
        type="button"
        id={`order-more-${cut}`}
        className={`${STEP} ${value >= MOST_PIECES ? "opacity-60" : ""}`}
        aria-label={`One more ${label}`}
        aria-disabled={value >= MOST_PIECES}
        onClick={() => (value >= MOST_PIECES ? toast(`${MOST_PIECES} pieces of one fish is the most an order holds.`) : onChange(value + 1))}
      >
        +
      </button>
    </span>
  );
}
