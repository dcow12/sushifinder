"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { dismiss, useToasts, type Toast } from "@/lib/toast";

const READ_MS = 5_000;
/** Long enough to notice a mistake, move to the button and press it. */
const UNDO_MS = 12_000;

/** Messages about what just happened. The region is always there, so screen readers announce each one. */
export function Toasts() {
  const toasts = useToasts();
  return (
    <div
      role="status"
      aria-live="polite"
      className="toasts pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      {toasts.map((toast) => (
        <Item key={toast.id} toast={toast} />
      ))}
    </div>
  );
}

function Item({ toast }: { toast: Toast }) {
  const [held, setHeld] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  /** Where keyboard focus was before it came into the message, so it can go back there. */
  const came = useRef<HTMLElement | null>(null);

  // Pressing Undo or Close removes the message with focus inside it, which would drop
  // focus to the top of the page. It goes back to where it came from instead.
  useLayoutEffect(() => {
    const node = box.current;
    return () => {
      if (!node?.contains(document.activeElement)) return;
      const back = came.current;
      requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        if (back?.isConnected) back.focus({ preventScroll: true });
        else document.getElementById("main")?.focus({ preventScroll: true });
      });
    };
  }, []);

  const away = useHidden();
  useEffect(() => {
    // Someone who switched tabs has not had the chance to read it or press Undo.
    if (held || away) return;
    const timer = setTimeout(() => dismiss(toast.id), toast.action ? UNDO_MS : READ_MS);
    return () => clearTimeout(timer);
  }, [held, away, toast]);

  return (
    <div
      ref={box}
      className="toast on-dark pointer-events-auto flex max-w-full items-center gap-2 rounded-md bg-soy py-2 pl-5 pr-2 text-blush"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={(event) => {
        const from = event.relatedTarget;
        if (from instanceof HTMLElement && !event.currentTarget.contains(from)) came.current = from;
        setHeld(true);
      }}
      onBlur={() => setHeld(false)}
      onKeyDown={(event) => event.key === "Escape" && dismiss(toast.id)}
    >
      <p className="min-w-0 py-2 wrap-anywhere">{toast.message}</p>
      {toast.action && (
        <button
          ref={button}
          type="button"
          className="min-h-11 shrink-0 rounded px-3 font-semibold text-chutoro underline underline-offset-4 transition-colors hover:text-shari"
          onClick={() => {
            dismiss(toast.id, true);
            void toast.action!.run();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Close this message"
        className="grid size-11 shrink-0 place-items-center rounded text-2xl leading-none transition-colors hover:bg-akami-deep"
        onClick={() => dismiss(toast.id)}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}

/** Whether the page is out of sight, in another tab or a minimized window. */
function useHidden() {
  return useSyncExternalStore(
    (listener) => {
      document.addEventListener("visibilitychange", listener);
      return () => document.removeEventListener("visibilitychange", listener);
    },
    () => document.hidden,
    () => false,
  );
}
