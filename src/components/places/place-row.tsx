import Link from "next/link";
import { Sushi } from "@/components/art/sushi";
import { getCut } from "@/lib/catalog";
import { formatDate, formatPriceShort, isStale, STALE_AFTER_DAYS } from "@/lib/format";
import { formatPhone, kindOf, linePrice, menuQuotes, MENU_GAPS, priceTag, quote, safeUrl, townOf, type PlaceCard, type PlaceResult } from "@/lib/places";
import { useToday } from "@/lib/use-today";
import { KeepButton } from "./keep-button";
import { OpenNow } from "./open-now";
import { OrderingLine } from "./ordering";

const LINES = 3;

export function PlaceRow({
  result,
  rank,
  heading,
  compact,
  active,
  onPoint,
}: {
  result: PlaceResult;
  rank: number;
  heading?: string;
  /** Beside the map there is no room for the drawing. */
  compact?: boolean;
  active?: boolean;
  /** Tells the map which place is being read about. */
  onPoint?: (id: string | null) => void;
}) {
  const { place } = result;
  const lines = result.lines ?? [];
  const packages = result.packages ?? [];
  const quotes = menuQuotes(lines);
  const tag = priceTag(result);
  const art = lines[0];
  const picture = !compact && (art || packages.length > 0);

  return (
    <li
      id={`place-${place.id}`}
      tabIndex={-1}
      data-active={active || undefined}
      className="scroll-mt-24 outline-none data-active:bg-blush"
      onPointerEnter={onPoint && (() => onPoint(place.id))}
      onPointerLeave={onPoint && (() => onPoint(null))}
      onFocus={onPoint && (() => onPoint(place.id))}
    >
      {heading && <p className="border-b border-line pb-3 pt-14 text-lg font-light">{heading}</p>}
      <div
        className={`sweep-row grid gap-x-3 gap-y-4 border-b border-line py-7 sm:gap-x-6 ${
          picture ? "grid-cols-[3.5rem_1fr_auto] sm:grid-cols-[2.25rem_7.5rem_1fr_auto]" : compact ? "grid-cols-[1fr_auto] px-2" : "grid-cols-[1fr_auto] sm:grid-cols-[2.25rem_1fr_auto]"
        }`}
      >
        {!compact && (
          <span className="display tabular hidden pt-1 text-2xl text-muted sm:block" aria-hidden="true">
            {rank}
          </span>
        )}
        {picture && <Sushi neta={art ? getCut(art.cut).neta : "salmon"} style={art?.style ?? "nigiri"} className="w-full max-sm:mt-1" />}
        <div className="min-w-0">
          <h2 className={`display max-w-full wrap-anywhere ${compact ? "text-[1.75rem]" : "text-row"}`}>
            <Link href={`/places/${place.id}`} className={`sweep inline-block ${tag?.ayce ? "[--to:var(--color-glaze)]" : ""}`}>
              {place.name}
            </Link>
          </h2>
          <p className="mt-2 font-light wrap-anywhere sm:text-lg">
            {townOf(place)}
            {place.distanceMi != null && <span className="whitespace-nowrap">, {place.distanceMi} mi</span>}
            <OpenNow hours={place.hours} />
            {kindOf(place) && <span className="text-muted">. {kindOf(place)}</span>}
          </p>
        </div>
        {tag ? (
          <p className="text-right">
            <span className={`display tabular block ${compact ? "text-[1.75rem]" : "text-row"} ${tag.ayce ? "text-glaze" : "text-akami"}`}>{tag.amount}</span>
            <span className="text-sm text-muted">{tag.unit}</span>
          </p>
        ) : (
          <p className="max-w-24 text-right text-sm text-muted">{lines.length > 0 && "No price on the menu"}</p>
        )}
        <div className={`min-w-0 ${picture ? "col-span-full sm:col-start-3" : compact ? "col-span-full" : "col-span-full sm:col-start-2"}`}>
          {lines.length > 0 && (
            <ul className="grid gap-2">
              {quotes.slice(0, LINES).map((line) => (
                <li key={line.id} className="border-l-2 border-chutoro pl-3 wrap-anywhere">
                  {quote(line.menuText)}
                  {line.price != null && !line.menuText.includes(String(line.price)) && <span className="text-muted">, {linePrice(line)}</span>}
                </li>
              ))}
              {quotes.length > LINES && (
                <li className="pl-3.5">
                  <Link href={`/places/${place.id}`} className="link">
                    {quotes.length - LINES} more on this menu<span className="sr-only">, at {place.name}</span>
                  </Link>
                </li>
              )}
            </ul>
          )}
          {packages.length > 0 && (
            <p className={`text-glaze ${lines.length ? "mt-3" : ""}`}>
              {packages.map((offer) => `${offer.name} ${formatPriceShort(offer.price)}`).join(", ")}
            </p>
          )}
          {result.inferred && (
            <p className="mt-1 text-sm text-muted">
              The menu lists this fish. It does not say whether the package covers it, so ask first.
            </p>
          )}
          <OrderingLine formats={place.formats} className={lines.length || packages.length ? "mt-3" : ""} />
          <Proof place={place} url={lines[0]?.url ?? packages[0]?.url} />
          {!compact && (
            <div className="mt-3">
              <KeepButton id={place.id} name={place.name} short />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/** When and where the menu was read, or why there is none. */
function Proof({ place, url }: { place: PlaceCard; url?: string }) {
  const today = useToday();
  const { menu } = place;
  const link = safeUrl(url);
  if (menu.status !== "read")
    return (
      <p className="mt-2 text-sm text-muted">
        {MENU_GAPS[menu.status]}
        {place.level === "japanese" && ". No source says it serves sushi"}
        <Contact place={place} />
      </p>
    );
  return (
    <p className="mt-2 text-sm text-muted">
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="link">
          Its own menu<span className="sr-only">, {place.name}</span>
          <span aria-hidden="true">&nbsp;↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        "Its own menu"
      )}
      {menu.readOn && (
        <>
          , read by software <time dateTime={menu.readOn}>{formatDate(menu.readOn)}</time>
          {isStale(menu.readOn, today) && <span className="font-medium text-akami">. Over {STALE_AFTER_DAYS} days ago, check before you go</span>}
        </>
      )}
      {place.status === "unsure" && <span className="font-medium text-akami">. May have closed, call first</span>}
    </p>
  );
}

export function Contact({ place }: { place: Pick<PlaceCard, "website" | "phone" | "name"> }) {
  const site = safeUrl(place.website);
  return (
    <>
      {site && (
        <>
          .{" "}
          <a href={site} target="_blank" rel="noopener noreferrer nofollow" className="link">
            Website<span className="sr-only"> of {place.name}</span>
            <span aria-hidden="true">&nbsp;↗</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </>
      )}
      {place.phone && (
        <>
          {site ? ", " : ". "}
          <a href={`tel:${place.phone}`} className="link whitespace-nowrap">
            {formatPhone(place.phone)}
          </a>
        </>
      )}
    </>
  );
}
