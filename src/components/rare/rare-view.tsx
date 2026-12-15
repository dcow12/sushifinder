"use client";

import Link from "next/link";
import { Nigiri } from "@/components/art/nigiri";
import { getCut } from "@/lib/catalog";
import { formatDate, plural } from "@/lib/format";
import { fromCatalog, inOrder, seasonIn, timeAxis, type Axis, type RareCut } from "@/lib/rare";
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
  const { data, offline } = useApi<RareCut[]>("/rare");
  const rare = inOrder(data ?? fromCatalog(catalog), month);
  const axis = timeAxis(rare, today);

  const inSeason = rare.filter((r) => seasonIn(getCut(r.cut), month).inSeason).map((r) => lower(r.cut));
  const serving = new Set(rare.flatMap((r) => r.places.filter((p) => p.onMenu).map((p) => p.restaurant.id)));
  const lastLook = rare.flatMap((r) => r.places.map((p) => p.lastChecked)).sort().at(-1);

  return (
    <>
      <p className="quiet mt-6 max-w-[38ch] text-[clamp(1.375rem,2.4vw,2rem)]!">
        {inSeason.length
          ? `${capitalize(listWords(inSeason))} ${inSeason.length === 1 ? "is" : "are"} in season. `
          : "None of these is in season. "}
        {plural(serving.size, "menu")} had one of the four when last checked
        {lastLook && `, most recently on ${formatDate(lastLook)}`}.
      </p>
      <p className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-muted">
        <span className="flex items-center gap-2">
          <span className="sighting-dot static! transform-none!" aria-hidden="true" /> On the menu
        </span>
        <span className="flex items-center gap-2">
          <span className="sighting-dot static! transform-none!" data-missing="true" aria-hidden="true" /> Checked, not
          there
        </span>
        {offline && <span>Earlier checks need the SushiFinder service, which is not running.</span>}
      </p>
      <div className="mt-12 md:mt-16">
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

function RareSection({ entry, axis, month, today }: { entry: RareCut; axis: Axis; month: number; today: string }) {
  const cut = getCut(entry.cut);
  const season = seasonIn(cut, month);
  const query = encodeURIComponent(cut.label.toLowerCase());
  return (
    <section
      aria-labelledby={`rare-${cut.id}`}
      className="sweep-row grid gap-x-16 gap-y-10 border-t border-soy py-12 md:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <div>
        <h2 id={`rare-${cut.id}`} className="display sweep w-fit text-[clamp(3rem,6.6vw,6.5rem)]">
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
          <Link href={`/alerts?q=${query}`} className="btn">
            Tell me when it lands
          </Link>
          <Link href={`/search?q=${query}`} className="btn btn-pale">
            See the menu lines
          </Link>
        </div>
      </div>
    </section>
  );
}
