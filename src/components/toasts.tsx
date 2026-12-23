"use client";

import { useEffect, useRef, useState } from "react";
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

  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => dismiss(toast.id), toast.action ? UNDO_MS : READ_MS);
    return () => clearTimeout(timer);
  }, [held, toast]);

  return (
    <div
      className="toast on-dark pointer-events-auto flex max-w-full items-center gap-2 rounded-md bg-soy py-2 pl-5 pr-2 text-blush"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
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
