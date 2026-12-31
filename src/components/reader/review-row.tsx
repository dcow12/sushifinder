"use client";

import { Sushi } from "@/components/art/sushi";
import { getCut } from "@/lib/catalog";
import { STYLE_LABELS } from "@/lib/describe";
import type { Style } from "@/lib/types";
import { CUTS_BY_LABEL, missing, type Row } from "./types";

export function ReviewRow({
  row,
  active,
  onActive,
  onChange,
  onRemove,
}: {
  row: Row;
  active: boolean;
  onActive: () => void;
  onChange: (patch: Partial<Row>) => void;
  onRemove: () => void;
}) {
  const cut = row.cut ? getCut(row.cut) : null;
  const likely = row.draft?.options.length ? row.draft.options : [];
  const gaps = row.keep ? missing(row) : [];
  const id = `line-${row.key}`;
  const note = `${id}-note`;
  const said = gaps.length > 0 || (row.draft?.issues.length ?? 0) > 0;
  /** The field a missing part belongs in is marked, and points to the line that says what it needs. */
  const lacks = (part: string) =>
    gaps.includes(part) ? { "aria-invalid": true as const, "aria-describedby": note } : said ? { "aria-describedby": note } : {};

  /** Filling in the last gap also puts the line back in. */
  const fill = (patch: Partial<Row>) => {
    const next = { ...row, ...patch };
    onChange(!row.keep && missing(row).length > 0 && missing(next).length === 0 ? { ...patch, keep: true } : patch);
  };

  return (
    <li
      id={id}
      onFocus={onActive}
      onPointerEnter={onActive}
      className={`grid scroll-mt-28 grid-cols-[2.75rem_1fr] gap-x-2 border-b border-line py-4 transition-colors sm:grid-cols-[2.75rem_4rem_1fr] sm:gap-x-4 ${active ? "bg-blush" : ""}`}
    >
      <label className="grid size-11 place-items-center self-start">
        <input
          type="checkbox"
          checked={row.keep}
          onChange={(event) => onChange({ keep: event.target.checked })}
          className="size-5 accent-akami"
          aria-label={`Save ${row.name || "this line"}`}
        />
      </label>
      <div className="hidden pt-2 sm:block">{cut && <Sushi neta={cut.neta} style={row.style || "nigiri"} />}</div>

      <div className="min-w-0 pr-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Name"
            {...lacks("a name")}
            value={row.name}
            maxLength={80}
            spellCheck={false}
            placeholder="Name on the menu"
            autoComplete="off"
            onChange={(event) => fill({ name: event.target.value })}
            className="field-quiet min-w-0 flex-1 basis-40 text-xl font-light"
          />
          <span className="flex items-center gap-1.5">
            $
            <input
              aria-label={`Price of ${row.name}`}
              {...lacks("a price")}
              inputMode="decimal"
              autoComplete="off"
              value={row.price}
              onChange={(event) => fill({ price: event.target.value })}
              className="field-quiet tabular w-18 text-right text-xl font-medium"
            />
            <span className="text-muted">for</span>
            <input
              aria-label={`Pieces of ${row.name}`}
              {...lacks("a piece count")}
              inputMode="numeric"
              autoComplete="off"
              value={row.pieces}
              onChange={(event) => fill({ pieces: event.target.value })}
              className="field-quiet tabular w-10 text-center text-xl"
            />
          </span>
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <select
            aria-label={`Cut of ${row.name}`}
            {...lacks("a cut")}
            value={row.cut}
            onChange={(event) => fill({ cut: event.target.value })}
            className="field-quiet min-w-0 max-w-full max-sm:flex-1"
          >
            <option value="">Pick a cut</option>
            {likely.length > 1 && (
              <optgroup label="Could be">
                {likely.map((option) => (
                  <option key={option} value={option}>
                    {getCut(option).label}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="All cuts">
              {CUTS_BY_LABEL.filter((c) => likely.length < 2 || !likely.includes(c.id)).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </optgroup>
          </select>
          <select
            aria-label={`Style of ${row.name}`}
            value={row.style}
            onChange={(event) => onChange({ style: event.target.value as Style })}
            className="field-quiet shrink-0"
          >
            {Object.entries(STYLE_LABELS).map(([style, label]) => (
              <option key={style} value={style}>
                {label}
              </option>
            ))}
          </select>
          {cut && cut.species !== cut.label && <span className="text-muted max-sm:w-full max-sm:pl-1.5">{cut.species}</span>}
        </div>

        {said && (
          <p id={note} className={`mt-2 ${row.keep ? "font-medium text-akami" : "text-muted"}`}>
            {[...(row.draft?.issues ?? []), ...(gaps.length ? [`Needs ${gaps.join(" and ")}`] : [])].join(". ")}
          </p>
        )}

        <details className="mt-2">
          <summary className="w-fit text-muted">
            {[row.preparation, row.ingredients, row.seasonal && "seasonal"].filter(Boolean).join(", ") || "Preparation"}
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-muted">
              Preparation
              <input
                value={row.preparation}
                maxLength={40}
                autoComplete="off"
                placeholder={cut ? `usually ${cut.preparation}` : ""}
                onChange={(event) => onChange({ preparation: event.target.value })}
                className="field mt-1 w-full text-base text-soy"
              />
            </label>
            <label className="text-sm text-muted">
              Also on it, separated by commas
              <input
                value={row.ingredients}
                maxLength={300}
                autoComplete="off"
                onChange={(event) => onChange({ ingredients: event.target.value })}
                className="field mt-1 w-full text-base text-soy"
              />
            </label>
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={row.seasonal}
                onChange={(event) => onChange({ seasonal: event.target.checked })}
                className="size-5 accent-akami"
              />
              The menu calls it seasonal
            </label>
            {!row.draft && (
              <button type="button" className="chip justify-self-start" onClick={onRemove}>
                Remove this line
              </button>
            )}
          </div>
        </details>
      </div>
    </li>
  );
}
