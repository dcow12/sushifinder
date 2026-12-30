"use client";

import Link from "next/link";
import { useId } from "react";
import type { components } from "@/lib/api-schema";
import { OpenNow } from "@/components/places/open-now";
import { formatDate, formatPrice } from "@/lib/format";
import { linePrice, townOf, type PlaceCard, type PlaceLine } from "@/lib/places";
import { useApi } from "@/lib/use-api";

type Feed = components["schemas"]["Feed"];

export function FeedView() {
  const { data, error, offline } = useApi<Feed>("/places/feed");
  const since = data ? formatDate(data.since) : "";
  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display max-w-[12ch] text-page">What’s new</h1>
      {!data ? (
        <p role="status" className="mt-6 text-lg font-light">
          {offline ? "The service is not running, so there is nothing to show right now." : error ? `The news could not be loaded. ${error}` : "Looking"}
        </p>
      ) : (
        <>
          <p className="quiet mt-6 max-w-[46ch] text-lead!">
            {data.menus} real menus, first read on {since}. Changes appear here when a menu is read again.
          </p>
          <div className="mt-14 grid gap-x-16 gap-y-16 lg:grid-cols-2">
            <Part title="Hard to find, on a menu now" empty="No menu lists a rare cut right now.">
              {data.rare.map(({ place, line }) => (
                <Dish key={line.id} place={place} line={line} price={linePrice(line)} />
              ))}
            </Part>
            <Part title="Price changes" empty={`No price has changed since ${since}.`}>
              {data.changes.map((change) => (
                <Dish
                  key={change.line.id}
                  place={change.place}
                  line={change.line}
                  price={
                    <>
                      {/* The note says "Down" or "Up" in words. The arrow is for the eye scanning the column. */}
                      <span aria-hidden="true">{change.now < change.before ? "↓ " : "↑ "}</span>
                      {formatPrice(change.now)}, was {formatPrice(change.before)}
                    </>
                  }
                  note={`${change.now < change.before ? "Down" : "Up"} between ${formatDate(change.beforeOn)} and ${formatDate(change.nowOn)}`}
                />
              ))}
            </Part>
            <Part title="New on a menu" empty={`No new dishes since ${since}.`}>
              {data.dishes.map(({ place, line }) => (
                <Dish key={line.id} place={place} line={line} price={linePrice(line)} note={`First seen ${formatDate(line.firstSeen)}`} />
              ))}
            </Part>
            <Part title="In season" empty="No menu marks a dish as seasonal right now.">
              {data.seasonal.map(({ place, line }) => (
                <Dish key={line.id} place={place} line={line} price={linePrice(line)} />
              ))}
            </Part>
            <Part title="New on the list" empty={`No restaurants added since ${since}.`}>
              {data.places.map((place) => (
                <li key={place.id} className="border-b border-line py-3">
                  <Link href={`/places/${place.id}`} className="link">
                    {place.name}
                  </Link>
                  <span className="block text-sm text-muted">
                    {townOf(place)}
                    <OpenNow hours={place.hours} />
                  </span>
                </li>
              ))}
            </Part>
            <Part title="Popular searches" empty="Not shown. Searches are not counted, so there is nothing honest to rank yet." />
          </div>
        </>
      )}
    </div>
  );
}

function Part({ title, empty, children }: { title: string; empty: string; children?: React.ReactNode[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="border-b border-soy pb-3 text-xl font-light">
        {title}
      </h2>
      {children?.length ? <ul>{children}</ul> : <p className="mt-4 text-muted">{empty}</p>}
    </section>
  );
}

function Dish({ place, line, price, note }: { place: PlaceCard; line: PlaceLine; price: React.ReactNode; note?: string }) {
  return (
    <li className="flex items-baseline justify-between gap-6 border-b border-line py-3">
      <span className="min-w-0 wrap-anywhere">
        {line.name}
        <span className="block text-sm text-muted">
          <Link href={`/places/${place.id}`} className="link">
            {place.name}
          </Link>
          , {townOf(place)}
          {/* A rare cut or a price drop is most useful to someone who can go now. */}
          <OpenNow hours={place.hours} />
          {note && `. ${note}`}
        </span>
      </span>
      <span className={`tabular shrink-0 text-right ${line.price == null ? "text-sm text-muted" : "font-medium text-akami"}`}>{price}</span>
    </li>
  );
}
