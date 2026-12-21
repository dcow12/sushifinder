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

/** Runs when a message goes away without its button having been pressed. */
const whenGone = new Map<number, () => void>();

export function dismiss(id: number, pressed = false) {
  const gone = whenGone.get(id);
  whenGone.delete(id);
  set(toasts.filter((toast) => toast.id !== id));
  if (!pressed) gone?.();
}

/** Says what just happened, with a way to take it back when there is one. */
export function toast(message: string, action?: Toast["action"]): number {
  const id = nextId++;
  set([...toasts, { id, message, action }]);
  if (toasts.length > MOST) dismiss(toasts[0].id);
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

/**
 * For things the service cannot bring back: they are hidden now, and only
 * removed once the message is gone or the page is left.
 */
export function removeLater(message: string, show: () => void, remove: (leaving: boolean) => Promise<void>) {
  let done = false;
  const finish = (leaving: boolean) => {
    if (done) return;
    done = true;
    removeEventListener("pagehide", onLeave);
    remove(leaving).catch(() => {
      show();
      toast("That could not be removed. Try again in a moment.");
    });
  };
  const onLeave = () => finish(true);
  addEventListener("pagehide", onLeave);
  const id = toast(message, {
    label: "Undo",
    run: () => {
      done = true;
      removeEventListener("pagehide", onLeave);
      show();
    },
  });
  whenGone.set(id, () => finish(false));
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
