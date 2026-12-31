"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Piece } from "@/components/art/piece";
import { WhereField } from "@/components/places/where-field";
import { getCut } from "@/lib/catalog";
import { midSentence, plural } from "@/lib/format";
import { addPiece, aycePath, billFor, findCuts, piecesOn, platePath, readPlate, setPieces, type AyceAnswer, type Change, type Plate, type Way } from "@/lib/omakase";
import { orderPath, type Order, type OrderAnswer } from "@/lib/order";
import type { CutId } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { useGrab } from "@/lib/use-grab";
import { setSpot, useSpot } from "@/lib/use-spot";
import { AycePlaces } from "./ayce-places";
import { Bar } from "./bar";
import { Dish } from "./dish";
import { FishCase } from "./fish-case";
import { Prices } from "./prices";
import { Slip } from "./slip";
import { useCamera } from "./use-camera";

const WAYS: [Way, string][] = [
  ["piece", "By the piece"],
  ["ayce", "All you can eat"],
];
/** What a first visit can start from: six kinds that most menus have. */
const SIX: Order = { salmon: 1, maguro: 1, hamachi: 1, ebi: 1, hotate: 1, unagi: 1 };

/** Read when something is pressed, because a quick second tap comes before the next render. */
const now = () => readPlate(new URLSearchParams(window.location.search));

export function OmakaseView() {
  const params = useSearchParams();
  const spot = useSpot();
  const { order, way, near, at } = readPlate(params);
  const [typed, setTyped] = useState("");
  const [past, setPast] = useState<Order[]>([]);
  const [said, setSaid] = useState<{ text: string; problem?: boolean }>({ text: "" });
  const results = useRef<HTMLElement>(null);
  const found = useMemo(() => findCuts(typed), [typed]);
  const stage = useCamera();

  const prices = useApi<OrderAnswer>(way === "piece" ? orderPath(order, near, spot) : null, 250);
  const ayce = useApi<AyceAnswer>(way === "ayce" ? aycePath(order, near, spot) : null, 250);
  const { loading, error, offline } = way === "piece" ? prices : ayce;
  const bill = prices.data ? billFor(prices.data, at) : null;
  const pieces = piecesOn(order);

  const go = (patch: Partial<Plate>) => window.history.replaceState(null, "", platePath({ ...now(), ...patch }));
  const change = (next: Change, done: string) => {
    if (next.problem) return setSaid({ text: next.problem, problem: true });
    const before = now().order;
    setPast((all) => [...all, before]);
    go({ order: next.order });
    setSaid({ text: `${done}. ${plural(piecesOn(next.order), "piece")} on the plate` });
  };
  const name = (cut: CutId) => midSentence(getCut(cut).label);
  const add = (cut: CutId) => change(addPiece(now().order, cut), `Added ${name(cut)}`);
  const set = (cut: CutId, count: number) => change(setPieces(now().order, cut, count), count ? `${count} ${name(cut)}` : `Took ${name(cut)} off`);
  const takeOne = (cut: CutId) => set(cut, (now().order[cut] ?? 0) - 1);
  const undo = () => {
    const before = past.at(-1);
    if (!before) return;
    setPast(past.slice(0, -1));
    go({ order: before });
    setSaid({ text: `Undone. ${plural(piecesOn(before), "piece")} on the plate` });
  };
  const { held, over, ghost, target, start, dropped } = useGrab<CutId>(add);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const field = event.target instanceof HTMLElement && event.target.closest("input, textarea, select");
      if (field || event.key.toLowerCase() !== "z" || event.shiftKey || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      undo();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const where = (way === "piece" ? prices.data?.where : ayce.data?.where)?.label ?? null;
  const nothing = way === "piece" && prices.data !== null && !bill;

  return (
    <div className="omakase">
      <div className="wrap omakase-head">
        <h1 className="display omakase-title">Build your omakase</h1>
        <div role="group" aria-label="How to pay" className="flex gap-2 max-sm:w-full">
          {WAYS.map(([value, label]) => (
            <button key={value} type="button" className="way" data-way={value} data-on={way === value} aria-pressed={way === value} onClick={() => go({ way: value })}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div ref={stage} className="counter">
        <div className="counter-camera">
          <div className="counter-wood" aria-hidden="true" />
          <div className="counter-stage">
            <FishCase typed={typed} onType={setTyped} found={found} order={order} held={held} onGrab={start} dropped={dropped} onAdd={add} />
            <Dish ref={target} order={order} way={way} held={held !== null} over={over} onRemove={takeOne} onStart={() => {
              change({ order: SIX, problem: null }, "Put six on");
              // The button gives way to the pieces, so focus goes to Undo, the next thing anyone might want.
              requestAnimationFrame(() => document.getElementById("plate-undo")?.focus({ preventScroll: true }));
            }} />
            <Slip order={order} bill={way === "piece" ? bill : null} onSet={set} />
          </div>
        </div>
      </div>

      <section ref={results} aria-label={way === "piece" ? "Whose prices" : "Where to go"} aria-busy={loading} tabIndex={-1} className="wrap scroll-mt-20 pb-16 pt-12 outline-none">
        <div className="mb-10">
          <WhereField near={near ?? ""} label={where} located={spot !== null && !near} onNear={(value) => go({ near: value, at: null })} />
        </div>
        {pieces === 0 ? (
          <p className="text-xl font-light">{way === "piece" ? "Put a fish on the plate to see what it costs" : "Put a fish on the plate to see where all you can eat has it"}</p>
        ) : error ? (
          <p className="text-xl font-light">
            {offline ? "The service is not running, so menus cannot be read right now. Your plate stays as it is" : error}
          </p>
        ) : nothing ? (
          <p className="text-xl font-light">No menu we have read lists any of this{where ? ` near ${where}` : ""} as a single piece</p>
        ) : way === "piece" ? (
          prices.data && bill ? (
            // The last prices stay while the plate's new ones load, faded like the total in the bar.
            <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
              <Prices answer={prices.data} bill={bill} onPick={(id) => go({ at: id })} />
            </div>
          ) : (
            <p className="text-xl font-light">Reading the menus</p>
          )
        ) : ayce.data ? (
          <AycePlaces
            answer={ayce.data}
            onEverywhere={() => {
              setSpot(null);
              go({ near: null });
            }}
          />
        ) : (
          <p className="text-xl font-light">Looking for all you can eat</p>
        )}
      </section>

      <Bar
        way={way}
        pieces={pieces}
        bill={bill}
        places={ayce.data?.places ?? null}
        loading={loading}
        failed={error === null ? null : offline ? "No prices right now" : "Check the place name"}
        said={said}
        onUndo={past.length ? undo : null}
        onResults={() => {
          results.current?.scrollIntoView();
          results.current?.focus({ preventScroll: true });
        }}
      />

      {held && (
        <div ref={ghost} className="ghost" aria-hidden="true">
          <Piece cut={held} eager />
        </div>
      )}
    </div>
  );
}
