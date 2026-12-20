import { Sushi } from "@/components/art/sushi";
import type { Neta, Style } from "@/lib/types";

const BLANK = "Your craving";

/**
 * The plate this alert would hang on the wall, written while you type. It only
 * repeats what the form says in words, so it is hidden from screen readers.
 */
export function PreviewPlate({
  name,
  neta,
  style,
  notes,
  status,
}: {
  name: string | null;
  /** Null when the craving is matched by meaning, so no fish is promised. */
  neta: Neta | null;
  style: Style;
  notes: string[];
  status: string;
}) {
  return (
    <div
      aria-hidden="true"
      className="plate-slot self-start [--hook:var(--color-soy)] max-lg:hidden lg:pr-0"
    >
      <div key={name ?? ""} className="plate" data-sign={(name ?? BLANK).length > 12 ? "long" : "short"}>
        <p className={`display plate-name ${name ? "" : "text-[#7a5427]"}`}>{name ?? BLANK}</p>
        {name && (
          <div className="flex min-w-0 flex-col">
            {neta && <Sushi neta={neta} style={style} className="mb-5 w-28" />}
            {notes.length > 0 && (
              <ul className="text-lg leading-snug">
                {notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
            <p className="mt-auto pt-5">{status}</p>
          </div>
        )}
      </div>
    </div>
  );
}
