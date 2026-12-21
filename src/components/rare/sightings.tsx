import { daysBetween, formatDate, formatPrice, isStale, plural } from "@/lib/format";
import type { Axis, Place } from "@/lib/rare";
import { Track } from "./track";

const ago = (date: string, today: string) => {
  const days = Math.max(0, daysBetween(date, today));
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};

/** One row per restaurant on a shared time axis, so a gap in the menu shows as a gap. */
export function Sightings({ places, axis, today }: { places: Place[]; axis: Axis; today: string }) {
  if (!places.length) return <p className="text-lg">Not on any menu that was checked.</p>;
  return (
    <div className="sightings">
      <div className="sightings-months" aria-hidden="true">
        <div>
          {axis.months.map(({ label, at }) => (
            <span key={label} style={{ left: `${at * 100}%` }}>
              {label}
            </span>
          ))}
        </div>
      </div>
      <ul>
        {places.map((place) => {
          const { restaurant, checks, onMenu, perPiece, lastSeen, lastChecked, menuText } = place;
          const stale = isStale(lastChecked, today);
          return (
            <li key={restaurant.id} className="sightings-row">
              <div className="min-w-0">
                <h3 className="text-lg font-medium">{restaurant.name}</h3>
                <p className="text-muted">{restaurant.distanceMi} mi</p>
              </div>
              <Track checks={checks} axis={axis} name={restaurant.name} />
              <div className="text-right">
                {onMenu ? (
                  <p className="display tabular text-3xl text-akami">{formatPrice(perPiece)}</p>
                ) : (
                  <p className="display text-3xl text-muted">Gone</p>
                )}
              </div>
              <p className="sightings-note text-base text-muted">
                {onMenu ? (
                  <>
                    Checked <time dateTime={lastChecked}>{ago(lastChecked, today)}</time>: “{menuText}”
                    {stale && <span className="font-medium text-akami"> That is a while ago.</span>}
                  </>
                ) : (
                  <>
                    Last seen on <time dateTime={lastSeen}>{formatDate(lastSeen)}</time> at {formatPrice(perPiece)}, missing
                    when checked {ago(lastChecked, today)}
                  </>
                )}
              </p>
              <details className="sightings-note text-base">
                <summary className="link w-fit">
                  {plural(checks.length, "check")}
                  <span className="sr-only"> at {restaurant.name}</span>
                </summary>
                <table className="tabular mt-2">
                  <caption className="sr-only">Every check of this menu, latest first</caption>
                  <thead className="sr-only">
                    <tr>
                      <th scope="col">Checked</th>
                      <th scope="col">A piece</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...checks].reverse().map((check) => (
                      <tr key={check.date}>
                        <td className="py-1 pr-8">{formatDate(check.date)}</td>
                        <td className={`py-1 ${check.perPiece ? "font-medium" : "text-muted"}`}>
                          {check.perPiece ? formatPrice(check.perPiece) : "Not on the menu"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
