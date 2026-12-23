"use client";

import Image from "next/image";
import type { Ref } from "react";
import { Piece } from "@/components/art/piece";
import { getCut } from "@/lib/catalog";
import { drawn, piecesOn, type Way } from "@/lib/omakase";
import type { Order } from "@/lib/order";
import type { CutId } from "@/lib/types";

/** More than this turns into a pattern, so the rest is a number. */
const MOST_DRAWN = 25;

/**
 * The plate in the middle. Its rim is red by the piece and blue for all you can eat.
 * The list next to it says the same in words, so screen readers skip the drawing.
 */
export function Dish({
  ref,
  order,
  way,
  held,
  over,
  onRemove,
  onStart,
}: {
  /** Where a dragged piece can be let go. */
  ref: Ref<HTMLDivElement>;
  order: Order;
  way: Way;
  held: boolean;
  over: boolean;
  onRemove: (cut: CutId) => void;
  onStart: () => void;
}) {
  const pieces = drawn(order, MOST_DRAWN);
  const rest = piecesOn(order) - pieces.length;
  const across = Math.max(3, Math.ceil(Math.sqrt(pieces.length)));
  const seen: Record<CutId, number> = {};
  return (
    <div ref={ref} className="dish" data-way={way} data-over={over || undefined} data-open={held || undefined}>
      {/* Both plates are there from the start, so the rim can change colour without a gap. */}
      <Image src="/sushi/plate-red.webp" alt="" width={900} height={900} unoptimized priority draggable={false} className="dish-plate" data-on={way === "piece"} />
      <Image src="/sushi/plate-blue.webp" alt="" width={900} height={900} unoptimized draggable={false} className="dish-plate" data-on={way === "ayce"} />
      {pieces.length === 0 ? (
        <div className="dish-empty">
          <p>{held ? "Let go to put it here" : "Tap a fish, or drag it here"}</p>
          {!held && (
            <button type="button" className="link min-h-11" onClick={onStart}>
              Start with six common ones
            </button>
          )}
        </div>
      ) : (
        <div className="dish-pieces" style={{ "--across": across } as React.CSSProperties} aria-hidden="true">
          {pieces.map((cut) => {
            seen[cut] = (seen[cut] ?? 0) + 1;
            return (
              <button key={`${cut}-${seen[cut]}`} type="button" tabIndex={-1} className="dish-piece place" title={`Take one ${getCut(cut).label} off`} onClick={() => onRemove(cut)}>
                <Piece cut={cut} eager className="relative w-full" />
              </button>
            );
          })}
        </div>
      )}
      {rest > 0 && <p className="dish-rest">and {rest} more</p>}
    </div>
  );
}
