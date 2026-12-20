import { useId } from "react";
import type { Neta, Style } from "@/lib/types";
import { Nigiri, ON_GUNKAN, SLAB, SLABS, Slab, Topping } from "./nigiri";
import { round, seeded } from "./random";

/** Draws a cut the way the menu line sells it: on rice, sliced, rolled or in a cone. */
export function Sushi({ neta, style, className }: { neta: Neta; style: Style; className?: string }) {
  const clip = `slice${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  if (style === "nigiri") return <Nigiri neta={neta} simple className={className} />;
  return (
    <svg viewBox="20 70 640 310" className={className} aria-hidden="true" focusable="false">
      <ellipse cx="330" cy="352" rx="246" ry="16" fill="#2b0a12" opacity="0.14" />
      {style === "sashimi" && <Sashimi neta={neta} clip={clip} />}
      {style === "roll" && <Roll neta={neta} />}
      {style === "handroll" && <HandRoll neta={neta} />}
    </svg>
  );
}

interface Core {
  fill: string;
  line: string;
  edge: string;
}

const SOFT: Partial<Record<Neta, Core>> = {
  uni: { fill: "#f2a93b", line: "#cf7c17", edge: "#cf7c17" },
  ikura: { fill: "#f0592a", line: "#f98a4e", edge: "#c93d17" },
  negitoro: { fill: "#df7375", line: "#fbd2cb", edge: "#c94f57" },
};

/** The fish seen end on. The edge keeps pale cuts apart from the rice. */
function coreOf(neta: Neta): Core {
  const spec = SLABS[neta];
  if (!spec) return SOFT[neta] ?? SOFT.negitoro!;
  return { fill: spec.base, line: spec.bands?.[0].fill ?? spec.marks?.[0].color ?? spec.lip, edge: spec.lip };
}

function Sashimi({ neta, clip }: { neta: Neta; clip: string }) {
  const spec = SLABS[neta];
  if (!spec || ON_GUNKAN.has(neta))
    return (
      <g>
        <path d="M128 192C134 292 222 346 320 346S506 292 512 192Z" fill="#1f3d8f" />
        <ellipse cx="320" cy="192" rx="192" ry="54" fill="#fffaf6" stroke="#1f3d8f" strokeWidth="8" />
        <Topping neta={neta} />
      </g>
    );
  return (
    <g>
      <clipPath id={clip}>
        <path d={SLAB} />
      </clipPath>
      <path d={LEAF} fill="#5f8a3c" />
      <path d="M636 104C560 150 470 214 372 300M566 148L560 96M520 180L508 116M566 148L624 160M520 180L590 204M470 216L552 250" fill="none" stroke="#86ad5c" strokeWidth="5" strokeLinecap="round" />
      {[250, 135, 20].map((x, i) => (
        <g key={x} transform={`translate(${x} ${[92, 112, 132][i]}) rotate(-9 200 120) scale(0.66)`}>
          <Slab spec={{ ...spec, belt: false }} clip={clip} />
        </g>
      ))}
    </g>
  );
}

/** A shiso leaf: two edges of teeth between the stem and the tip. */
const LEAF = (() => {
  const teeth = 9;
  const edge = (side: 1 | -1) =>
    Array.from({ length: teeth * 2 - 1 }, (_, i) => {
      const t = (i + 1) / (teeth * 2);
      const width = Math.sin(Math.PI * t ** 0.8) * 96 + (i % 2 ? 0 : 11);
      const [x, y] = [650 - 300 * t, 96 + 220 * t];
      return `${round(x + side * width * 0.6)} ${round(y + side * width * 0.82)}`;
    });
  return `M650 96L${edge(1).join("L")}L350 316L${edge(-1).reverse().join("L")}Z`;
})();

const GRAINS_IN_ROLL = (() => {
  const rand = seeded(12);
  return Array.from({ length: 11 }, (_, i) => {
    const angle = (i / 11) * Math.PI * 2 + rand() * 0.3;
    const r = 62 + rand() * 9;
    return { x: round(Math.cos(angle) * r), y: round(Math.sin(angle) * r), turn: Math.round((angle * 180) / Math.PI + 60 + rand() * 60) };
  });
})();

function Roll({ neta }: { neta: Neta }) {
  const { fill, line, edge } = coreOf(neta);
  return (
    <g>
      {[142, 330, 518].map((x, i) => (
        <g key={x} transform={`translate(${x} 252)`}>
          <circle cx="14" cy="-5" r="96" fill="#2a3a3c" />
          <circle r="96" fill="#1d2a2c" />
          <circle r="83" fill="#fffdfb" />
          {GRAINS_IN_ROLL.map((g, j) => (
            <ellipse key={j} cx={g.x} cy={g.y} rx="13" ry="7" transform={`rotate(${g.turn} ${g.x} ${g.y})`} fill="none" stroke="#e2c6bb" strokeWidth="4" />
          ))}
          <g transform={`rotate(${[-12, 8, 24][i]})`}>
            <rect x="-40" y="-36" width="80" height="72" rx="20" fill={fill} stroke={edge} strokeWidth="5" />
            <path d="M-22 -30C-14 -10 -16 10 -24 30M4 -33C12 -11 10 11 2 33M26 -28C32 -10 31 8 26 26" fill="none" stroke={line} strokeWidth="7" strokeLinecap="round" />
          </g>
        </g>
      ))}
    </g>
  );
}

function HandRoll({ neta }: { neta: Neta }) {
  const { fill, line, edge } = coreOf(neta);
  return (
    <g transform="translate(16 30) scale(0.93)">
      <g transform="translate(452 186) rotate(-32)">
        {[-50, 46, -2].map((y, i) => (
          <g key={y} transform={`translate(${[-34, -26, 0][i]} ${y}) rotate(${[-5, 7, 0][i]})`}>
            <rect x="-40" y="-27" width="200" height="54" rx="12" fill={fill} stroke={edge} strokeWidth="5" />
            <path d="M72 -20C80 -6 80 8 74 20M104 -20C112 -6 112 8 106 20M134 -20C142 -6 142 8 136 20" fill="none" stroke={line} strokeWidth="7" strokeLinecap="round" />
          </g>
        ))}
        <ellipse cx="0" cy="0" rx="46" ry="100" fill="#fffdfb" stroke="#ead3c9" strokeWidth="3" />
        {[-70, -38, -4, 30, 64].map((y, i) => (
          <ellipse key={y} cx={i % 2 ? 14 : -4} cy={y} rx="17" ry="9" transform={`rotate(${i * 37} ${i % 2 ? 14 : -4} ${y})`} fill="none" stroke="#e2c6bb" strokeWidth="4" />
        ))}
      </g>
      <path d="M84 344C70 340 72 326 84 318L390 106C414 140 452 198 506 270C402 306 240 342 84 344Z" fill="#1d2a2c" />
      <path d="M84 344C70 340 72 326 84 318L390 106C342 196 250 290 84 344Z" fill="#2a3a3c" />
    </g>
  );
}
