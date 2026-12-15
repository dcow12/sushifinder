import Link from "next/link";
import { Nigiri } from "@/components/art/nigiri";
import { Citation } from "@/components/citation";
import { AS_OF, ayceTiers, getCut } from "@/lib/catalog";
import { formatPrice, formatPriceShort, isStale, plural } from "@/lib/format";
import type { SearchResult } from "@/lib/search";
import type { TierInclusion } from "@/lib/types";

const AYCE_RESTAURANTS = new Set(ayceTiers.map((t) => t.restaurantId));

const describeInclusion = ({ cut, limit }: TierInclusion) =>
  `${getCut(cut).label} ${limit ? `up to ${limit}` : "unlimited"}`;

export function ResultRow({ result, rank, heading }: { result: SearchResult; rank: number; heading?: string }) {
  const { restaurant, cut } = result;
  const ayce = result.kind === "ayce";
  const stale = isStale(result.lastVerified, AS_OF);

  return (
    <>
      {heading && (
        <li className="list-none border-b border-line pb-3 pt-14 text-lg font-light" role="presentation">
          {heading}
        </li>
      )}
      <li className="sweep-row grid grid-cols-[3.5rem_1fr_auto] gap-x-3 gap-y-4 border-b border-line py-7 sm:grid-cols-[2.25rem_7.5rem_1fr_auto] sm:gap-x-6">
        <span className="display tabular hidden pt-1 text-2xl text-muted sm:block" aria-hidden="true">
          {rank}
        </span>
        <Nigiri neta={cut.neta} simple className="w-full max-sm:mt-1" />
        <div className="min-w-0">
          <h2 className={`display sweep w-fit text-[clamp(1.9rem,3.6vw,3.25rem)] ${ayce ? "[--to:var(--color-glaze)]" : ""}`}>
            {result.title}
          </h2>
          <p className="mt-2 text-lg font-light">
            {restaurant.name}, <span className="whitespace-nowrap">{restaurant.distanceMi} mi</span>
          </p>
          {result.match === "meaning" && result.reason && <p className="mt-1 text-muted">{result.reason}</p>}
        </div>
        <div className="text-right">
          {ayce ? (
            <>
              <p className="display tabular text-[clamp(2.25rem,4vw,3.5rem)] text-glaze">{formatPriceShort(result.tier.price)}</p>
              <p className="mt-1.5 text-sm text-glaze">AYCE per person</p>
            </>
          ) : (
            <>
              <p className="display tabular text-[clamp(2.25rem,4vw,3.5rem)] text-akami">{formatPrice(result.perPiece)}</p>
              <p className="mt-1.5 text-sm text-muted">
                {result.item.pieces > 1
                  ? `a piece, ${formatPriceShort(result.item.price)} for ${result.item.pieces}`
                  : "a piece"}
              </p>
            </>
          )}
        </div>

        <div className="col-span-full text-muted sm:col-start-3 sm:col-end-5">
          {ayce && (
            <p className="mb-2 text-glaze">
              {result.match === "browse"
                ? `${plural(result.tier.includes.length, "cut")} included, ${result.tier.timeLimitMinutes} minutes`
                : `${result.tier.name}, ${result.tier.timeLimitMinutes} minutes. ${result.inclusions.map(describeInclusion).join(", ")}`}
            </p>
          )}
          <blockquote className="border-l-2 border-chutoro pl-3 text-soy">{result.menuText}</blockquote>
          <p className="mt-2 text-sm">
            <Citation restaurant={restaurant} lastVerified={result.lastVerified} />
            {stale && <span className="font-medium text-akami">. Over 45 days ago, check before you go</span>}
            {AYCE_RESTAURANTS.has(restaurant.id) && (
              <>
                {". "}
                <Link href={`/ayce?at=${restaurant.id}`} className="link font-medium text-soy">
                  {ayce ? "Is it worth it?" : "Compare with AYCE here"}
                </Link>
              </>
            )}
          </p>
        </div>
      </li>
    </>
  );
}
