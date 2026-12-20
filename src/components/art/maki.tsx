import { round, seeded } from "./random";

const GRAINS = (() => {
  const rand = seeded(3);
  const out: { x: number; y: number; a: number }[] = [];
  for (const [radius, count] of [[37, 22], [28.5, 16]] as const) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand() * 0.14;
      out.push({
        x: round(50 + Math.cos(a) * radius),
        y: round(50 + Math.sin(a) * radius),
        a: Math.round((a * 180) / Math.PI + 90 + (rand() - 0.5) * 60),
      });
    }
  }
  return out;
})();

/** A maki roll seen from the cut side. It turns slowly wherever it appears. */
export function Maki({ className, spin = true, detail = true }: { className?: string; spin?: boolean; detail?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={`${spin ? "maki-spin" : ""} ${className ?? ""}`} aria-hidden="true" focusable="false">
      <path d="M50 2C77 1 98 22 98 50S78 98 50 98S2 78 2 50S23 3 50 2Z" fill="#1d2a2c" />
      <circle cx="50" cy="50" r="43" fill="#fff8f4" />
      {detail && GRAINS.map((g, i) => (
        <ellipse key={i} cx={g.x} cy={g.y} rx="4.6" ry="2.6" transform={`rotate(${g.a} ${g.x} ${g.y})`} fill="#fffdfb" stroke="#e9cfc5" strokeWidth="0.8" />
      ))}
      <path d="M31 33L57 28L61 49L35 54Z" fill="#b21f38" />
      <path d="M38 33L41 53M47 31L50 51" stroke="#e0737a" strokeWidth="1.6" />
      <path d="M61 34A17 17 0 0 1 66 60L57 55L60 42Z" fill="#7e9c3f" />
      <path d="M36 57L56 53L60 67L42 71Z" fill="#f7c948" />
    </svg>
  );
}
