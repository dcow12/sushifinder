"use client";

import { useSyncExternalStore } from "react";
import { DARK, THEME_KEY as KEY } from "./theme-script";

export type Theme = "light" | "dark" | "system";
export type Scheme = "light" | "dark";

const listeners = new Set<() => void>();

function saved(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    return value === "dark" || value === "light" ? value : "system";
  } catch {
    return "system";
  }
}

const schemeOf = (theme: Theme): Scheme => (theme === "system" ? (matchMedia(DARK).matches ? "dark" : "light") : theme);

function apply() {
  document.documentElement.dataset.theme = schemeOf(saved());
  listeners.forEach((listener) => listener());
}

export function setTheme(theme: Theme) {
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage is blocked, so the choice lasts until the page is left.
    document.documentElement.dataset.theme = schemeOf(theme);
    listeners.forEach((listener) => listener());
    return;
  }
  apply();
}

function subscribe(listener: () => void) {
  if (!listeners.size) {
    matchMedia(DARK).addEventListener("change", apply);
    // Another tab changed it.
    addEventListener("storage", apply);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      matchMedia(DARK).removeEventListener("change", apply);
      removeEventListener("storage", apply);
    }
  };
}

/** What the visitor chose. */
export const useTheme = (): Theme => useSyncExternalStore(subscribe, saved, () => "system");

/** What that comes to right now. */
export const useScheme = (): Scheme =>
  useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"),
    () => "light",
  );
