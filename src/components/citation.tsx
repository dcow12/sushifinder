"use client";

import { formatDate, isStale, STALE_AFTER_DAYS } from "@/lib/format";
import type { MenuSource, Restaurant } from "@/lib/types";
import { useToday } from "@/lib/use-today";

/** "the sample photo", "your photo “menu.jpg”", "the pasted text" or a host name. */
export function nameSource({ kind, label, url }: Pick<MenuSource, "kind" | "label" | "url">): string {
  if (url) return label;
  if (kind === "photo" && !label.startsWith("Sample")) return `your photo “${label}”`;
  return `the ${label.toLowerCase()}`;
}

/** Where a menu line comes from, when it was last checked, and a warning when that was too long ago. */
export function Citation({ restaurant, lastVerified }: { restaurant: Restaurant; lastVerified: string }) {
  const date = <time dateTime={lastVerified}>{formatDate(lastVerified)}</time>;
  const { source } = restaurant;
  const stale = isStale(lastVerified, useToday()) && (
    <span className="font-medium text-akami">. Over {STALE_AFTER_DAYS} days ago, check before you go</span>
  );
  if (!source)
    return (
      <>
        Sample menu, last verified {date}
        {stale}
      </>
    );
  return (
    <>
      From{" "}
      {source.url ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="link">
          {source.label}
          <span aria-hidden="true">&nbsp;↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        nameSource(source)
      )}
      , checked by you on {date}
      {stale}
    </>
  );
}
