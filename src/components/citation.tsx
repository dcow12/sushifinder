import { formatDate } from "@/lib/format";
import type { Restaurant } from "@/lib/types";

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
      ) : source.kind === "photo" ? (
        `your photo “${source.label}”`
      ) : (
        source.label.toLowerCase()
      )}
      , checked by you on {date}
    </>
  );
}
