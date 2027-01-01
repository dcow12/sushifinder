import { useId } from "react";
import { Sushi } from "@/components/art/sushi";
import { STYLE_LABELS } from "@/lib/describe";
import type { Facets, Grain } from "@/lib/facets";
import { formatPriceShort } from "@/lib/format";
import type { Filters, Mode, Neta, Style } from "@/lib/types";
import { Grains } from "./grains";

interface Props {
  filters: Filters;
  /** What each filter would leave. */
  facets: Facets;
  /** On small screens the panel stays folded until it is asked for. */
  open: boolean;
  /** What to draw the styles with. */
  neta: Neta;
  onChange: (patch: Partial<Filters>) => void;
}

const MODES: [Mode, string][] = [
  ["any", "Both"],
  ["alacarte", "By the piece"],
  ["ayce", "AYCE"],
];

export function FilterPanel({ filters, facets, open, neta, onChange }: Props) {
  return (
    <div
      id="filters"
      className={`grid gap-8 sm:grid-cols-2 lg:sticky lg:top-20 lg:-mx-2 lg:max-h-[calc(100dvh-6rem)] lg:grid-cols-1 lg:gap-7 lg:self-start lg:overflow-y-auto lg:px-2 lg:py-1 ${open ? "" : "max-lg:hidden"}`}
    >
      <Choice
        legend="Ordering"
        name="mode"
        value={filters.mode}
        options={MODES}
        counts={facets.modes}
        onChange={(mode) => onChange({ mode })}
      />
      <Slider
        label="Distance"
        value={filters.maxDistance}
        grains={facets.distances}
        note="A grain is one menu line. The blue ones are AYCE."
        min={1}
        max={30}
        format={(v) => `${v} mi`}
        onChange={(maxDistance) => onChange({ maxDistance })}
      />
      <Slider
        label="Price of one piece"
        value={filters.maxPiecePrice}
        grains={facets.prices}
        min={2}
        max={20}
        format={formatPriceShort}
        disabled={filters.mode === "ayce"}
        note="Never hides AYCE, which has no price per piece."
        onChange={(maxPiecePrice) => onChange({ maxPiecePrice })}
      />
      <Slider
        label="AYCE price per person"
        value={filters.maxAycePrice}
        grains={facets.packages}
        ayce
        min={35}
        max={100}
        step={5}
        format={formatPriceShort}
        disabled={filters.mode === "alacarte"}
        onChange={(maxAycePrice) => onChange({ maxAycePrice })}
      />
      <Choice
        legend="Style"
        name="style"
        value={filters.style ?? "any"}
        options={[["any", "Any"], ...(Object.entries(STYLE_LABELS) as [Style, string][])]}
        counts={facets.styles}
        onChange={(style) => onChange({ style: style === "any" ? null : style })}
        picture={(style) => style !== "any" && <Sushi neta={neta} style={style} className="w-12" />}
      />
    </div>
  );
}

export function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  counts,
  onChange,
  picture,
}: {
  legend: string;
  name: string;
  value: T;
  options: [T, string][];
  /** Left out when the list does not count what each choice leaves. */
  counts?: Record<T, number>;
  onChange: (value: T) => void;
  picture?: (value: T) => React.ReactNode;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-medium">{legend}</legend>
      <div className="flex flex-col">
        {options.map(([option, label]) => (
          <label key={option} className="flex min-h-9 items-center gap-3 has-checked:font-medium has-checked:text-akami">
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="size-4 accent-akami"
            />
            {label}
            <span className="ml-auto flex items-center gap-3">
              {picture?.(option)}
              {counts && (
                <span className={`tabular w-6 text-right text-base font-normal ${counts[option] ? "" : "opacity-50"}`}>
                  {counts[option]}
                  <span className="sr-only"> menu lines</span>
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  format,
  grains,
  ayce,
  note,
  disabled,
  onChange,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  step?: number;
  format: (value: number) => string;
  grains: Grain[];
  /** Blue stands for AYCE everywhere. */
  ayce?: boolean;
  note?: string;
  disabled?: boolean;
  onChange: (value: number | null) => void;
}) {
  // The last stop on the track means "no limit".
  const end = max + step;
  const position = value === null ? end : Math.min(max, Math.max(min, value));
  const text = value === null ? "Any" : `Up to ${format(value)}`;
  const id = useId();
  // A greyed-out slider that says nothing reads as broken, so it says why, and the note is read with it.
  const said = disabled ? `Not used for the ordering chosen above.${note ? ` ${note}` : ""}` : note;
  return (
    <label>
      {/* The slider is greyed out, and the words that say why stay readable. */}
      <span className={`block ${disabled ? "opacity-40" : ""}`}>
        <span className="flex justify-between gap-4">
          <span className="font-medium">{label}</span>
          <span className={`tabular ${ayce ? "text-glaze" : "text-akami"}`}>{text}</span>
        </span>
        <Grains grains={grains} min={min} end={end} limit={value} />
      </span>
      <input
        type="range"
        className={`range ${ayce ? "[--ink:var(--color-glaze)]" : ""} ${disabled ? "opacity-40" : ""}`}
        min={min}
        max={end}
        step={step}
        value={position}
        disabled={disabled}
        aria-valuetext={text}
        aria-describedby={said ? id : undefined}
        style={{ "--at": `${((position - min) / (end - min)) * 100}%` } as React.CSSProperties}
        onChange={(event) => {
          const next = Number(event.target.value);
          onChange(next >= end ? null : next);
        }}
      />
      {said && (
        <span id={id} className="block text-sm text-muted">
          {said}
        </span>
      )}
    </label>
  );
}
