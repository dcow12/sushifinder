"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Nigiri } from "@/components/art/nigiri";
import { Blank } from "@/components/blank";
import { Source } from "@/components/omakase/ayce-places";
import { OpenNow } from "@/components/places/open-now";
import { WhereField } from "@/components/places/where-field";
import { getCut } from "@/lib/catalog";
import { formatPrice, formatPriceShort, midSentence, plural } from "@/lib/format";
import { namePicks, PICK_NOTES, pickGroups } from "@/lib/omakase";
import { MOST_CUTS, writeOrder } from "@/lib/order";
import { BUDGETS, choices, hungerPath, hungerRequest, MILES, payoffNote, payoffs, PIECES, readHunger, spread, type Hunger, type Passed, type Payoff } from "@/lib/payoff";
import { offerLimits, quote, townOf } from "@/lib/places";
import { toast } from "@/lib/toast";
import { useApi } from "@/lib/use-api";
import { useSpot } from "@/lib/use-spot";
import type { WorthAnswer } from "@/lib/worth";

/** Which real set price pays off for an appetite, counted at prices a menu states. */
export function RealOptimizer() {
  const spot = useSpot();
  const hunger = readHunger(useSearchParams());
  const { data, loading, error, offline } = useApi<WorthAnswer>(hungerRequest(hunger, spot), 250);
  // Everything asked lives in the address, so it can be shared and survives a reload.
  const go = (patch: Partial<Hunger>) => window.history.replaceState(null, "", hungerPath({ ...hunger, ...patch }));
  const { fits, passed } = payoffs(data?.places ?? [], hunger);
  const paid = fits.filter((fit) => fit.after !== null && fit.after <= hunger.pieces).length;
  const located = data?.where?.kind === "point";

  return (
    <>
      <form className="quiet mt-10 max-w-[34ch] leading-[1.55]! md:mt-14" onSubmit={(event) => event.preventDefault()}>
        I can eat{" "}
        <Blank label="Pieces" value={hunger.pieces} onChange={(value) => go({ pieces: Number(value) })}>
          {PIECES.map((count) => (
            <option key={count} value={count}>
              {count} pieces
            </option>
          ))}
        </Blank>{" "}
        on a{" "}
        <Blank label="Day" value={hunger.day} onChange={(value) => go({ day: value as Hunger["day"] })}>
          <option value="weekend">weekend</option>
          <option value="weekday">weekday</option>
        </Blank>{" "}
        for{" "}
        <Blank label="Meal" value={hunger.meal ?? ""} onChange={(value) => go({ meal: (value || null) as Hunger["meal"] })}>
          <option value="">any meal</option>
          <option value="lunch">lunch</option>
          <option value="dinner">dinner</option>
        </Blank>{" "}
        and pay{" "}
        <Blank label="Budget" value={hunger.budget ?? ""} onChange={(value) => go({ budget: value ? Number(value) : null })}>
          <option value="">any price</option>
          {BUDGETS.map((price) => (
            <option key={price} value={price}>
              up to ${price}
            </option>
          ))}
        </Blank>
        {located && (
          <>
            , going{" "}
            <Blank label="Distance" value={hunger.miles ?? ""} onChange={(value) => go({ miles: value ? Number(value) : null })}>
              <option value="">any distance</option>
              {MILES.map((miles) => (
                <option key={miles} value={miles}>
                  up to {miles} miles
                </option>
              ))}
            </Blank>
          </>
        )}
        .
      </form>

      <fieldset className="mt-10">
        <legend className="text-muted">Fish I would eat, in turn</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {choices(hunger.fish).map((cut) => {
            const on = hunger.fish.includes(cut);
            const full = !on && hunger.fish.length >= MOST_CUTS;
            return (
              // Not disabled when full: a disabled button drops out of the tab order and says nothing.
              <button
                key={cut}
                type="button"
                className={`chip min-h-11 ${full ? "opacity-60" : ""}`}
                data-on={on}
                aria-pressed={on}
                onClick={() =>
                  full
                    ? toast(`Up to ${MOST_CUTS} fish at once. Take one off to add ${midSentence(getCut(cut).label)}.`)
                    : go({ fish: on ? hunger.fish.filter((other) => other !== cut) : [...hunger.fish, cut] })
                }
              >
                {getCut(cut).label}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="mt-8 max-w-md">
        <WhereField near={hunger.near ?? ""} label={data?.where?.label ?? null} located={spot !== null && !hunger.near} onNear={(near) => go({ near })} />
      </div>

      <section aria-label="Set prices" className="mt-16 md:mt-20" aria-busy={loading}>
        <p className="border-b border-soy pb-4 text-xl font-light" aria-live="polite">
          {hunger.fish.length === 0
            ? "Pick a fish to start"
            : !data || loading
              ? error
                ? offline
                  ? "The service is not running, so prices cannot be compared right now"
                  : error
                : "Reading the menus"
              : fits.length === 0
                ? "No set price we read fits all of that"
                : `${paid} of ${plural(fits.length, "set price")} would pay off at ${hunger.pieces} pieces, if ${paid === 1 ? "it covers" : "they cover"} your fish`}
        </p>
        {data && hunger.fish.length > 0 && (
          <>
            <p className="mt-3 max-w-2xl text-muted">
              Pieces are counted at the restaurant’s own prices, or at the nearest menu that prices all of these fish. Whose prices are used moves a restaurant up or down this list: next to an expensive menu, a set price pays off sooner. No menu says which fish its set price covers, so ask first.
            </p>
            {/* The last answer stays while the next loads, faded, since it was worked out for other fish or another place. */}
            <ol className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
              {fits.map((fit) => (
                <Row key={fit.offer.id} fit={fit} hunger={hunger} />
              ))}
            </ol>
            <Rest passed={passed} unpriced={data.unpriced} area={data.where && data.where.kind !== "point" ? data.where.label : null} />
          </>
        )}
      </section>
    </>
  );
}

function Row({ fit, hunger }: { fit: Payoff; hunger: Hunger }) {
  const { offer, held, after, worth, ask, found } = fit;
  const { place, picks } = found;
  const line = held?.quote.items[0]?.line;
  const menu = held?.quote.place.formats?.byPiece?.channel === "takeout" ? "take-out prices" : "prices";
  return (
    <li className="grid gap-x-12 gap-y-5 border-b border-line py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="min-w-0 wrap-anywhere">
        <div className="flex items-start justify-between gap-6">
          <h2 className="display text-card">
            <Link href={`/places/${place.id}`} className="sweep inline-block [--to:var(--color-glaze)]">
              {place.name}
            </Link>
          </h2>
          <p className="display tabular shrink-0 text-card text-glaze">{formatPriceShort(offer.price)}</p>
        </div>
        <p className="mt-1 text-muted">
          {townOf(place)}
          {place.distanceMi != null && `, ${place.distanceMi} mi`}
          <OpenNow hours={place.hours} />. {offer.name}
          {offerLimits(offer).map((limit) => `, ${limit}`)}
        </p>
        {ask && <p className="mt-1 font-medium">{ask}</p>}
        <blockquote className="mt-3 border-l-2 border-glaze pl-3 text-sm font-light">{quote(offer.menuText, 160)}</blockquote>
        <Source url={offer.url} date={offer.readOn} text="Set price" />
      </div>
      <div className="min-w-0 wrap-anywhere">
        <p className="text-xl">{payoffNote(fit, hunger.pieces)}</p>
        {held && (
          <>
            {after !== null && <Pieces fish={hunger.fish} pieces={hunger.pieces} after={after} />}
            <p className="mt-3 text-muted">
              {hunger.pieces} pieces cost about {formatPrice(worth!)} at {held.own ? `its own ${menu}` : `the ${menu} of ${held.quote.place.name}, ${held.quote.place.distanceMi} mi from there`}.
            </p>
            {line && <Source url={line.url} date={line.readOn} text={held.own ? "Menu" : `Menu of ${held.quote.place.name}`} />}
          </>
        )}
        <ul className="mt-3 text-sm">
          {pickGroups(picks).map(({ state, cuts }) => (
            <li key={state} className={state === "included" || state === "listed" ? "font-medium" : "text-muted"}>
              {PICK_NOTES[state]}: {namePicks(cuts.map((cut) => ({ cut })))}
            </li>
          ))}
        </ul>
        <Link href={`/ayce?${new URLSearchParams({ at: place.id, want: writeOrder(spread(hunger.fish, hunger.pieces)) })}`} className="link mt-3 inline-block">
          Check an exact order here
        </Link>
      </div>
    </li>
  );
}

/** The appetite piece by piece. The ones past the set price stand on a blue line, the ones still missing are faint. */
function Pieces({ fish, pieces, after }: { fish: Hunger["fish"]; pieces: number; after: number }) {
  const shown = Math.min(Math.max(pieces, after), 40);
  return (
    <div className="mt-3 flex flex-wrap gap-x-1 gap-y-2" aria-hidden="true">
      {Array.from({ length: shown }, (_, i) => (
        <span key={i} className={`border-b-4 pb-0.5 ${i >= pieces ? "border-line opacity-30 grayscale" : i >= after ? "border-glaze" : "border-akami"}`}>
          <Nigiri neta={getCut(fish[i % fish.length]).neta} simple className="w-8 sm:w-9" />
        </span>
      ))}
    </div>
  );
}

function Rest({ passed, unpriced, area }: { passed: Passed[]; unpriced: number; area: string | null }) {
  return (
    <div className="mt-10 max-w-2xl">
      {passed.length > 0 && (
        <details>
          <summary className="link w-fit cursor-pointer">
            {plural(passed.length, "set price")} {passed.length === 1 ? "does" : "do"} not fit
          </summary>
          <ul className="mt-3">
            {passed.map(({ found, offer, reason }) => (
              <li key={offer.id} className="flex items-baseline justify-between gap-6 border-b border-line py-3">
                <span className="min-w-0 wrap-anywhere">
                  <Link href={`/places/${found.place.id}`} className="link">
                    {found.place.name}
                  </Link>{" "}
                  <span className="text-muted">
                    {townOf(found.place)}. {offer.name}, {formatPriceShort(offer.price)}
                  </span>
                </span>
                <span className="shrink-0 text-sm text-muted">{reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {unpriced > 0 && (
        <p className="mt-4 text-muted">
          {plural(unpriced, "more restaurant")} {area ? `in ${area} ` : ""}
          {unpriced === 1 ? "has" : "have"} confirmed all you can eat, but we could not read a set price.
        </p>
      )}
      <p className="mt-4 text-muted">Adult prices before tax and tip, read by software and not checked by a person.</p>
    </div>
  );
}
