"use client";

import { useSyncExternalStore } from "react";
import type { components } from "./api-schema";
import { formatPrice } from "./format";
import { visitorApi } from "./visitor";

export type Watch = components["schemas"]["Watch"];
export type Finds = components["schemas"]["Finds"];
export type Find = components["schemas"]["Find"];

export const MILES = ["5", "10", "25", "50"];
export const PRICES = ["5", "8", "10", "15", "20"];

/** "Within 10 mi of Reston, up to $8 a piece" */
export function watchNote(params: Record<string, string>): string {
  const { near, mi, pc, style } = params;
  const parts = [
    near ? (mi ? `within ${mi} mi of ${near}` : `near ${near}`) : "anywhere in Virginia, Maryland and D.C.",
    pc && `up to ${formatPrice(Number(pc)).replace(/\.00$/, "")} a piece`,
    style && `only ${style}`,
  ].filter(Boolean);
  const text = parts.join(", ");
  return text[0].toUpperCase() + text.slice(1);
}

let state: Finds | null = null;
const listeners = new Set<() => void>();

function set(next: Finds) {
  state = next;
  listeners.forEach((listener) => listener());
}

export const refreshFinds = () => visitorApi<Finds>("/watches/finds").then(set, () => undefined);
export const markFindsRead = () => visitorApi<Finds>("/watches/finds/read", "POST").then(set);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** What alerts found on real menus, shared by the header count and the page. */
export const useFinds = () => useSyncExternalStore(subscribe, () => state, () => null);
