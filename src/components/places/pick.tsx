import { useId } from "react";

/** A short list of limits, underlined like the text fields. */
export function Pick({
  label,
  value,
  none,
  options,
  disabled,
  why,
  onPick,
}: {
  label: string;
  value: string;
  none: string;
  options: [string, string][];
  disabled?: boolean;
  /** While disabled, what would make it usable. A greyed-out list that says nothing reads as broken. */
  why?: string;
  onPick: (value: string) => void;
}) {
  const id = useId();
  // A limit that came along from a search can be one that is not offered here.
  const all = value && !options.some(([v]) => v === value) ? [...options, [value, value] as [string, string]] : options;
  const note = disabled && why;
  return (
    <label className={disabled ? "opacity-60" : ""}>
      <span className="block text-sm text-muted">{label}</span>
      <select
        value={value}
        disabled={disabled}
        aria-describedby={note ? id : undefined}
        onChange={(event) => onPick(event.target.value)}
        className="min-h-11 border-b-2 border-soy bg-transparent pr-2 text-lg outline-none focus:border-glaze"
      >
        <option value="" className="bg-shari text-soy">
          {none}
        </option>
        {all.map(([v, text]) => (
          <option key={v} value={v} className="bg-shari text-soy">
            {text}
          </option>
        ))}
      </select>
      {note && (
        <span id={id} className="mt-1 block max-w-40 text-sm text-muted">
          {note}
        </span>
      )}
    </label>
  );
}
