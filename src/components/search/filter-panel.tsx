"use client";

import { useState } from "react";
import { Sushi } from "@/components/art/sushi";
import { STYLE_LABELS } from "@/lib/describe";
import { formatPriceShort } from "@/lib/format";
import type { Filters, Mode, Neta, Style } from "@/lib/types";

interface Props {
  filters: Filters;
  /** What to draw the styles with. */
  neta: Neta;
  onChange: (patch: Partial<Filters>) => void;
}

const MODES: [Mode, string][] = [
  ["any", "Both"],
  ["alacarte", "By the piece"],
  ["ayce", "AYCE"],
];

export function FilterPanel({ filters, neta, onChange }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:sticky lg:top-24 lg:self-start">
      <button
        type="button"
        className="chip lg:hidden"
        aria-expanded={open}
        aria-controls="filters"
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide filters" : "All filters"}
      </button>
      <div
        id="filters"
        className={`grid gap-8 max-lg:mt-6 sm:grid-cols-2 lg:grid-cols-1 ${open ? "" : "max-lg:hidden"}`}
      >
        <Choice legend="Ordering" name="mode" value={filters.mode} options={MODES} onChange={(mode) => onChange({ mode })} />
        <Slider
          label="Distance"
          value={filters.maxDistance}
          min={1}
          max={30}
          format={(v) => `${v} mi`}
          onChange={(maxDistance) => onChange({ maxDistance })}
        />
        <Slider
          label="Price of one piece"
          value={filters.maxPiecePrice}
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
          onChange={(style) => onChange({ style: style === "any" ? null : style })}
          picture={(style) => style !== "any" && <Sushi neta={neta} style={style} className="ml-auto w-14" />}
        />
      </div>
    </div>
  );
}

function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  picture,
}: {
  legend: string;
  name: string;
  value: T;
  options: [T, string][];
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
            {picture?.(option)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  format,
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
  note?: string;
  disabled?: boolean;
  onChange: (value: number | null) => void;
}) {
  // The last stop on the track means "no limit".
  const end = max + step;
  const position = value === null ? end : Math.min(max, Math.max(min, value));
  const text = value === null ? "Any" : `Up to ${format(value)}`;
  return (
    <label className={disabled ? "opacity-40" : undefined}>
      <span className="flex justify-between gap-4">
        <span className="font-medium">{label}</span>
        <span className="tabular text-akami">{text}</span>
      </span>
      <input
        type="range"
        className="range mt-1"
        min={min}
        max={end}
        step={step}
        value={position}
        disabled={disabled}
        aria-valuetext={text}
        style={{ "--at": `${((position - min) / (end - min)) * 100}%` } as React.CSSProperties}
        onChange={(event) => {
          const next = Number(event.target.value);
          onChange(next >= end ? null : next);
        }}
      />
      {note && <span className="block text-sm text-muted">{note}</span>}
    </label>
  );
}
