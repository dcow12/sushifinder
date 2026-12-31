"use client";

import { Nigiri } from "@/components/art/nigiri";
import { midSentence } from "@/lib/format";
import { getCut } from "@/lib/catalog";
import { describeRules } from "@/lib/optimizer";
import { CUTS_BY_LABEL, missingInPackage, type PackageRow } from "./types";

const LIMITS = [1, 2, 3, 4, 5, 6, 8, 10, 12];

/** One all-you-can-eat package, with every cut the menu says something about. */
export function ReviewPackage({
  row,
  active,
  onActive,
  onChange,
}: {
  row: PackageRow;
  active: boolean;
  onActive: () => void;
  onChange: (patch: Partial<PackageRow>) => void;
}) {
  const gaps = row.keep ? missingInPackage(row) : [];
  const problems = [...row.draft.issues, ...(gaps.length ? [`Needs ${gaps.join(" and ")}`] : [])];
  const notes = [
    ...describeRules(row.draft),
    ...(row.draft.also.length ? [`Also named, but not on the craving map: ${midSentence(row.draft.also.join(", "))}`] : []),
  ];

  const note = `line-${row.key}-note`;
  /** The field a missing part belongs in is marked, and points to the line that says what it needs. */
  const lacks = (part: string) =>
    gaps.includes(part) ? { "aria-invalid": true as const, "aria-describedby": note } : problems.length ? { "aria-describedby": note } : {};

  /** Filling in the last gap also puts the package back in. */
  const fill = (patch: Partial<PackageRow>) => {
    const done = !row.keep && missingInPackage(row).length > 0 && missingInPackage({ ...row, ...patch }).length === 0;
    onChange(done ? { ...patch, keep: true } : patch);
  };
  const setCut = (cut: string, allowance: string) =>
    fill({ cuts: row.cuts.map((c) => (c.cut === cut ? { cut, allowance } : c)) });

  return (
    <li
      id={`line-${row.key}`}
      onFocus={onActive}
      onPointerEnter={onActive}
      className={`grid scroll-mt-28 grid-cols-[2.75rem_1fr] gap-x-2 border-b border-line py-4 transition-colors sm:gap-x-4 ${active ? "bg-blush" : ""}`}
    >
      <label className="grid size-11 place-items-center self-start">
        <input
          type="checkbox"
          checked={row.keep}
          onChange={(event) => onChange({ keep: event.target.checked })}
          className="size-5 accent-glaze"
          aria-label={`Save ${row.name || "this package"}`}
        />
      </label>
      <div className="min-w-0 pr-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <input
            aria-label="Name of the package"
            {...lacks("a name")}
            spellCheck={false}
            value={row.name}
            maxLength={80}
            autoComplete="off"
            onChange={(event) => fill({ name: event.target.value })}
            className="field-quiet min-w-0 flex-1 basis-40 text-xl font-light text-glaze"
          />
          <span className="flex items-center gap-1.5">
            $
            <input
              aria-label={`Price of ${row.name} per person`}
              {...lacks("a price")}
              inputMode="decimal"
              autoComplete="off"
              value={row.price}
              onChange={(event) => fill({ price: event.target.value })}
              className="field-quiet tabular w-18 text-right text-xl font-medium"
            />
            <span className="text-muted">a person</span>
          </span>
          <span className="flex items-center gap-1.5">
            <input
              aria-label={`Time limit of ${row.name} in minutes`}
              {...lacks("a time limit in minutes, or none")}
              inputMode="numeric"
              autoComplete="off"
              placeholder="no"
              value={row.minutes}
              onChange={(event) => fill({ minutes: event.target.value })}
              className="field-quiet tabular w-14 text-right text-xl"
            />
            <span className="text-muted">minute limit</span>
          </span>
        </div>

        {problems.length > 0 && (
          <p id={note} className={`mt-2 ${row.keep ? "font-medium text-akami" : "text-muted"}`}>
            {problems.join(". ")}
          </p>
        )}

        <ul className="mt-3 grid gap-x-8 md:max-lg:grid-cols-2 xl:grid-cols-2">
          {row.cuts.map(({ cut, allowance }) => {
            const { label, neta } = getCut(cut);
            return (
              <li key={cut} className="flex items-center gap-2.5">
                <span className={`w-10 shrink-0 transition-opacity ${allowance === "out" ? "opacity-35" : ""}`}>
                  <Nigiri neta={neta} simple />
                </span>
                <span className="min-w-0 flex-1">{label}</span>
                <select
                  aria-label={`${label} in ${row.name}`}
                  value={allowance}
                  onChange={(event) => setCut(cut, event.target.value)}
                  className={`field-quiet w-[8.25rem] shrink-0 ${allowance === "out" ? "text-muted" : "text-glaze"}`}
                >
                  <option value="">Unlimited</option>
                  {[...new Set([...LIMITS, Number(allowance) || 1])]
                    .sort((a, b) => a - b)
                    .map((n) => (
                      <option key={n} value={n}>
                        Up to {n}
                      </option>
                    ))}
                  <option value="out">Not included</option>
                </select>
              </li>
            );
          })}
          <li className="flex items-center">
            <select
              aria-label={`Add a cut to ${row.name}`}
              value=""
              onChange={(event) => fill({ cuts: [...row.cuts, { cut: event.target.value, allowance: "" }] })}
              className="field-quiet w-full text-muted"
            >
              <option value="">Add a cut</option>
              {CUTS_BY_LABEL.filter((c) => !row.cuts.some((r) => r.cut === c.id)).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </li>
        </ul>
        {notes.length > 0 && <p className="mt-3 text-muted">{notes.join(". ")}</p>}
      </div>
    </li>
  );
}
