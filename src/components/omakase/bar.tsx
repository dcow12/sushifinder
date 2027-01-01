"use client";

import Link from "next/link";
import { formatPrice, formatPriceShort, plural } from "@/lib/format";
import { lowestOffer, namePicks, offerCatch, type AycePlace, type Bill, type Way } from "@/lib/omakase";

/** Stays at the bottom of the screen: whose prices, the total, and a way back. */
export function Bar({
  way,
  pieces,
  bill,
  places,
  loading,
  failed,
  said,
  onUndo,
  onResults,
}: {
  way: Way;
  pieces: number;
  bill: Bill | null;
  places: AycePlace[] | null;
  loading: boolean;
  /** Why there is nothing to show, in a few words. */
  failed: string | null;
  said: { text: string; problem?: boolean };
  onUndo: (() => void) | null;
  onResults: () => void;
}) {
  const offer = places ? lowestOffer(places) : null;
  return (
    <div className="plate-bar on-dark" data-way={way}>
      <p role="status" className={said.problem ? "plate-bar-problem" : "sr-only"}>
        {said.text}
      </p>
      <div className="plate-bar-who" aria-busy={loading}>
        {pieces === 0 ? (
          <p>Nothing on the plate</p>
        ) : failed ? (
          <p>{failed}</p>
        ) : loading ? (
          <p>{way === "piece" ? "Adding it up" : "Looking for places"}</p>
        ) : way === "piece" ? (
          bill ? <Whose bill={bill} onResults={onResults} /> : <p>No menu lists this</p>
        ) : (
          <>
            <p className="line-clamp-2">
              {offer ? (
                <>
                  <span className="max-sm:sr-only">Lowest set price at </span>
                  <Link href={`/places/${offer.place.id}`} className="font-medium underline underline-offset-4">
                    {offer.place.name}
                  </Link>
                  , {offer.offer.name}
                </>
              ) : (
                "No set price found here"
              )}
            </p>
            <p className="plate-bar-note">
              {offer && `${offerCatch(offer.picks)}. `}
              <button type="button" className="plate-bar-more" onClick={onResults}>
                {places?.length ? `See ${plural(places.length, "place")}` : "Look farther"}
              </button>
            </p>
          </>
        )}
      </div>
      <p className="display tabular plate-bar-total" data-old={loading || undefined}>
        {pieces === 0 || failed ? "" : way === "piece" ? (bill?.total != null ? formatPrice(bill.total) : loading ? "" : "No total") : offer ? formatPriceShort(offer.offer.price) : ""}
      </p>
      {/* Marked unavailable rather than disabled, so focus stays here after the last undo. */}
      {/* The page also undoes with Ctrl+Z or ⌘Z, which nothing said. The tooltip and aria-keyshortcuts say it now. */}
      <button
        type="button"
        id="plate-undo"
        className="chip chip-dark min-h-11"
        aria-disabled={!onUndo}
        aria-keyshortcuts="Control+Z Meta+Z"
        title="Undo (Ctrl+Z or ⌘Z)"
        onClick={onUndo ?? undefined}
      >
        Undo
      </button>
    </div>
  );
}

function Whose({ bill: { quote, complete, gaps, lost }, onResults }: { bill: Bill; onResults: () => void }) {
  return (
    <>
      <p className="line-clamp-2">
        <span className="max-sm:sr-only">Prices from </span>
        <Link href={`/places/${quote.place.id}`} className="font-medium underline underline-offset-4">
          {quote.place.name}
        </Link>
      </p>
      <p className="plate-bar-note">
        {lost && "Your restaurant is not among the best matches now. "}
        {!complete && `Without ${namePicks(gaps)}. `}
        <button type="button" className="plate-bar-more" onClick={onResults}>
          Change restaurant
        </button>
      </p>
    </>
  );
}
