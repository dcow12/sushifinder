"use client";

import Link from "next/link";
import { useState } from "react";
import { OpenNow } from "@/components/places/open-now";
import { ClaimSource } from "@/components/places/ordering";
import { formatDate, formatPriceShort, isStale, plural } from "@/lib/format";
import { ayceGroups, namePicks, PICK_NOTES, pickGroups, type AyceAnswer, type AyceGroup, type AycePlace } from "@/lib/omakase";
import { ordering } from "@/lib/ordering";
import { offerLimits, quote, safeUrl, townOf } from "@/lib/places";
import { useToday } from "@/lib/use-today";

const FIRST = 6;

/** Real restaurants with all you can eat, by how much is known about the fish on this plate. */
export function AycePlaces({ answer, onEverywhere }: { answer: AyceAnswer; onEverywhere: () => void }) {
  const { places, beyond, where } = answer;
  const spot = where ? ` ${where.kind === "point" ? "near" : "in"} ${where.label}` : "";
  return (
    <>
      <h2 className="border-b border-glaze pb-3 text-xl font-light">
        {places.length ? `${plural(places.length, "restaurant")} with all you can eat${spot}` : `No confirmed all you can eat${spot}`}
      </h2>
      {places.length === 0 && (
        <p className="mt-3 max-w-2xl text-muted">
          There may be some we could not confirm.{" "}
          <button type="button" className="link" onClick={onEverywhere}>
            Look everywhere
          </button>
        </p>
      )}
      {ayceGroups(places).map((group) => (
        <Group key={group.answer} group={group} />
      ))}
      {beyond.length > 0 && <Group group={{ answer: "unknown", title: "Farther away", note: "The nearest ones past 10 miles", places: beyond }} />}
    </>
  );
}

function Group({ group: { title, note, places } }: { group: AyceGroup }) {
  const [all, setAll] = useState(false);
  const shown = all ? places : places.slice(0, FIRST);
  return (
    <section className="mt-10">
      <h3 className="text-lg font-medium">{title}</h3>
      <p className="max-w-2xl text-muted">{note}</p>
      <ol className="mt-3 border-t border-line">
        {shown.map((place) => (
          <Row key={place.place.id} found={place} />
        ))}
      </ol>
      {places.length > shown.length && (
        <button type="button" className="chip mt-4 min-h-11" onClick={() => setAll(true)}>
          Show all {places.length}
        </button>
      )}
    </section>
  );
}

function Row({ found: { place, picks, packages } }: { found: AycePlace }) {
  const claim = place.formats?.ayce;
  const { confirmed } = ordering(place.formats);
  return (
    <li className="grid gap-x-8 gap-y-3 border-b border-line py-5 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,auto)]">
      <div className="min-w-0 wrap-anywhere">
        <h4 className="display text-2xl">
          <Link href={`/places/${place.id}`} className="sweep inline-block [--to:var(--color-glaze)]">
            {place.name}
          </Link>
        </h4>
        <p className="mt-1">
          {townOf(place)}
          {place.distanceMi != null && `, ${place.distanceMi} mi`}
          <OpenNow hours={place.hours} />
        </p>
        <ul className="mt-2">
          {pickGroups(picks).map(({ state, cuts }) => (
            <li key={state} className={state === "included" || state === "listed" ? "font-medium" : "text-muted"}>
              {PICK_NOTES[state]}: {namePicks(cuts.map((cut) => ({ cut })))}
            </li>
          ))}
        </ul>
        <MenuRead found={{ place, picks }} />
        {claim && (
          <p className="mt-2 text-sm text-muted">
            {confirmed && `${confirmed}. `}
            <q className="[quotes:'“'_'”']">{quote(claim.quote, 100)}</q> <ClaimSource claim={claim} />
          </p>
        )}
      </div>
      <ul className="sm:text-right">
        {packages.map((offer) => (
          <li key={offer.id} className="mb-2">
            <span className="display tabular text-2xl text-glaze">{formatPriceShort(offer.price)}</span>
            <span className="block text-sm text-muted">
              {offer.name}
              {offerLimits(offer).map((limit) => `, ${limit}`)}
              {offer.excludes?.length ? `, without ${namePicks(offer.excludes.map((cut) => ({ cut })))}` : ""}
            </span>
            <Source url={offer.url} date={offer.readOn} text="Price" />
          </li>
        ))}
        {packages.length === 0 && <li className="text-sm text-muted">No set price found</li>}
      </ul>
    </li>
  );
}

/** Where the fish was read. Only when a line of the menu names one. */
function MenuRead({ found: { picks } }: { found: Pick<AycePlace, "place" | "picks"> }) {
  const line = picks.find((pick) => pick.line)?.line;
  return line ? <Source url={line.url} date={line.readOn} text="Menu" /> : null;
}

/** Which page a price or a dish was read on, and when. */
export function Source({ url, date, text }: { url: string; date: string; text: string }) {
  const today = useToday();
  const link = safeUrl(url);
  return (
    <span className="block text-sm text-muted">
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="link">
          {text}
          <span aria-hidden="true">&nbsp;↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        text
      )}{" "}
      read <time dateTime={date}>{formatDate(date)}</time>
      {isStale(date, today) && <span className="font-medium text-akami">. Ask before you go</span>}
    </span>
  );
}
