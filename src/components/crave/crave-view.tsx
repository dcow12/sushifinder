"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Nigiri } from "@/components/art/nigiri";
import { OpenNow } from "@/components/places/open-now";
import { Pick } from "@/components/places/pick";
import { WhereField } from "@/components/places/where-field";
import { cuts, getCut } from "@/lib/catalog";
import { cravePath, cutOf, PREPARATIONS, wishNote, type CraveAnswer, type Nearest } from "@/lib/crave";
import { formatDate, formatPrice, plural } from "@/lib/format";
import { linePrice, townOf } from "@/lib/places";
import type { CutId } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { useSpot } from "@/lib/use-spot";
import { MILES, PRICES } from "@/lib/watches";

const OFFERED = ["otoro", "uni", "salmon", "hamachi", "hotate", "unagi", "amaebi", "ikura"] as CutId[];
const BY_NAME = [...cuts].sort((a, b) => a.label.localeCompare(b.label)).map((c): [string, string] => [c.id, c.label]);

export function CraveView() {
  const params = useSearchParams();
  const spot = useSpot();
  const cut = cutOf(params);
  const near = params.get("near");
  const style = params.get("style") ?? "";
  const { data, loading, error, offline } = useApi<CraveAnswer>(cravePath(params, spot), 200);
  // An area like a county is searched as a whole, so there is nothing to measure from.
  const placed = data ? data.where?.kind === "point" : Boolean(near || spot);

  const go = (patch: Record<string, string | null>) => {
    const query = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) query.set(key, value);
      else query.delete(key);
    }
    window.history.replaceState(null, "", `/crave${query.size ? `?${query}` : ""}`);
  };

  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display max-w-[14ch] text-page">Exactly that bite</h1>
      <p className="quiet mt-6 max-w-[44ch] text-lead!">Say what you want down to the piece. If nobody has it, you see who comes closest.</p>

      <div className="mt-12 grid gap-14 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:gap-20">
        <section aria-label="Your craving" className="lg:sticky lg:top-24 lg:self-start">
          <div className="flex min-h-24 items-end justify-between gap-4 border-b border-soy pb-3">
            <p className="display text-card">{cut ? getCut(cut).label : "Which fish?"}</p>
            {cut && <Nigiri neta={getCut(cut).neta} simple className="w-28 shrink-0" />}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {OFFERED.map((id) => (
              <button key={id} type="button" className="chip min-h-11" data-on={id === cut} aria-pressed={id === cut} onClick={() => go({ cut: id === cut ? null : id })}>
                {getCut(id).label}
              </button>
            ))}
          </div>
          <div className="mt-5">
            <Pick label="Or any other cut" value={cut ?? ""} none="Choose" options={BY_NAME} onPick={(value) => go({ cut: value })} />
          </div>

          <fieldset className="mt-8">
            <legend className="text-sm text-muted">How it is served</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {PREPARATIONS.map(([value, label]) => (
                <button key={value} type="button" className="chip min-h-11" data-on={value === style} aria-pressed={value === style} onClick={() => go({ style: value })}>
                  {label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="mt-8 flex gap-10">
            <Pick label="Most for a piece" value={params.get("budget") ?? ""} none="Any price" options={PRICES.map((price) => [price, `$${price}`])} onPick={(budget) => go({ budget })} />
            <Pick label="Distance" value={placed ? (params.get("mi") ?? "10") : ""} disabled={!placed} why={near ? "The whole area is searched" : "Name a town to set one"} none={placed ? "10 miles" : near ? "Whole area" : "Any"} options={MILES.map((mi) => [mi, `${mi} miles`])} onPick={(mi) => go({ mi })} />
          </div>
          <div className="mt-8">
            <WhereField near={near ?? ""} label={data?.where?.label ?? null} located={spot !== null && !near} onNear={(value) => go({ near: value })} />
          </div>
        </section>

        <section aria-labelledby="closest" aria-busy={loading}>
          <h2 id="closest" className="border-b border-soy pb-3 text-xl font-light" aria-live="polite">
            {!cut
              ? "Pick a fish to start"
              : error
                ? offline
                  ? "The service is not running, so menus cannot be compared right now"
                  : error
                : !data || loading
                  ? "Reading the menus"
                  : data.exact
                    ? `${plural(data.exact, "restaurant")} ${data.exact === 1 ? "has" : "have"} all of it`
                    : data.total
                      ? "Nobody has all of it. These come closest"
                      : "No menu we have read lists it here"}
          </h2>
          {cut && data && data.total > 0 && <p className="mt-3 max-w-2xl text-muted">Menus were read by software, and most restaurants have none we could read. Call before you drive.</p>}
          {/* The last answer stays while the next one loads, faded, so it is not read as the answer to the new craving. */}
          <ol className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {cut && data && data.results.map((result) => <ClosestRow key={result.place.id} result={result} fish={getCut(cut).label} budget={params.get("budget")} />)}
          </ol>
          {cut && data && data.total > data.results.length && <p className="mt-5 text-muted">The {data.results.length} closest of {data.total}.</p>}
          {cut && data && !data.exact && (
            <p className="mt-6">
              <Link href={`/alerts?${alertQuery(getCut(cut).label, params)}`} className="link">
                Tell me when a menu has it
              </Link>
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function alertQuery(fish: string, params: { get(key: string): string | null }) {
  const query = new URLSearchParams({ q: fish });
  for (const [from, to] of [["near", "near"], ["mi", "mi"], ["budget", "pc"], ["style", "style"]]) {
    const value = params.get(from);
    if (value) query.set(to, value);
  }
  return query;
}

function ClosestRow({ result, fish, budget }: { result: Nearest; fish: string; budget: string | null }) {
  const { place, line, wishes, allMet, perPiece } = result;
  const off = wishes.flatMap((wish) => wishNote(wish, result, { fish, budget: budget ? Number(budget) : null }) ?? []);
  return (
    <li className="flex items-start justify-between gap-6 border-b border-line py-6">
      <div className="min-w-0 wrap-anywhere">
        <h3 className="display text-card">
          <Link href={`/places/${place.id}`} className="sweep inline-block">
            {place.name}
          </Link>
        </h3>
        <p className="mt-1 text-muted">
          {townOf(place)}
          {place.distanceMi != null && `, ${place.distanceMi} mi`}
          <OpenNow hours={place.hours} />. Menu read {formatDate(line.readOn)}
        </p>
        <p className="mt-3 text-lg">{line.name}</p>
        <p className={allMet ? "font-medium" : "text-muted"}>{allMet ? (wishes.length > 1 ? "Everything you asked for" : "On the menu") : off.join(". ")}</p>
      </div>
      <p className="shrink-0 text-right">
        <span className="display tabular block text-card text-akami">{perPiece != null ? formatPrice(perPiece) : line.price != null ? formatPrice(line.price) : "No price"}</span>
        <span className="text-sm text-muted">{perPiece != null ? "a piece" : line.price != null ? "an order" : ""}</span>
        {perPiece != null && line.pieces !== 1 && <span className="block text-sm text-muted">{linePrice(line)}</span>}
      </p>
    </li>
  );
}
