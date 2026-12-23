"use client";

import { openNow } from "@/lib/hours";
import { useMinute } from "@/lib/use-minute";

/**
 * ". Open now, until 9 PM" or ". Closed now", to follow a line about where a place is.
 * Nothing at all when the hours are missing or too unclear to say.
 */
export function OpenNow({ hours }: { hours?: string | null }) {
  const now = useMinute();
  const state = hours && now ? openNow(hours, now) : null;
  return state ? <span className="whitespace-nowrap">. {state}</span> : null;
}
