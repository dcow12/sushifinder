"use client";

import { useSyncExternalStore } from "react";
import { toast, undoable } from "./toast";

/** Restaurants someone wants to come back to. Kept in this browser and sent nowhere. */
export interface Kept {
  id: string;
  name: string;
}

const KEY = "sf-kept";
const MOST = 100;
/** As many as fit side by side and can still be read. */
export const MOST_COMPARED = 4;
const NONE: Kept[] = [];

let state: Kept[] | null = null;
const listeners = new Set<() => void>();

export function parseKept(text: string | null): Kept[] {
  try {
    const saved: unknown = JSON.parse(text ?? "[]");
    if (!Array.isArray(saved)) return NONE;
    const seen = new Set<string>();
    return saved
      .filter((k): k is Kept => typeof k?.id === "string" && typeof k?.name === "string" && !seen.has(k.id) && Boolean(seen.add(k.id)))
      .map(({ id, name }) => ({ id, name }))
      .slice(0, MOST);
  } catch {
    return NONE;
  }
}

function read(): Kept[] {
  if (state) return state;
  try {
    return (state = parseKept(localStorage.getItem(KEY)));
  } catch {
    return (state = NONE);
  }
}

function set(next: Kept[]) {
  state = next.slice(0, MOST);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage is blocked. The list lasts as long as the page.
  }
  listeners.forEach((listener) => listener());
}

export function toggleKept(place: Kept) {
  const before = read();
  const index = before.findIndex((k) => k.id === place.id);
  if (index < 0) {
    set([{ id: place.id, name: place.name }, ...before]);
    // The list lives on the Compare page, which a keeper may never have opened.
    if (before.length === 0) toast(`Kept ${place.name}. Keep one more to compare them side by side.`);
    else toast(`Kept ${place.name}`, { label: "Compare", run: () => window.location.assign("/compare") });
    return;
  }
  set(before.filter((k) => k.id !== place.id));
  undoable(`Removed ${place.name} from your list`, () => {
    // Back to its old place, whatever changed since.
    const now = read().filter((k) => k.id !== place.id);
    set([...now.slice(0, index), before[index], ...now.slice(index)]);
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

export const useKept = () => useSyncExternalStore(subscribe, read, () => NONE);
