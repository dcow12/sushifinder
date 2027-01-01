"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { STYLE_LABELS } from "@/lib/describe";
import { formatDate, formatPrice, formatPriceShort, isStale, plural, STALE_AFTER_DAYS } from "@/lib/format";
import { countDishes, formatPhone, kindOf, linePrice, MENU_GAPS, offerLimits, safeUrl, townOf, type PlaceLine, type PlacePage, type PlacePackage } from "@/lib/places";
import { easternNow, openNow, readableHours, todaysLines } from "@/lib/hours";
import { useKept } from "@/lib/kept";
import { toast } from "@/lib/toast";
import { history } from "@/lib/timeline";
import type { Style } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { useMinute } from "@/lib/use-minute";
import { useToday } from "@/lib/use-today";
import { KeepButton } from "./keep-button";
import { OpenNow } from "./open-now";
import { OrderingFacts } from "./ordering";
import { PriceTimeline } from "./price-timeline";
import { Reports } from "./reports";

const SOURCES: Record<string, { name: string; url: string }> = {
  osm: { name: "OpenStreetMap", url: "https://www.openstreetmap.org/copyright" },
  overture: { name: "Overture Maps", url: "https://docs.overturemaps.org/attribution/" },
  "dc-bbl": { name: "D.C. business licenses", url: "https://opendata.dc.gov/" },
};

export function PlaceView({ id }: { id: string }) {
  const { data, error, offline } = useApi<PlacePage>(`/places/${encodeURIComponent(id)}`);

  useEffect(() => {
    // The tab says what the page holds, also when there is no restaurant to show.
    const name = data ? data.place.name : error ? (offline ? "Kitchen’s closed" : "Not on the list") : null;
    if (name) document.title = `${name} | SushiFinder`;
  }, [data, error, offline]);

  if (!data)
    return (
      <div className="wrap min-h-dvh py-20">
        {error ? (
          <>
            <h1 className="display text-section">{offline ? "Kitchen’s closed" : "Not on the list"}</h1>
            <p className="mt-5 text-lg font-light">{offline ? "The service is not running, so this restaurant cannot be looked up right now." : error}</p>
            <Link href="/search" className="btn mt-8">
              Search restaurants
            </Link>
          </>
        ) : (
          <p role="status" className="text-xl font-light">
            Looking it up
          </p>
        )}
      </div>
    );
  return <Page data={data} />;
}

function Page({ data }: { data: PlacePage }) {
  const { place, menu, prices } = data;
  const kept = useKept().length;
  const lines = menu.lines ?? [];
  const packages = menu.packages ?? [];
  const site = safeUrl(place.website);
  const address = [place.street, place.city, `${place.state}${place.postcode ? ` ${place.postcode}` : ""}`].filter(Boolean).join(", ");
  const service = [place.dineIn && "dine in", place.takeout && "takeout", place.delivery && "delivery"].filter(Boolean);
  const styles = (Object.keys(STYLE_LABELS) as Style[]).filter((style) => lines.some((l) => l.style === style));

  return (
    <div className="wrap pb-28 pt-8 md:pt-14">
      <p className="text-muted">
        <Link href={`/search?near=${encodeURIComponent(place.city ? `${place.city}, ${place.state}` : place.countyName)}`} className="link">
          Sushi near {place.city ?? place.countyName}
        </Link>
      </p>
      <h1 className="display mt-4 text-section wrap-anywhere">{place.name}</h1>
      {/* On a phone the hours sit below the whole menu, so whether it is open is said up here too. */}
      {place.status === "open" && <OpenNow hours={place.hours} alone className="mt-3 text-lg font-medium lg:hidden" />}
      {place.status !== "open" && (
        <p className="mt-4 text-lg font-medium text-akami">
          {place.status === "closed" ? "Listed as closed" : "May have closed, call first"}
          {place.statusNote && `. ${place.statusNote}`}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
        <KeepButton id={place.id} name={place.name} />
        <ShareButton name={place.name} town={townOf(place)} />
        {/* Only once there is something to compare, so the link never leads to an empty page. */}
        {kept > 0 && (
          <Link href="/compare" className="link">
            Compare the {plural(kept, "place")} you kept
          </Link>
        )}
      </div>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_20rem] lg:gap-20">
        <div className="min-w-0">
          <OrderingFacts formats={place.formats} />
          {packages.length > 0 && <Packages packages={packages} worth={place.status === "open" && place.formats?.ayce?.state === "yes" ? place.id : null} />}
          {lines.length > 0 ? (
            <section aria-labelledby="menu">
              <h2 id="menu" className="text-xl font-light">
                {plural(countDishes(lines), "dish", "dishes")} we recognized on its menu
              </h2>
              <MenuNote page={data} />
              {/* A long menu is easier to get around with a way straight to each part. */}
              {styles.length > 1 && (
                <nav aria-label="Parts of the menu" className="mt-4 flex flex-wrap gap-2">
                  {styles.map((style) => (
                    <a key={style} href={`#menu-${style}`} className="chip min-h-10">
                      {STYLE_LABELS[style]}
                      <span className="tabular text-muted">
                        {countDishes(lines.filter((l) => l.style === style))}
                        <span className="sr-only"> dishes</span>
                      </span>
                    </a>
                  ))}
                </nav>
              )}
              {styles.map((style) => (
                <div key={style} className="mt-8">
                  <h3 id={`menu-${style}`} className="scroll-mt-24 border-b border-soy pb-2 text-lg font-medium">
                    {STYLE_LABELS[style]}
                  </h3>
                  <ul>
                    {lines
                      .filter((l) => l.style === style)
                      .map((line) => (
                        <Dish key={line.id} line={line} prices={prices} />
                      ))}
                  </ul>
                </div>
              ))}
            </section>
          ) : (
            <section aria-labelledby="menu">
              <h2 id="menu" className="text-xl font-light">
                No verified menu yet
              </h2>
              <p className="mt-2 max-w-xl text-muted">
                {menu.status !== "read" && `${MENU_GAPS[menu.status]}. `}
                {place.level === "japanese" && "No source says it serves sushi. "}
                {site
                  ? "Its own site or a phone call will tell you what is on today."
                  : place.phone
                    ? "A phone call will tell you what is on today."
                    : "We have no working site or phone number for it."}
              </p>
            </section>
          )}
          <Reports page={data} />
        </div>

        <aside aria-label="About the restaurant" className="lg:border-l lg:border-line lg:pl-8">
          <dl className="grid gap-5">
            <Fact label="Address">
              {address}
              <span className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
                <a
                  href={`https://www.openstreetmap.org/directions?to=${place.lat}%2C${place.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link w-fit"
                >
                  Directions on OpenStreetMap<span aria-hidden="true">&nbsp;↗</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                {/* For pasting into whichever maps or ride app people already use. */}
                <CopyAddress address={`${place.name}, ${address}`} />
              </span>
            </Fact>
            {place.phone && (
              <Fact label="Phone">
                <a href={`tel:${place.phone}`} className="link">
                  {formatPhone(place.phone)}
                </a>
              </Fact>
            )}
            {site && (
              <Fact label="Website">
                <a href={site} target="_blank" rel="noopener noreferrer nofollow" className="link wrap-anywhere">
                  {new URL(site).hostname.replace(/^www\./, "")}
                  <span aria-hidden="true">&nbsp;↗</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </Fact>
            )}
            <Fact label="Hours">{place.hours ? <Hours text={place.hours} /> : "Not known"}</Fact>
            {kindOf(place) && <Fact label="Kind of place">{kindOf(place)}</Fact>}
            {service.length > 0 && <Fact label="Offers">{service.join(", ")}</Fact>}
            <Fact label="Ratings">
              <span className="text-muted">None. Google and Yelp do not allow their ratings to be copied.</span>
            </Fact>
          </dl>
          <Sources page={data} />
        </aside>
      </div>
    </div>
  );
}

/** The phone's own share sheet where there is one, so the place can go straight into a chat. Elsewhere the link is copied. */
function ShareButton({ name, town }: { name: string; town: string }) {
  return (
    <button
      type="button"
      className="chip min-h-11"
      onClick={async () => {
        const url = `${location.origin}${location.pathname}`;
        if (navigator.share) {
          try {
            await navigator.share({ title: name, text: `${name}, ${town}`, url });
          } catch {
            // Closing the share sheet is not a failure worth a message.
          }
          return;
        }
        try {
          await navigator.clipboard.writeText(url);
          toast("Link copied");
        } catch {
          toast(`Copying is blocked here. The link is ${url}`);
        }
      }}
    >
      Share
    </button>
  );
}

function CopyAddress({ address }: { address: string }) {
  return (
    <button
      type="button"
      className="link w-fit"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(address);
          toast("Address copied");
        } catch {
          toast(`Copying is blocked here. The address is ${address}`);
        }
      }}
    >
      Copy address
    </button>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 wrap-anywhere">{children}</dd>
    </div>
  );
}

/** OpenStreetMap's hours in words, one rule a line, under whether it is open right now when the hours are clear enough to say. */
function Hours({ text }: { text: string }) {
  const now = useMinute();
  const state = now && openNow(text, now);
  // Today's line stands out, so nobody has to find the weekday in a list.
  const today = now ? todaysLines(text, easternNow(now).day) : [];
  return (
    <>
      {/* Plain words, no colour: in this palette red means by the piece and blue means AYCE. */}
      {state && <p className="font-medium">{state}</p>}
      <ul>
        {readableHours(text).map((line, index) => (
          <li key={index} className={today[index] ? "font-medium" : undefined}>
            {line}
            {today[index] && <span className="sr-only">, today</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

function MenuNote({ page: { menu } }: { page: PlacePage }) {
  const today = useToday();
  const url = safeUrl(menu.urls?.[0]);
  return (
    <p className="mt-2 max-w-2xl text-muted">
      Read by software from{" "}
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="link">
          its own site<span aria-hidden="true">&nbsp;↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        "its own site"
      )}
      {menu.readOn && (
        <>
          {" "}
          on <time dateTime={menu.readOn}>{formatDate(menu.readOn)}</time>
        </>
      )}
      , and not checked by a person{menu.lines?.some((line) => line.certainty === "confirmed") && " except where it says so"}. Dishes it could not name are left out.
      {menu.note && ` ${menu.note}`}
      {menu.readOn && isStale(menu.readOn, today) && (
        <span className="font-medium text-akami"> That is over {STALE_AFTER_DAYS} days ago, so check before you go.</span>
      )}
    </p>
  );
}

/** `worth` is the restaurant to open the calculator with. Null when its all you can eat is not confirmed. */
function Packages({ packages, worth }: { packages: PlacePackage[]; worth: string | null }) {
  return (
    <section aria-labelledby="ayce" className="mb-14">
      <h2 id="ayce" className="text-xl font-light">
        All you can eat
      </h2>
      {worth && (
        <p className="mt-2">
          <Link href={`/ayce?at=${worth}`} className="link">
            Is it worth it for your order?
          </Link>
        </p>
      )}
      <ul className="mt-4 grid gap-4">
        {packages.map((offer) => (
          <li key={offer.id} className="border-l-4 border-glaze pl-4">
            <p className="flex flex-wrap items-baseline justify-between gap-x-6">
              <span className="display text-card">{offer.name}</span>
              <span className="display tabular text-card text-glaze">{formatPriceShort(offer.price)}</span>
            </p>
            <p className="mt-1 text-muted">
              Adult price{offerLimits(offer).map((limit) => `, ${limit}`)}. The menu does not say here which fish it covers.
            </p>
            {[offer.menuText, offer.weekdaysOnly?.text, offer.sashimiExtra?.text]
              .filter((text, at, all) => text && all.indexOf(text) === at)
              .map((text) => (
                <MenuWords key={text} text={text!} />
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The menu's own words for a set price. A long one is cut to three lines, with a way to read the rest. */
function MenuWords({ text }: { text: string }) {
  const [whole, setWhole] = useState(false);
  const long = text.length > 180;
  return (
    <>
      <blockquote className={`mt-2 text-sm font-light wrap-anywhere ${long && !whole ? "line-clamp-3" : ""}`}>{text}</blockquote>
      {long && (
        <button type="button" className="link mt-1 min-h-8 text-sm text-muted" aria-expanded={whole} onClick={() => setWhole(!whole)}>
          {whole ? "Show less" : "Show what the menu says in full"}
        </button>
      )}
    </>
  );
}

function Dish({ line, prices }: { line: PlaceLine; prices: PlacePage["prices"] }) {
  const [open, setOpen] = useState(false);
  const seen = history(prices, line.id);
  const each = line.price != null && line.pieces && line.style !== "roll" ? line.price / line.pieces : null;
  return (
    <li id={line.id} className="border-b border-line py-3.5">
      <div className="flex items-baseline justify-between gap-6">
        <span className="min-w-0 wrap-anywhere">
          {line.name}
          {line.preparation && <span className="text-muted">, {line.preparation}</span>}
          {line.certainty === "confirmed" && <span className="block text-sm text-muted">Checked by a person</span>}
        </span>
        <span className="tabular shrink-0 text-right">
          <span className={line.price == null ? "text-sm text-muted" : "font-medium text-akami"}>{line.price == null ? "No price" : linePrice(line)}</span>
          {each !== null && line.pieces !== 1 && <span className="block text-sm text-muted">{formatPrice(each)} a piece</span>}
        </span>
      </div>
      {seen.length > 1 && (
        <>
          <button type="button" className="link mt-1 min-h-8 text-sm text-muted" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide price history" : `Price on ${seen.length} days`}
          </button>
          {open && (
            <div className="mt-2">
              <PriceTimeline seen={seen} name={line.name} />
            </div>
          )}
        </>
      )}
    </li>
  );
}

function Sources({ page: { place } }: { page: PlacePage }) {
  return (
    <section aria-labelledby="sources" className="mt-10 border-t border-line pt-6">
      <h2 id="sources" className="font-medium">
        Where this comes from
      </h2>
      <ul className="mt-3 grid gap-2 text-sm text-muted">
        {place.evidence.map((why) => (
          <li key={why}>{why}</li>
        ))}
        {place.sources.map((source) => (
          <li key={`${source.source}${source.record}`}>
            <a href={SOURCES[source.source].url} target="_blank" rel="noopener noreferrer" className="link">
              {SOURCES[source.source].name}
              <span aria-hidden="true">&nbsp;↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            , {source.license}, checked {formatDate(source.checked)}
            {source.updated && `, last edited ${formatDate(source.updated)}`}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">{townOf(place)} is in {place.countyName}.</p>
    </section>
  );
}
