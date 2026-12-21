"use client";

import Link from "next/link";
import { Nigiri } from "@/components/art/nigiri";
import { getCut } from "@/lib/catalog";
import { formatDate, formatPrice, plural } from "@/lib/format";
import { BLIND_DAYS, fromCatalog, inOrder, seasonIn, timeAxis, type Axis, type RareCut } from "@/lib/rare";
import { capitalize, listWords, lower } from "@/lib/taste";
import { useApi } from "@/lib/use-api";
import { useCatalog } from "@/lib/use-catalog";
import { useToday } from "@/lib/use-today";
import { SeasonStrip } from "./season-strip";
import { Sightings } from "./sightings";

export function RareView() {
  const today = useToday();
  const month = Number(today.slice(5, 7));
  const catalog = useCatalog();
  const { data } = useApi<RareCut[]>("/rare");
  const rare = inOrder(data ?? fromCatalog(catalog), month);
  const axis = timeAxis(rare, today);

  const inSeason = rare.filter((r) => seasonIn(getCut(r.cut), month).inSeason).map((r) => lower(r.cut));
  const serving = new Set(rare.flatMap((r) => r.places.filter((p) => p.onMenu).map((p) => p.restaurant.id)));
  const lastLook = rare.flatMap((r) => r.places.map((p) => p.lastChecked)).sort().at(-1);

  return (
    <>
      <div className="grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end">
        <div>
          <h1 className="display max-w-[11ch] text-page">Catch it while it lasts</h1>
          <p className="quiet mt-6 max-w-[38ch] text-lead!">
            {inSeason.length
              ? `${capitalize(listWords(inSeason))} ${inSeason.length === 1 ? "is" : "are"} in season. `
              : "None of these is in season. "}
            {plural(serving.size, "menu")} had one of the four when last checked
            {lastLook && `, most recently on ${formatDate(lastLook)}`}.
          </p>
        </div>
        <ul className="dim-list border-t border-soy" aria-label="The four on this page">
          {rare.map((entry) => (
            <Glance key={entry.cut} entry={entry} month={month} />
          ))}
        </ul>
      </div>
      <p className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 text-muted">
        <span className="flex items-center gap-2">
          <span className="sighting-dot static! transform-none!" aria-hidden="true" /> On the menu
        </span>
        <span className="flex items-center gap-2">
          <span className="sighting-dot static! transform-none!" data-missing="true" aria-hidden="true" /> Checked, not
          there
        </span>
        <span className="flex items-center gap-2">
          <span className="w-8 border-t-4 border-dashed border-akami" aria-hidden="true" /> No check for over {BLIND_DAYS} days
        </span>
      </p>
      <div className="mt-10 md:mt-12">
        {rare.map((entry) => (
          <RareSection key={entry.cut} entry={entry} axis={axis} month={month} today={today} />
        ))}
      </div>
      <p className="mt-14 max-w-[60ch] text-muted">
        A dot is one look at one menu. Nothing here is live, so call before a long drive.
      </p>
    </>
  );
}

/** One line per cut: is it on a menu now, and from how much. */
function Glance({ entry, month }: { entry: RareCut; month: number }) {
  const cut = getCut(entry.cut);
  const here = entry.places.filter((p) => p.onMenu);
  return (
    <li className="border-b border-line">
      <a
        href={`#rare-${cut.id}`}
        className="sweep-row grid grid-cols-[4.5rem_1fr_auto] items-center gap-x-4 py-3 sm:gap-x-6"
      >
        <Nigiri neta={cut.neta} simple />
        <span className="min-w-0">
          <span className="display sweep block w-fit text-card">{cut.label}</span>
          <span className="mt-1 block text-sm text-muted">{seasonIn(cut, month).text}</span>
        </span>
        <span className="text-right">
          {here.length > 0 ? (
            <>
              <span className="display tabular block text-3xl text-akami">
                {formatPrice(Math.min(...here.map((p) => p.perPiece)))}
              </span>
              <span className="mt-1 block text-sm text-muted">lowest of {plural(here.length, "menu")}</span>
            </>
          ) : (
            <span className="display block text-3xl text-muted">Gone</span>
          )}
        </span>
      </a>
    </li>
  );
}

function RareSection({ entry, axis, month, today }: { entry: RareCut; axis: Axis; month: number; today: string }) {
  const cut = getCut(entry.cut);
  const season = seasonIn(cut, month);
  const query = encodeURIComponent(cut.label.toLowerCase());
  return (
    <section
      aria-labelledby={`rare-${cut.id}`}
      className="sweep-row grid grid-cols-1 gap-x-16 gap-y-10 border-t border-soy py-12 md:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <div>
        <h2 id={`rare-${cut.id}`} className="display sweep w-fit text-section">
          {cut.label}
        </h2>
        <Nigiri neta={cut.neta} className="mt-4 w-full max-w-sm" />
        <p className="mt-4 text-xl font-light">{cut.note}</p>
        <p className={`mt-6 text-lg ${season.inSeason ? "font-medium text-akami" : ""}`}>{season.text}</p>
        <SeasonStrip months={cut.season?.months ?? []} current={month} />
        {cut.season && <p className="mt-3 text-muted">{cut.season.note}</p>}
      </div>
      <div>
        <Sightings places={entry.places} axis={axis} today={today} />
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href={`/demo/alerts?q=${query}`} className="btn">
            Tell me when it lands
          </Link>
          <Link href={`/demo/search?q=${query}`} className="btn btn-pale">
            See the menu lines
          </Link>
        </div>
      </div>
    </section>
  );
}
