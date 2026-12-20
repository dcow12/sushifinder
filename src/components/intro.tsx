const SLICES = ["#7c0c24", "#9b1230", "#b92a41", "#d2555c", "#e58484", "#f2b3ac", "#f7d9d4"];

/** Decorative and click-through. CSS shows it on the first page of a session. */
export function Intro() {
  return (
    <div className="intro" aria-hidden="true">
      {SLICES.map((color, n) => (
        <i key={color} style={{ background: color, "--n": n } as React.CSSProperties} />
      ))}
    </div>
  );
}
