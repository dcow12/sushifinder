"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Nigiri } from "@/components/art/nigiri";
import { Citation } from "@/components/citation";
import { comparePlan, piecePrices, type Plan, type TierComparison } from "@/lib/ayce";
import { getCut } from "@/lib/catalog";
import { formatPrice, formatPriceShort, midSentence, plural } from "@/lib/format";
import { comparePlaces, describeRules, type PlaceComparison } from "@/lib/optimizer";
import type { Restaurant } from "@/lib/types";
import { useCatalog } from "@/lib/use-catalog";

const PRESETS: { label: string; plan: Plan }[] = [
  { label: "Light, 8 pieces", plan: { salmon: 4, hamachi: 2, tamago: 2 } },
  { label: "Hungry, 18 pieces", plan: { akami: 6, salmon: 6, hamachi: 4, unagi: 2 } },
  { label: "All about toro", plan: { otoro: 4, chutoro: 4, akami: 4, uni: 2 } },
];

const MAX_PIECES = 40;

export function Calculator() {
  const asked = useSearchParams().get("at");
  const catalog = useCatalog();
  const withPackages = useMemo(
    () =>
      catalog.restaurants
        .filter((r) => catalog.ayceTiers.some((t) => t.restaurantId === r.id))
        .sort((a, b) => a.distanceMi - b.distanceMi),
    [catalog],
  );
  const [picked, setPicked] = useState(asked);
  const restaurant = withPackages.find((r) => r.id === picked) ?? withPackages[0];
  const restaurantId = restaurant.id;
  const [plan, setPlan] = useState<Plan>(PRESETS[1].plan);

  const { menu, prices, tiers } = useMemo(() => {
    const menu = catalog.items.filter((i) => i.restaurantId === restaurantId);
    return {
      menu,
      prices: [...piecePrices(menu)],
      tiers: catalog.ayceTiers.filter((t) => t.restaurantId === restaurantId),
    };
  }, [catalog, restaurantId]);
  const places = useMemo(() => comparePlaces(catalog, plan), [catalog, plan]);

  const result = comparePlan(tiers, menu, plan);
  const ordered = prices.flatMap(([cut]) => Array.from({ length: plan[cut] ?? 0 }, () => cut));
  const missing = Object.keys(plan).filter((cut) => plan[cut] > 0 && !prices.some(([c]) => c === cut));
  const set = (cut: string, pieces: number) => setPlan({ ...plan, [cut]: Math.min(MAX_PIECES, Math.max(0, pieces)) });

  return (
    <>
      <div className="grid gap-14 lg:grid-cols-[1fr_1.05fr] lg:gap-20">
        <div className="[&_:is(button,input,label)]:scroll-mb-24">
          <fieldset>
            <legend className="text-xl font-light">Where</legend>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {withPackages.map((r) => (
                <label key={r.id} className="chip min-h-14 justify-start has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-glaze" data-on={r.id === restaurantId}>
                  <input
                    type="radio"
                    name="restaurant"
                    value={r.id}
                    checked={r.id === restaurantId}
                    onChange={() => setPicked(r.id)}
                    className="sr-only"
                  />
                  <span className="wrap-anywhere">
                    {r.name.replace("Sushi ", "")}
                    <span className="block text-sm font-normal opacity-75">{r.distanceMi} mi</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-10 flex flex-wrap items-center gap-2">
            <p className="w-full text-xl font-light">What you plan to eat</p>
            {PRESETS.map((preset) => (
              <button key={preset.label} type="button" className="chip" onClick={() => setPlan(preset.plan)}>
                {preset.label}
              </button>
            ))}
            <button type="button" className="chip" onClick={() => setPlan({})}>
              Clear
            </button>
          </div>

          <ul className="mt-4">
            {prices.map(([cut, price]) => {
              const { label, neta } = getCut(cut);
              const count = plan[cut] ?? 0;
              return (
                <li
                  key={cut}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-2.5 sm:gap-x-4"
                >
                  <Nigiri neta={neta} simple className="w-[clamp(2.5rem,100vw-17.5rem,4.5rem)] shrink-0" />
                  <span className="min-w-0 flex-1 basis-20">
                    <span className="block text-lg leading-tight">{label}</span>
                    <span className="tabular text-sm text-muted">{formatPrice(price)} a piece</span>
                  </span>
                  <span className="ml-auto flex items-center">
                    <StepButton label={`One less ${label}`} disabled={count === 0} onClick={() => set(cut, count - 1)}>
                      &minus;
                    </StepButton>
                    <input
                      name={`pieces-${cut}`}
                      autoComplete="off"
                      aria-label={`Pieces of ${label}`}
                      inputMode="numeric"
                      value={count}
                      onFocus={(event) => event.target.select()}
                      onChange={(event) => set(cut, Number(event.target.value.replace(/\D/g, "")) || 0)}
                      className="display tabular h-11 w-12 bg-transparent text-center text-3xl"
                    />
                    <StepButton
                      label={`One more ${label}`}
                      disabled={count >= MAX_PIECES}
                      onClick={() => set(cut, count + 1)}
                    >
                      +
                    </StepButton>
                  </span>
                </li>
              );
            })}
          </ul>
          {prices.length > 0 && missing.length > 0 && (
            <p className="mt-4 text-muted">
              Not on the menu here, so left out: {missing.map((cut) => getCut(cut).label).join(", ")}
            </p>
          )}
          {ordered.length > 0 && (
            // On a phone the comparison is below the whole list, so the answer follows along.
            <a
              href="#comparison"
              className="sticky bottom-0 -mx-[var(--gutter)] mt-6 flex flex-wrap items-baseline justify-between gap-x-4 bg-soy px-[var(--gutter)] pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3.5 text-shari lg:hidden"
            >
              <span className="display text-2xl wrap-anywhere">{result.best ? `${result.best.tier.name} wins` : "Order by the piece"}</span>
              <span className="tabular whitespace-nowrap">
                {formatPrice(result.best?.ayceTotal ?? result.alaCarteTotal)} for {plural(ordered.length, "piece")}
              </span>
            </a>
          )}
        </div>

        <div className="lg:sticky lg:top-24 lg:self-start">
          <section id="comparison" className="scroll-mt-20 bg-shari p-5 sm:p-8" aria-label="Comparison">
            {prices.length === 0 ? (
              <>
                <p className="display text-6xl">No prices by the piece</p>
                <p className="mt-4 max-w-sm text-lg font-light">
                  This menu only lists packages, so there is nothing to weigh them against.
                </p>
              </>
            ) : ordered.length === 0 ? (
              <>
                <p className="display text-6xl">Empty board</p>
                <p className="mt-4 max-w-sm text-lg font-light">Add a few pieces and the comparison appears here.</p>
              </>
            ) : (
              <>
                <div
                  className="flex min-h-20 flex-wrap gap-x-1 gap-y-2 border-b-[10px] border-[#d9a877] pb-1"
                  aria-hidden="true"
                >
                  {ordered.slice(0, 48).map((cut, index) => (
                    <Nigiri key={`${cut}-${index}`} neta={getCut(cut).neta} simple className="place w-12 sm:w-14" />
                  ))}
                </div>
                <div aria-live="polite">
                  <p className="display mt-7 text-section">
                    {result.best ? `${result.best.tier.name} wins` : "Order by the piece"}
                  </p>
                  <p className="mt-3 text-lg font-light">
                    {result.best
                      ? `It saves ${formatPrice(result.best.savings)} on these ${ordered.length} pieces.`
                      : `No package beats ${formatPrice(result.alaCarteTotal)} for ${plural(ordered.length, "piece")}.`}
                  </p>
                </div>
                <Bars alaCarte={result.alaCarteTotal} comparisons={result.comparisons} bestId={result.best?.tier.id} />
              </>
            )}
          </section>

          <div className="mt-8">
            {(prices.length > 0 ? result.comparisons : []).map((comparison) => (
              <TierNotes key={comparison.tier.id} comparison={comparison} restaurant={restaurant} />
            ))}
          </div>
        </div>
      </div>
      {places.length > 0 && <Elsewhere places={places} current={restaurantId} />}
    </>
  );
}

function Elsewhere({ places, current }: { places: PlaceComparison[]; current: string }) {
  return (
    <section className="mt-24 md:mt-32">
      <h2 className="display text-section">The same order elsewhere</h2>
      <ol className="dim-list mt-8">
        {places.slice(0, 8).map((place) => (
          <li
            key={place.restaurant.id}
            className="grid grid-cols-[1fr_auto] items-baseline gap-x-6 border-t border-line py-4"
          >
            <span className="text-xl font-light wrap-anywhere">
              {place.restaurant.name}, <span className="whitespace-nowrap">{place.restaurant.distanceMi} mi</span>
              {place.restaurant.id === current && <span className="text-muted"> (the one above)</span>}
            </span>
            <span className={`display tabular text-right text-4xl ${place.best ? "text-glaze" : "text-akami"}`}>
              {formatPrice(place.total)}
            </span>
            <span className="text-muted">
              {place.missing.length > 0
                ? `Without ${place.missing.map((cut) => midSentence(getCut(cut).label)).join(", ")}`
                : "Has everything"}
            </span>
            <span className="text-right text-sm text-muted">{place.best ? place.best.tier.name : "by the piece"}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Stays focusable at its limit, so the keyboard does not lose its place at zero. */
function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className="grid size-11 place-items-center rounded-md border border-soy text-2xl leading-none transition-colors hover:bg-soy hover:text-shari aria-disabled:pointer-events-none aria-disabled:opacity-25"
      aria-disabled={disabled}
      onClick={disabled ? undefined : onClick}
    >
      {children}
    </button>
  );
}

function Bars({ alaCarte, comparisons, bestId }: { alaCarte: number; comparisons: TierComparison[]; bestId?: string }) {
  const max = Math.max(alaCarte, ...comparisons.map((c) => c.ayceTotal));
  const share = (value: number) => `${(value / max) * 100}%`;
  return (
    <dl className="mt-8 grid gap-5">
      <div>
        <dt className={bestId ? "" : "font-medium"}>By the piece</dt>
        <dd className="mt-1 flex items-center gap-3">
          <span className="flex h-7 flex-1">
            <span className="bg-akami" style={{ width: share(alaCarte) }} />
          </span>
          <span className="tabular w-20 text-right font-medium text-akami">{formatPrice(alaCarte)}</span>
        </dd>
      </div>
      {comparisons.map((c) => (
        <div key={c.tier.id}>
          <dt className={c.tier.id === bestId ? "font-medium" : ""}>
            {c.tier.name}, {formatPriceShort(c.tier.price)}
            {c.extrasTotal > 0 && <span className="text-muted"> plus {formatPrice(c.extrasTotal)} not covered</span>}
          </dt>
          <dd className="mt-1 flex items-center gap-3">
            <span className="flex h-7 flex-1 gap-0.5">
              <span className="bg-glaze" style={{ width: share(c.tier.price) }} />
              {c.extrasTotal > 0 && <span className="bg-akami" style={{ width: share(c.extrasTotal) }} />}
            </span>
            <span className="tabular w-20 text-right font-medium text-glaze">{formatPrice(c.ayceTotal)}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function breakEvenText(c: TierComparison): string {
  if (c.piecesToBreakEven === 0)
    return `Pays for itself: the covered pieces would cost ${formatPrice(c.coveredValue)} one by one.`;
  if (c.piecesToBreakEven === null)
    return "Cannot break even with this plan, because nothing in it is covered without a limit.";
  return `Breaks even after ${c.piecesToBreakEven} more covered ${c.piecesToBreakEven === 1 ? "piece" : "pieces"} at your average price. You are ${formatPrice(c.tier.price - c.coveredValue)} short.`;
}

function TierNotes({ comparison: c, restaurant }: { comparison: TierComparison; restaurant: Restaurant }) {
  const uncovered = c.lines.filter((l) => l.extra > 0);
  return (
    <section className="border-t border-line py-6">
      <h2 className="text-xl font-light text-glaze wrap-anywhere">{c.tier.name}</h2>
      <p className="mt-2">{breakEvenText(c)}</p>
      {uncovered.length > 0 && (
        <ul className="mt-2 text-muted">
          {uncovered.map((line) => (
            <li key={line.cut.id}>
              {line.reason === "limit"
                ? `${line.cut.label}: only ${line.covered} included, ${line.extra} extra for ${formatPrice(line.extra * line.perPiece)}`
                : `${line.cut.label}: not included, ${line.extra} for ${formatPrice(line.extra * line.perPiece)}`}
            </li>
          ))}
        </ul>
      )}
      <blockquote className="mt-4 border-l-2 border-glaze pl-3 text-base">{c.tier.menuText}</blockquote>
      <p className="mt-2 text-sm text-muted">
        <Citation restaurant={restaurant} lastVerified={c.tier.lastVerified} />.
        {c.tier.timeLimitMinutes && ` ${c.tier.timeLimitMinutes} minute limit.`}
        {describeRules(c.tier).map((rule) => ` ${rule}.`)}
      </p>
    </section>
  );
}
