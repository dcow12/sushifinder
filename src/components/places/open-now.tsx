"use client";

import { openNow } from "@/lib/hours";
import { useMinute } from "@/lib/use-minute";

/**
 * ". Open now, until 9 PM" or ". Closed now", to follow a line about where a place is,
 * or the same words on a line of their own.
 * Nothing at all when the hours are missing or too unclear to say.
 */
export function OpenNow({ hours, alone, className }: { hours?: string | null; alone?: boolean; className?: string }) {
  const now = useMinute();
  const state = hours && now ? openNow(hours, now) : null;
  if (!state) return null;
  // Alone it is a line of its own, without the full stop that joins it to a sentence.
  return alone ? <p className={className}>{state}</p> : <span className="whitespace-nowrap">. {state}</span>;
}
