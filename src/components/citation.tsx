import { formatDate } from "@/lib/format";
import type { MenuSource, Restaurant } from "@/lib/types";

/** "the sample photo", "your photo “menu.jpg”", "the pasted text" or a host name. */
export function nameSource({ kind, label, url }: Pick<MenuSource, "kind" | "label" | "url">): string {
  if (url) return label;
  if (kind === "photo" && !label.startsWith("Sample")) return `your photo “${label}”`;
  return `the ${label.toLowerCase()}`;
}

/** Where a menu line comes from and when it was last checked. */
export function Citation({ restaurant, lastVerified }: { restaurant: Restaurant; lastVerified: string }) {
  const date = <time dateTime={lastVerified}>{formatDate(lastVerified)}</time>;
  const { source } = restaurant;
  if (!source) return <>Sample menu, last verified {date}</>;
  return (
    <>
      From{" "}
      {source.url ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="link">
          {source.label}
        </a>
      ) : (
        nameSource(source)
      )}
      , checked by you on {date}
    </>
  );
}
