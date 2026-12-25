import Link from "next/link";
import { OrderingLine } from "@/components/places/ordering";
import { plural } from "@/lib/format";
import { townOf } from "@/lib/places";
import { realAyce, realPriced } from "@/lib/real-ayce";

const STATES: Record<string, string> = { DC: "Washington, D.C.", MD: "Maryland", VA: "Virginia" };

/** Every confirmed place, with the way into the calculator for those whose set price was read. */
export function ConfirmedAyce() {
  const found = realAyce();
  const priced = new Set(realPriced().map((place) => place.id));
  const states = Object.keys(STATES).filter((state) => found.some(({ place }) => place.state === state));
  return (
    <section aria-labelledby="real-ayce" className="mt-24 border-t border-soy pt-10">
      <h2 id="real-ayce" className="display text-section">
        Real places with AYCE
      </h2>
      <p className="mt-5 max-w-2xl text-lg font-light">
        {plural(found.length, "restaurant")} where a page we read confirms it. {priced.size} of them have a set price we could read. There are more that we could not confirm, so this list is not complete.
      </p>
      <p className="mt-3">
        <Link href="/search?mode=ayce" className="link">
          Search them by town or price
        </Link>
      </p>
      {states.map((state) => (
        <div key={state} className="mt-10">
          <h3 className="border-b border-soy pb-2 text-lg font-medium">{STATES[state]}</h3>
          <ul className="grid gap-x-10 md:grid-cols-2">
            {found
              .filter(({ place }) => place.state === state)
              .map(({ place, formats }) => (
                <li key={place.id} className="border-b border-line py-4">
                  <Link href={`/places/${place.id}`} className="link font-medium wrap-anywhere">
                    {place.name}
                  </Link>
                  <span className="font-light"> {townOf(place)}</span>
                  <OrderingLine formats={formats} className="mt-0.5" />
                  {priced.has(place.id) ? (
                    <Link href={`/ayce?at=${place.id}`} className="link text-sm">
                      Check an order here
                    </Link>
                  ) : (
                    <span className="text-sm text-muted">No set price found</span>
                  )}
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
