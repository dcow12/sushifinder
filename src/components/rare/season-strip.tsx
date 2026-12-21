import { MONTHS } from "@/lib/format";

/** Twelve months in a row, the good ones filled and the current one marked. */
export function SeasonStrip({ months, current }: { months: number[]; current: number }) {
  const all = months.length === 0;
  return (
    <ol className="mt-3 grid grid-cols-12 gap-0.5" aria-label={all ? "Sold all year" : "Months in season"}>
      {MONTHS.map((name, index) => {
        const month = index + 1;
        const on = months.includes(month);
        return (
          <li key={name} className="text-center text-sm">
            <span
              className={`season-month block h-9 rounded-[3px] ${on ? "bg-akami" : all ? "bg-chutoro" : "bg-blush"}`}
              data-on={on || all}
              aria-hidden="true"
            />
            <span className={`mt-1 block ${month === current ? "font-semibold" : "text-muted"}`} aria-hidden="true">
              {name[0]}
            </span>
            <span className={`mx-auto block h-0.5 w-3 ${month === current ? "bg-soy" : ""}`} aria-hidden="true" />
            <span className="sr-only">
              {name}
              {on ? ", in season" : ""}
              {month === current ? ", now" : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
