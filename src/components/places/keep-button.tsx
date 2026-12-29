"use client";

import { toggleKept, useKept } from "@/lib/kept";

/**
 * A toggle keeps one name, and its pressed state says whether the place is kept.
 * A name that changed with the state would be read as "Kept, pressed", which
 * leaves it unclear whether pressing keeps or lets go.
 */
export function KeepButton({ id, name, short }: { id: string; name: string; short?: boolean }) {
  const kept = useKept().some((k) => k.id === id);
  const label = short ? "Keep" : "Keep this place";
  return (
    <button type="button" className="chip min-h-11" data-on={kept} aria-pressed={kept} aria-label={`${label}: ${name}`} onClick={() => toggleKept({ id, name })}>
      {kept && <span aria-hidden="true">✓</span>}
      {label}
    </button>
  );
}
