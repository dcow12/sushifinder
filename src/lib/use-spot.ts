"use client";

import { useSyncExternalStore } from "react";
import type { Spot } from "./places";

/**
 * Where the visitor is, once they share it. It is kept for this tab only and is
 * sent to the search service, never into the address or a shared link.
 */
const KEY = "sf-spot";
const listeners = new Set<() => void>();
let known: Spot | null | undefined;

function read(): Spot | null {
  if (known !== undefined) return known;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    known = typeof saved?.lat === "number" && typeof saved?.lng === "number" ? saved : null;
  } catch {
    known = null;
  }
  return known!;
}

export function setSpot(spot: Spot | null) {
  known = spot;
  try {
    if (spot) sessionStorage.setItem(KEY, JSON.stringify(spot));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage is blocked, so the spot lasts as long as the page.
  }
  listeners.forEach((listener) => listener());
}

export const useSpot = (): Spot | null =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => null,
  );

/** Asks the browser once. Fails with a sentence for the page. */
export function locate(): Promise<Spot> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser cannot share a location. Type a town or ZIP code instead."));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      (error) =>
        reject(
          new Error(
            error.code === error.PERMISSION_DENIED
              ? "Location is turned off for this site. Type a town or ZIP code instead."
              : "Your location could not be found. Type a town or ZIP code instead.",
          ),
        ),
      { maximumAge: 300_000, timeout: 10_000 },
    );
  });
}
