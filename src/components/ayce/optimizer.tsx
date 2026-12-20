"use client";

import { useMemo, useState } from "react";
import { Nigiri } from "@/components/art/nigiri";
import { getCut } from "@/lib/catalog";
import { formatDate, formatPrice, formatPriceShort } from "@/lib/format";
import { describeRules, optimize, type Appetite, type PackagePlan } from "@/lib/optimizer";
import { useCatalog } from "@/lib/use-catalog";
import { PayoffChart } from "./payoff-chart";

const START: Appetite = {
  pieces: 14,
  maxPerCut: 6,
  day: "weekend",
  maxDistance: null,
  budget: null,
  mustHave: null,
  leaveOut: [],
};

const PIECES = [6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36];
const PER_CUT = [2, 3, 4, 6, 8, 12];
const DISTANCES = [5, 10, 15, 20];
const BUDGETS = [40, 50, 60, 70, 80];

export function Optimizer() {
  const catalog = useCatalog();
  const [appetite, setAppetite] = useState(START);
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const update = (patch: Partial<Appetite>) => setAppetite({ ...appetite, ...patch });

  const { plans, ruledOut } = useMemo(() => optimize(catalog, appetite), [catalog, appetite]);
  const offered = useMemo(
    () =>
      [...new Set(catalog.ayceTiers.flatMap((t) => t.includes.map((i) => i.cut)))].sort((a, b) =>
        getCut(a).label.localeCompare(getCut(b).label),
      ),
    [catalog],
  );

  // Until a row is picked by hand, the best one is open.
  const open = chosen === undefined || (chosen && !plans.some((p) => p.tier.id === chosen)) ? plans[0]?.tier.id : chosen;
  const winners = plans.filter((p) => p.gain > 0).length;

  return (
    <>
      <form className="quiet mt-10 max-w-[34ch] leading-[1.55]! md:mt-14" onSubmit={(event) => event.preventDefault()}>
        I can eat{" "}
        <Blank label="Pieces" value={appetite.pieces} onChange={(v) => update({ pieces: Number(v) })}>
          {PIECES.map((n) => (
            <option key={n} value={n}>
              {n} pieces
            </option>
          ))}
        </Blank>{" "}
        on a{" "}
        <Blank label="Day" value={appetite.day} onChange={(v) => update({ day: v as Appetite["day"] })}>
          <option value="weekend">weekend</option>
          <option value="weekday">weekday</option>
        </Blank>
        , no more than{" "}
        <Blank label="Pieces of one kind" value={appetite.maxPerCut} onChange={(v) => update({ maxPerCut: Number(v) })}>
          {PER_CUT.map((n) => (
            <option key={n} value={n}>
              {n} of a kind
            </option>
          ))}
        </Blank>
        . I will go{" "}
        <Blank
          label="Distance"
          value={appetite.maxDistance ?? ""}
          onChange={(v) => update({ maxDistance: v ? Number(v) : null })}
        >
          <option value="">any distance</option>
          {DISTANCES.map((n) => (
            <option key={n} value={n}>
              up to {n} miles
            </option>
          ))}
        </Blank>{" "}
        and pay{" "}
        <Blank label="Budget" value={appetite.budget ?? ""} onChange={(v) => update({ budget: v ? Number(v) : null })}>
          <option value="">any price</option>
          {BUDGETS.map((n) => (
            <option key={n} value={n}>
              up to ${n}
            </option>
          ))}
        </Blank>
        . There has to be{" "}
        <Blank label="Must have" value={appetite.mustHave ?? ""} onChange={(v) => update({ mustHave: v || null })}>
          <option value="">nothing special</option>
          {offered.map((cut) => (
            <option key={cut} value={cut} disabled={appetite.leaveOut.includes(cut)}>
              {getCut(cut).label.toLowerCase()}
            </option>
          ))}
        </Blank>
        .
      </form>

      <fieldset className="mt-8">
        <legend className="text-muted">Leave off the plate</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {offered.map((cut) => {
            const on = appetite.leaveOut.includes(cut);
            return (
              <button
                key={cut}
                type="button"
                className="chip"
                data-on={on}
                aria-pressed={on}
                disabled={appetite.mustHave === cut}
                onClick={() =>
                  update({ leaveOut: on ? appetite.leaveOut.filter((c) => c !== cut) : [...appetite.leaveOut, cut] })
                }
              >
                {getCut(cut).label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <section aria-label="Packages" className="mt-16 md:mt-24">
        <p className="border-b border-soy pb-4 text-xl font-light" aria-live="polite">
          {plans.length === 0
            ? "No package fits all of that"
            : winners === 0
              ? `At ${appetite.pieces} pieces no package pays off. Ordering by the piece costs less.`
              : plans.length === 1
                ? `The one package that fits pays off at ${appetite.pieces} pieces`
                : `${winners} of ${plans.length} packages pay off at ${appetite.pieces} pieces`}
        </p>
        <ol>
          {plans.map((plan, index) => (
            <PackageRow
              key={plan.tier.id}
              plan={plan}
              rank={index + 1}
              appetite={appetite}
              open={plan.tier.id === open}
              onToggle={() => setChosen(plan.tier.id === open ? null : plan.tier.id)}
            />
          ))}
        </ol>
        {ruledOut.length > 0 && (
          <div className="mt-12 max-w-2xl">
            <h2 className="text-xl font-light">Ruled out</h2>
            <ul className="mt-3 text-muted">
              {ruledOut.map(({ tier, restaurant, reason }) => (
                <li key={tier.id} className="flex justify-between gap-6 border-t border-line py-2.5">
                  <span>
                    {restaurant.name}, {tier.name}
                  </span>
                  <span className="text-right text-soy">{reason}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}

/** A gap in the sentence. A native select, so it works with any keyboard or phone. */
function Blank({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className="blank">
      {children}
    </select>
  );
}

const signed = (value: number) => `${value < 0 ? "−" : "+"}${formatPrice(Math.abs(value))}`;

function payoffText({ breakEvenAt, running, gain }: PackagePlan): string {
  if (breakEvenAt !== null && breakEvenAt <= running.length) return `Paid for at piece ${breakEvenAt} of ${running.length}`;
  if (breakEvenAt !== null) return `${formatPrice(-gain)} short. It would take ${breakEvenAt} pieces`;
  return `${formatPrice(-gain)} short, and more pieces would not fix it`;
}

function PackageRow({
  plan,
  rank,
  appetite,
  open,
  onToggle,
}: {
  plan: PackagePlan;
  rank: number;
  appetite: Appetite;
  open: boolean;
  onToggle: () => void;
}) {
  const { tier, restaurant } = plan;
  const panel = `plan-${tier.id}`;
  return (
    <li className="border-b border-line">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={onToggle}
          className="sweep-row grid w-full grid-cols-[1fr_auto] items-end gap-x-6 gap-y-2 py-7 text-left sm:grid-cols-[2.25rem_1fr_auto]"
        >
          <span className="display tabular hidden self-start pt-1 text-2xl text-muted sm:block" aria-hidden="true">
            {rank}
          </span>
          <span className="min-w-0">
            <span className="display sweep block w-fit text-[clamp(2rem,4.6vw,4.25rem)] [--to:var(--color-glaze)]">
              {tier.name}
            </span>
            <span className="mt-2 block text-lg font-light">
              {restaurant.name}, <span className="whitespace-nowrap">{restaurant.distanceMi} mi</span>.{" "}
              {payoffText(plan)}
            </span>
          </span>
          <span className="text-right">
            <span className="display tabular block text-[clamp(2rem,4.6vw,4.25rem)]">{signed(plan.gain)}</span>
            <span className="mt-1.5 block text-sm text-muted">against {formatPriceShort(tier.price)}</span>
          </span>
        </button>
      </h2>
      <div id={panel} hidden={!open}>
        {open && <PlanDetail plan={plan} appetite={appetite} />}
      </div>
    </li>
  );
}

function PlanDetail({ plan, appetite }: { plan: PackagePlan; appetite: Appetite }) {
  const { tier, plate, running, unpriced, minutesPerPiece } = plan;
  const notes = [
    `${tier.timeLimitMinutes} minutes, so a piece every ${Math.round(minutesPerPiece * 10) / 10} minutes`,
    ...describeRules(tier),
    ...(running.length < appetite.pieces
      ? [`Stops at ${running.length} pieces, because nothing else fits ${appetite.maxPerCut} of a kind`]
      : []),
    ...(tier.excludes.length ? [`Not included: ${tier.excludes.map((c) => getCut(c).label).join(", ")}`] : []),
    ...(unpriced.length ? [`Included without a price by the piece, so not counted: ${unpriced.map((c) => getCut(c).label).join(", ")}`] : []),
  ];

  return (
    <div className="grid gap-12 pb-14 pt-2 sm:pl-[3.75rem] lg:grid-cols-[1.5fr_1fr] lg:gap-16">
      <PayoffChart key={plate.map((g) => `${g.cut}${g.pieces}`).join()} plan={plan} />
      <div>
        <table className="w-full">
          <caption className="text-left text-xl font-light">Order them like this</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Cut</th>
              <th scope="col">Pieces</th>
              <th scope="col">Worth</th>
            </tr>
          </thead>
          <tbody>
            {plate.map((group) => (
              <tr key={group.cut} className="border-b border-line">
                <th scope="row" className="py-2.5 text-left font-normal">
                  <span className="flex items-center gap-3">
                    <Nigiri neta={getCut(group.cut).neta} simple className="w-12 shrink-0" />
                    <span>
                      {getCut(group.cut).label}
                      {group.limit === group.pieces && <span className="block text-sm text-muted">all the package allows</span>}
                    </span>
                  </span>
                </th>
                <td className="display tabular px-3 text-right text-3xl">{group.pieces}</td>
                <td className="tabular text-right text-muted">{formatPrice(group.pieces * group.perPiece)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm text-muted">
          Sorted by what each piece costs on its own. A chef would start light and end fatty.
        </p>
        <ul className="mt-8 grid gap-1.5">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <blockquote className="mt-6 border-l-2 border-glaze pl-3 text-[0.9375rem]">{tier.menuText}</blockquote>
        <p className="mt-2 text-sm text-muted">Sample menu, last verified {formatDate(tier.lastVerified)}</p>
      </div>
    </div>
  );
}
