/** A gap in a sentence. A native select, so it works with any keyboard or phone. */
export function Blank({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className="blank">
      {children}
    </select>
  );
}
