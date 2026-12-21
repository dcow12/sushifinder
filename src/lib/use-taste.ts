"use client";

import { useSyncExternalStore } from "react";
import { cuts } from "./catalog";
import { undoable } from "./toast";
import { NO_TASTE, type Taste, type Trait, type Verdict } from "./taste";
import type { CutId } from "./types";

const KEY = "sf-taste";
const KNOWN = new Set(cuts.map((c) => c.id));
const KINDS = /^(texture|flavor|preparation|family|extra):./;

let state: Taste | null = null;
const listeners = new Set<() => void>();

/** What was saved, without anything this version does not understand. */
export function parseTaste(text: string | null): Taste {
  try {
    const saved = JSON.parse(text ?? "") as Partial<Taste>;
    const traits = (list: unknown) =>
      Array.isArray(list) ? (list.filter((t) => typeof t === "string" && KINDS.test(t)) as Trait[]) : [];
    const ratings = Object.entries(saved.ratings ?? {}).filter(([id, v]) => KNOWN.has(id) && (v === "love" || v === "no"));
    const fat = typeof saved.fat === "number" && saved.fat >= 0 && saved.fat <= 5 ? Math.round(saved.fat) : null;
    return { ratings: Object.fromEntries(ratings), fat, wants: traits(saved.wants), never: traits(saved.never) };
  } catch {
    return NO_TASTE;
  }
}

function read(): Taste {
  if (state) return state;
  try {
    return (state = parseTaste(localStorage.getItem(KEY)));
  } catch {
    return (state = NO_TASTE);
  }
}

export function setTaste(next: Taste) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage is blocked. The profile lasts as long as the page.
  }
  listeners.forEach((listener) => listener());
}

/** Rates a cut, or takes the rating back when it is given twice. */
export function rate(id: CutId, verdict: Verdict) {
  const taste = read();
  const ratings = { ...taste.ratings };
  const before = ratings[id];
  if (before === verdict) delete ratings[id];
  else ratings[id] = verdict;
  setTaste({ ...taste, ratings });
  if (!before) return;
  const name = cuts.find((c) => c.id === id)?.label ?? id;
  undoable(before === verdict ? `Took back your rating of ${name}` : `Changed your rating of ${name}`, () => {
    // Only this rating goes back, so what was rated since stays.
    const now = read();
    setTaste({ ...now, ratings: { ...now.ratings, [id]: before } });
  });
}

const subscribe = (listener: () => void) => {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    state = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};

/** The taste profile kept in this browser. */
export const useTaste = () => useSyncExternalStore(subscribe, read, () => NO_TASTE);
