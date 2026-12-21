"use client";

import Link from "next/link";
import { Fragment, useRef } from "react";
import { Sushi } from "@/components/art/sushi";
import { getCut } from "@/lib/catalog";
import { formatAgo, formatPrice } from "@/lib/format";
import { markRead, refreshInbox, useInbox, type InboxEntry } from "@/lib/inbox";

/**
 * The inbox, drawn as the wall of wooden plates that names the day's fish in a
 * sushi bar. New matches face out. Read ones are turned over.
 */
export function PlateWall() {
  const { inbox } = useInbox();
  const entries = inbox?.entries ?? [];
  const heading = useRef<HTMLHeadingElement>(null);
  const turnOver = (ids?: string[]) => {
    // The button goes once its plate is turned, and focus should not go with it.
    heading.current?.focus({ preventScroll: true });
    void markRead(ids).catch(refreshInbox);
  };

  return (
    <section id="inbox" aria-labelledby="inbox-title" className="on-dark bg-soy pb-24 pt-16 text-blush md:pb-32 md:pt-24">
      <div className="wrap">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 id="inbox-title" ref={heading} tabIndex={-1} className="display outline-none text-section">
            {inbox?.unread ? `${inbox.unread} new on the wall` : entries.length ? "Nothing new" : "An empty wall"}
          </h2>
          {Boolean(inbox?.unread) && (
            <button type="button" className="btn btn-pale" onClick={() => turnOver()}>
              Turn all over
            </button>
          )}
        </div>
        {entries.length === 0 ? (
          <div className="mt-10">
            <div className="plate-rail" aria-hidden="true">
              {[0, 1, 2, 3].map((n) => (
                <span key={n} className={`plate-hook ${n > 1 ? "max-sm:hidden" : ""}`} />
              ))}
            </div>
            <p className="mt-10 max-w-lg text-lg font-light">
              Sushi bars hang a wooden plate for each fish they have today. A plate goes up here when a new menu line
              answers one of your alerts.
            </p>
          </div>
        ) : (
          <ol className="mt-10 grid grid-cols-[repeat(auto-fill,minmax(min(17.5rem,100%),1fr))] gap-y-12">
            {entries.map((entry) => (
              <Plate key={entry.id} entry={entry} onTurn={() => turnOver([entry.id])} />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

function Plate({ entry, onTurn }: { entry: InboxEntry; onTurn: () => void }) {
  const { result } = entry;
  return (
    <li className="plate-slot">
      <article className="plate" data-read={entry.read}>
        <h3 className="display plate-name">{result.title}</h3>
        <div className="flex min-w-0 flex-col">
          <Sushi neta={getCut(result.cut.id).neta} style={result.item.style} className="w-24" />
          <p className="display tabular mt-4 text-4xl">{formatPrice(result.perPiece)}</p>
          <p className="text-sm">a piece</p>
          <p className="mt-4 leading-snug">
            {result.restaurant.name}, {result.restaurant.distanceMi} mi
          </p>
          <blockquote className="mt-3 border-l-2 border-current pl-2.5 text-sm">{result.menuText}</blockquote>
          <p className="mt-3 text-sm">
            For{" "}
            {entry.alerts.map((query, index) => (
              <Fragment key={query}>
                {index > 0 && " and "}
                <Link href={`/demo/search?q=${encodeURIComponent(query)}`} className="link hover:text-current">
                  {query}
                </Link>
              </Fragment>
            ))}
            , {formatAgo(entry.createdAt, new Date())}
          </p>
          {!entry.read && (
            <div className="mt-auto pt-5">
              <button
                type="button"
                className="chip hover:bg-soy hover:text-shari"
                onClick={onTurn}
              >
                Turn over<span className="sr-only">, mark {result.title} as read</span>
              </button>
            </div>
          )}
        </div>
      </article>
    </li>
  );
}
