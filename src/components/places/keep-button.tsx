"use client";

import { toggleKept, useKept } from "@/lib/kept";

export function KeepButton({ id, name, short }: { id: string; name: string; short?: boolean }) {
  const kept = useKept().some((k) => k.id === id);
  const label = kept ? "Kept" : short ? "Keep" : "Keep this place";
  return (
    <button type="button" className="chip min-h-11" data-on={kept} aria-pressed={kept} aria-label={`${label}: ${name}`} onClick={() => toggleKept({ id, name })}>
      {label}
    </button>
  );
}
