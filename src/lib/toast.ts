"use client";

import { useSyncExternalStore } from "react";

export interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void | Promise<void> };
}

/** A short list, newest last. More than this many at once is noise. */
const MOST = 3;
const NONE: Toast[] = [];

let toasts: Toast[] = NONE;
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: Toast[]) {
  toasts = next;
  listeners.forEach((listener) => listener());
}

export function dismiss(id: number) {
  set(toasts.filter((toast) => toast.id !== id));
}

/** Says what just happened, with a way to take it back when there is one. */
export function toast(message: string, action?: Toast["action"]): number {
  const id = nextId++;
  set([...toasts, { id, message, action }].slice(-MOST));
  return id;
}

/** "Removed the alert", with an Undo button that also reports when undoing fails. */
export function undoable(message: string, undo: () => void | Promise<void>, failed = "Could not bring it back. Try again in a moment.") {
  return toast(message, {
    label: "Undo",
    run: async () => {
      try {
        await undo();
      } catch {
        toast(failed);
      }
    },
  });
}

export const useToasts = (): Toast[] =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
    () => NONE,
  );
