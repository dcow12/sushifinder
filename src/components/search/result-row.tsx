import Link from "next/link";
import { Sushi } from "@/components/art/sushi";
import { Citation } from "@/components/citation";
import { getCut } from "@/lib/catalog";
import { formatPrice, formatPriceShort, plural } from "@/lib/format";
import type { SearchResult } from "@/lib/search";
import type { AyceTier, TierInclusion } from "@/lib/types";

const describeInclusion = ({ cut, limit }: TierInclusion) =>
  `${getCut(cut).label} ${limit ? `up to ${limit}` : "unlimited"}`;

const describeTime = ({ timeLimitMinutes }: AyceTier) => (timeLimitMinutes ? `, ${timeLimitMinutes} minutes` : "");

export function ResultRow({
  result,
  rank,
  heading,
  hasPackages,
}: {
  result: SearchResult;
  rank: number;
  heading?: string;
  /** The restaurant also sells a package to compare with. */
  hasPackages: boolean;
}) {
  const { restaurant, cut } = result;
  const ayce = result.kind === "ayce";

  return (
    <li tabIndex={-1} className="outline-none">
      {heading && <p className="border-b border-line pb-3 pt-14 text-lg font-light">{heading}</p>}
      <div className="sweep-row grid grid-cols-[3.5rem_1fr_auto] gap-x-3 gap-y-4 border-b border-line py-7 sm:grid-cols-[2.25rem_7.5rem_1fr_auto] sm:gap-x-6">
        <span className="display tabular hidden pt-1 text-2xl text-muted sm:block" aria-hidden="true">
          {rank}
        </span>
        <Sushi neta={cut.neta} style={ayce ? "nigiri" : result.item.style} className="w-full max-sm:mt-1" />
        <div className="min-w-0">
          <h2 className={`display sweep w-fit max-w-full text-row wrap-anywhere ${ayce ? "[--to:var(--color-glaze)]" : ""}`}>
            {result.title}
          </h2>
          <p className="mt-2 font-light wrap-anywhere sm:text-lg">
            {restaurant.name}
            <span className="max-[374px]:sr-only">, </span>
            <span className="whitespace-nowrap max-[374px]:block">{restaurant.distanceMi} mi</span>
          </p>
          {result.match === "meaning" && result.reason && <p className="mt-1 text-muted">{result.reason}</p>}
        </div>
        <div className="text-right">
          {ayce ? (
            <>
              <p className="display tabular text-row text-glaze">{formatPriceShort(result.tier.price)}</p>
              <p className="mt-1.5 text-sm text-glaze">
                <span className="max-sm:sr-only">AYCE </span>per person
              </p>
            </>
          ) : (
            <>
              <p className="display tabular text-row text-akami">{formatPrice(result.perPiece)}</p>
              <p className="mt-1.5 text-sm text-muted">
                a piece
                {result.item.pieces > 1 && (
                  <>
                    <span className="max-sm:sr-only">, </span>
                    <span className="max-sm:block">
                      {formatPriceShort(result.item.price)} for {result.item.pieces}
                    </span>
                  </>
                )}
              </p>
            </>
          )}
        </div>

        <div className="col-span-full text-muted sm:col-start-3 sm:col-end-5">
          {ayce && (
            <p className="mb-2 text-glaze">
              {result.match === "browse"
                ? `${plural(result.tier.includes.length, "cut")} included${describeTime(result.tier)}`
                : `${result.tier.name}${describeTime(result.tier)}. ${result.inclusions.map(describeInclusion).join(", ")}`}
            </p>
          )}
          <blockquote className="border-l-2 border-chutoro pl-3 text-soy wrap-anywhere">{result.menuText}</blockquote>
          <p className="mt-2 text-sm">
            <Citation restaurant={restaurant} lastVerified={result.lastVerified} />
            {hasPackages && (
              <>
                {". "}
                <Link href={`/demo/ayce?at=${restaurant.id}`} className="link font-medium text-soy">
                  {ayce ? "Is it worth it?" : "Compare with AYCE here"}
                </Link>
              </>
            )}
          </p>
        </div>
      </div>
    </li>
  );
}
