"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Nigiri } from "@/components/art/nigiri";
import { OpenNow } from "@/components/places/open-now";
import { WhereField } from "@/components/places/where-field";
import type { components } from "@/lib/api-schema";
import { getCut } from "@/lib/catalog";
import { formatDate, plural } from "@/lib/format";
import { linePrice, townOf } from "@/lib/places";
import { seasonIn } from "@/lib/rare";
import type { CutId } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { useSpot } from "@/lib/use-spot";
import { useToday } from "@/lib/use-today";
import { SeasonStrip } from "./season-strip";

type RareFinds = components["schemas"]["RareFinds"];

export function RareOnMenus() {
  const params = useSearchParams();
  const spot = useSpot();
  const month = Number(useToday().slice(5, 7));
  const near = params.get("near");
  const query = new URLSearchParams(near ? { near } : spot ? { lat: spot.lat.toFixed(3), lng: spot.lng.toFixed(3) } : {});
  const { data, loading, error, offline } = useApi<RareFinds>(`/places/rare?${query}`);
  const { where } = data ?? {};
  const place = !where ? "" : where.label === "your location" ? " within 25 miles of you" : where.kind === "point" ? ` within 25 miles of ${where.label}` : ` in ${where.label}`;
  const cuts = [...(data?.cuts ?? [])].sort((a, b) => b.found.length - a.found.length);

  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display max-w-[11ch] text-page">Catch it while it lasts</h1>
      <p className="quiet mt-6 max-w-[44ch] text-lead!" aria-live="polite">
        {data && !loading ? `${data.cuts.length} cuts few menus have, looked up on ${plural(data.menus, "real menu")}${place}.` : error ? (offline ? "The service is not running, so menus cannot be looked up right now." : error) : "Looking through the menus"}
      </p>
      <div className="mt-8">
        <WhereField near={near ?? ""} label={where?.label ?? null} located={spot !== null && !near} onNear={(value) => window.history.replaceState(null, "", value ? `/rare?${new URLSearchParams({ near: value })}` : "/rare")} />
      </div>

      {/* Each cut is a tall section, so the list of them doubles as a way straight to one. */}
      {cuts.length > 1 && (
        <nav aria-label="Rare cuts on this page" className="mt-8 flex flex-wrap gap-2">
          {cuts.map(({ cut: id, found }) => (
            <a key={id} href={`#rare-${id}`} className="chip min-h-10">
              {getCut(id as CutId).label}
              <span className="tabular text-muted">
                {found.length}
                <span className="sr-only"> {found.length === 1 ? "menu" : "menus"}</span>
              </span>
            </a>
          ))}
        </nav>
      )}

      {/* After a new place is named, the last place's menus stay faded until the new ones arrive. */}
      <div className={`mt-12 transition-opacity ${loading && data ? "opacity-60" : ""}`} aria-busy={loading}>
        {cuts.map(({ cut: id, found }) => {
          const cut = getCut(id as CutId);
          const season = seasonIn(cut, month);
          return (
            <section key={id} aria-labelledby={`rare-${id}`} className="grid grid-cols-1 gap-x-16 gap-y-8 border-t border-soy py-12 md:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <div>
                <h2 id={`rare-${id}`} className="display text-section">
                  {cut.label}
                </h2>
                <Nigiri neta={cut.neta} className="mt-4 w-full max-w-xs" />
                <p className="mt-4 text-xl font-light">{cut.note}</p>
                <p className={`mt-6 text-lg ${season.inSeason ? "font-medium text-akami" : ""}`}>{season.text}</p>
                <SeasonStrip months={cut.season?.months ?? []} current={month} />
              </div>
              <div>
                <h3 className="border-b border-soy pb-3 text-xl font-light">{found.length ? `On ${plural(found.length, "menu")}` : "On none of these menus"}</h3>
                <ul>
                  {found.map(({ place, line }) => (
                    <li key={line.id} className="flex items-baseline justify-between gap-6 border-b border-line py-4">
                      <div className="min-w-0 wrap-anywhere">
                        <Link href={`/places/${place.id}`} className="link text-lg">
                          {place.name}
                        </Link>
                        <p className="mt-1 text-muted">
                          {line.name}. {townOf(place)}
                          {place.distanceMi != null && `, ${place.distanceMi} mi`}
                          <OpenNow hours={place.hours} />. Menu read {formatDate(line.readOn)}
                        </p>
                      </div>
                      <p className={`tabular shrink-0 text-right ${line.price == null ? "text-sm text-muted" : "font-medium text-akami"}`}>{line.price == null ? "No price" : linePrice(line)}</p>
                    </li>
                  ))}
                </ul>
                <Link href={`/alerts?${new URLSearchParams({ q: cut.label, ...(near && { near, mi: "25" }) })}`} className="btn mt-8">
                  Tell me when it lands<span className="sr-only">: {cut.label}</span>
                </Link>
              </div>
            </section>
          );
        })}
      </div>
      <p className="mt-6 max-w-[60ch] text-muted">
        Menus were read by software, and most restaurants have none we could read. Call before a long drive.{" "}
        <Link href="/demo/rare" className="link">
          See how sightings add up over time
        </Link>
        , on sample menus.
      </p>
    </div>
  );
}
