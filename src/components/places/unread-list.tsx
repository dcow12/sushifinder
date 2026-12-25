import Link from "next/link";
import { plural } from "@/lib/format";
import { MENU_GAPS, townOf, type PlaceCard } from "@/lib/places";
import { OpenNow } from "./open-now";
import { OrderingLine } from "./ordering";
import { Contact } from "./place-row";

/** Sushi places that might answer. Nobody has read their menu, so they are never called a match. */
export function UnreadList({ places, total, cut, without }: { places: PlaceCard[]; total: number; cut: string; without: number }) {
  if (!total && !without) return null;
  return (
    <section aria-labelledby="unread" className="mt-16">
      <h2 id="unread" className="text-xl font-light">
        {total > 0 ? `${plural(total, "more sushi place")} here may have ${cut}` : "Menus that do not list it"}
      </h2>
      <p className="mt-1 max-w-2xl text-muted">
        {total > 0 && "We have no menu for them, so call or look first. "}
        {without > 0 && `${plural(without, "menu")} we read here ${without === 1 ? "does" : "do"} not list it.`}
      </p>
      {total > 0 && (
        <ul className="mt-5 grid gap-x-10 border-t border-line sm:grid-cols-2">
          {places.map((place) => (
            <li key={place.id} className="border-b border-line py-4">
              <Link href={`/places/${place.id}`} className="link font-medium wrap-anywhere">
                {place.name}
              </Link>
              <span className="font-light">
                {" "}
                {townOf(place)}
                {place.distanceMi != null && `, ${place.distanceMi} mi`}
                <OpenNow hours={place.hours} />
              </span>
              {place.formats && <OrderingLine formats={place.formats} className="mt-0.5" />}
              <p className="mt-0.5 text-sm text-muted">
                {place.menu.status !== "read" && MENU_GAPS[place.menu.status]}
                {place.menu.status === "read" && "Its price for the package is not on the menu we read"}
                <Contact place={place} />
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
