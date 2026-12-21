/** A short list of limits, underlined like the text fields. */
export function Pick({ label, value, none, options, disabled, onPick }: { label: string; value: string; none: string; options: [string, string][]; disabled?: boolean; onPick: (value: string) => void }) {
  // A limit that came along from a search can be one that is not offered here.
  const all = value && !options.some(([v]) => v === value) ? [...options, [value, value] as [string, string]] : options;
  return (
    <label className={disabled ? "opacity-60" : ""}>
      <span className="block text-sm text-muted">{label}</span>
      <select value={value} disabled={disabled} onChange={(event) => onPick(event.target.value)} className="min-h-11 border-b-2 border-soy bg-transparent pr-2 text-lg outline-none focus:border-glaze">
        <option value="" className="bg-shari text-soy">
          {none}
        </option>
        {all.map(([v, text]) => (
          <option key={v} value={v} className="bg-shari text-soy">
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
