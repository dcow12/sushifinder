import { useId } from "react";
import type { Neta } from "@/lib/types";
import { round, seeded } from "./random";

/**
 * One drawing, many cuts. The slab is described by its front and back edges,
 * and every marking (fat lines, skin, grill marks) is placed along those edges
 * so it follows the drape of the fish over the rice.
 */

type Pt = [number, number];
type Bezier = [Pt, Pt, Pt, Pt];

const FRONT: Bezier[] = [
  [[62, 284], [130, 246], [220, 216], [322, 212]],
  [[322, 212], [424, 208], [522, 226], [588, 268]],
];
const BACK: Bezier[] = [
  [[40, 250], [70, 170], [190, 92], [326, 84]],
  [[326, 84], [462, 76], [576, 144], [606, 238]],
];

function along(path: Bezier[], t: number): Pt {
  const clamped = Math.min(0.9999, Math.max(0, t)) * path.length;
  const [a, b, c, d] = path[Math.floor(clamped)];
  const u = clamped % 1;
  const v = 1 - u;
  const mix = (i: 0 | 1) =>
    v ** 3 * a[i] + 3 * v * v * u * b[i] + 3 * v * u * u * c[i] + u ** 3 * d[i];
  return [mix(0), mix(1)];
}

/** A point on the slab: t runs left to right, s from the front edge to the back. */
function onSlab(t: number, s: number): Pt {
  const f = along(FRONT, t);
  const b = along(BACK, t);
  return [f[0] + (b[0] - f[0]) * s, f[1] + (b[1] - f[1]) * s];
}

const at = ([x, y]: Pt) => `${round(x)} ${round(y)}`;
const bez = (path: Bezier[]) => path.map(([, b, c, d]) => `C${at(b)} ${at(c)} ${at(d)}`).join("");
const reversed = (path: Bezier[]): Bezier[] =>
  [...path].reverse().map(([a, b, c, d]) => [d, c, b, a]);

export const SLAB = `M${at(FRONT[0][0])}${bez(FRONT)}Q612 262 ${at(BACK[1][3])}${bez(reversed(BACK))}Q38 276 ${at(FRONT[0][0])}Z`;
const LIP_DROP = 17;
const LIP = (() => {
  const down = FRONT.map((seg) => seg.map(([x, y]) => [x, y + LIP_DROP]) as Bezier);
  return `M${at(FRONT[0][0])}${bez(FRONT)}Q600 276 ${at(down[1][3])}${bez(reversed(down))}Q52 296 ${at(FRONT[0][0])}Z`;
})();

interface Marks {
  seed: number;
  count: number;
  /** Width of one line as a share of the slab. */
  width: [number, number];
  /** How far the far end leans to the right. */
  lean: number;
  bow?: number;
  color: string;
  opacity?: number;
  from?: number;
  to?: number;
}

/** Tapered stripes that run from the front edge to the back edge. */
function stripes({ seed, count, width, lean, bow = 0.03, from = -0.1, to = 1.05 }: Marks): string {
  const rand = seeded(seed);
  let d = "";
  for (let i = 0; i < count; i++) {
    const t = from + ((i + 0.25 + rand() * 0.5) / count) * (to - from);
    const w = width[0] + rand() * (width[1] - width[0]);
    const tip = w * (0.15 + rand() * 0.6);
    const b = bow * (0.6 + rand() * 0.8);
    const l = lean * (0.85 + rand() * 0.3);
    d +=
      `M${at(onSlab(t, -0.16))}C${at(onSlab(t + l * 0.2 + b, 0.3))} ${at(onSlab(t + l * 0.6 + b, 0.7))} ${at(onSlab(t + l, 1.04))}` +
      `L${at(onSlab(t + l + tip, 1.04))}C${at(onSlab(t + l * 0.6 + b + w, 0.7))} ${at(onSlab(t + l * 0.2 + b + w, 0.3))} ${at(onSlab(t + w, -0.16))}Z`;
  }
  return d;
}

/** A band that follows the length of the slab between two depths. */
function band(s0: number, s1: number, wobble = 0, seed = 1): string {
  const rand = seeded(seed);
  const steps = 18;
  const top: Pt[] = [];
  const bottom: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    top.push(onSlab(t, s1 + (rand() - 0.5) * wobble));
    bottom.push(onSlab(t, s0 + (rand() - 0.5) * wobble));
  }
  return smooth([...top, ...bottom.reverse()]);
}

/** Closed curve through the midpoints of a polygon. */
function smooth(points: Pt[]): string {
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = points.length;
  let d = `M${at(mid(points[n - 1], points[0]))}`;
  for (let i = 0; i < n; i++) d += `Q${at(points[i])} ${at(mid(points[i], points[(i + 1) % n]))}`;
  return `${d}Z`;
}

const RICE = "M118 262C112 226 160 196 322 196S534 224 530 262C538 300 528 346 478 350C380 358 262 358 168 350C120 346 110 300 118 262Z";

const GRAINS = (() => {
  const rand = seeded(11);
  const out: { x: number; y: number; r: number; tone: number }[] = [];
  for (let row = 0; row < 8; row++) {
    const y = 214 + row * 18;
    const inset = row === 7 ? 34 : row === 0 ? 30 : 4;
    for (let x = 128 + inset + (row % 2) * 13; x < 522 - inset; x += 27) {
      out.push({
        x: round(x + (rand() - 0.5) * 12),
        y: round(y + (rand() - 0.5) * 9),
        r: Math.round(rand() * 180),
        tone: rand(),
      });
    }
  }
  return out;
})();

function Rice({ simple }: { simple?: boolean }) {
  if (simple) {
    return (
      <g>
        <path d={RICE} fill="#fffdfb" stroke="#ead3c9" strokeWidth="3" />
        {GRAINS.filter((_, i) => i % 5 === 0).map((g, i) => (
          <ellipse
            key={i}
            cx={g.x}
            cy={g.y}
            rx="18"
            ry="10"
            transform={`rotate(${g.r} ${g.x} ${g.y})`}
            fill="none"
            stroke="#e2c6bb"
            strokeWidth="4"
          />
        ))}
      </g>
    );
  }
  return (
    <g>
      <path d={RICE} fill="#f4e4dc" />
      {GRAINS.map((g, i) => (
        <ellipse
          key={i}
          cx={g.x}
          cy={g.y}
          rx="16"
          ry="9"
          transform={`rotate(${g.r} ${g.x} ${g.y})`}
          fill={g.tone > 0.72 ? "#fff8f3" : "#fffdfb"}
          stroke="#ead3c9"
          strokeWidth="1.6"
        />
      ))}
    </g>
  );
}

interface SlabSpec {
  base: string;
  lip: string;
  marks?: Marks[];
  bands?: { d: string; fill: string; opacity?: number }[];
  belt?: boolean;
  tail?: boolean;
}

const FAT = "#fff1ec";

export const SLABS: Partial<Record<Neta, SlabSpec>> = {
  otoro: {
    base: "#f2a5a1", lip: "#dd7f80",
    marks: [
      { seed: 5, count: 15, width: [0.016, 0.036], lean: 0.17, color: FAT },
      { seed: 23, count: 22, width: [0.004, 0.009], lean: 0.2, color: FAT, opacity: 0.85 },
    ],
  },
  chutoro: {
    base: "#dd6468", lip: "#bd444d",
    bands: [{ d: band(-0.2, 0.3, 0.05, 4), fill: "#c53f4b", opacity: 0.55 }],
    marks: [
      { seed: 8, count: 11, width: [0.007, 0.018], lean: 0.16, color: "#ffe1da" },
      { seed: 31, count: 13, width: [0.003, 0.006], lean: 0.19, color: "#ffe1da", opacity: 0.7 },
    ],
  },
  akami: {
    base: "#b21f38", lip: "#86122a",
    marks: [{ seed: 12, count: 12, width: [0.004, 0.01], lean: 0.12, color: "#cf4a58", opacity: 0.75 }],
  },
  albacore: {
    base: "#f3cfc2", lip: "#b98671",
    bands: [{ d: band(0.84, 1.1, 0.06, 7), fill: "#a66a50" }],
    marks: [{ seed: 14, count: 10, width: [0.005, 0.012], lean: 0.12, color: "#fff4ee", opacity: 0.8 }],
  },
  salmon: {
    base: "#f58a5c", lip: "#dc6a40",
    marks: [{ seed: 9, count: 10, width: [0.014, 0.026], lean: 0.2, bow: 0.05, color: "#ffe6d8" }],
  },
  hamachi: {
    base: "#f6d9c8", lip: "#c06a64",
    bands: [{ d: band(-0.2, 0.16, 0.05, 9), fill: "#c4545a" }, { d: band(0.14, 0.26, 0.05, 10), fill: "#e59d90", opacity: 0.7 }],
    marks: [{ seed: 17, count: 9, width: [0.005, 0.012], lean: 0.15, color: "#fffaf5", opacity: 0.9 }],
  },
  hotate: {
    base: "#fbeedd", lip: "#e6cdb2",
    marks: [{ seed: 18, count: 16, width: [0.003, 0.007], lean: 0.04, color: "#ecd5bb", opacity: 0.9 }],
  },
  amaebi: {
    base: "#f7c3b5", lip: "#e39a8c",
    bands: [{ d: band(0.4, 0.5, 0.06, 13), fill: "#fde4da", opacity: 0.9 }],
    marks: [{ seed: 19, count: 7, width: [0.008, 0.014], lean: 0.06, color: "#ee9f91", opacity: 0.6 }],
    tail: true,
  },
  ebi: {
    base: "#fff1e6", lip: "#e9a98a",
    marks: [{ seed: 20, count: 8, width: [0.05, 0.07], lean: 0.05, color: "#ef7f55", opacity: 0.92 }],
    bands: [{ d: band(0.44, 0.52, 0.03, 12), fill: "#fff8f1", opacity: 0.9 }],
    tail: true,
  },
  unagi: {
    base: "#8a431f", lip: "#5d2a12",
    bands: [{ d: band(0.5, 0.82, 0.1, 15), fill: "#b8642d", opacity: 0.85 }, { d: band(0.62, 0.7, 0.05, 16), fill: "#e9a45c", opacity: 0.75 }],
    marks: [{ seed: 21, count: 9, width: [0.01, 0.018], lean: -0.06, color: "#4a1f0c", opacity: 0.7 }],
    belt: true,
  },
  saba: {
    base: "#e9c6bd", lip: "#b98b86",
    bands: [{ d: band(0.5, 1.1, 0.05, 17), fill: "#8fa3b5" }, { d: band(0.8, 1.1, 0.08, 18), fill: "#46617e" }],
    marks: [{ seed: 22, count: 13, width: [0.01, 0.018], lean: 0.02, color: "#2e4763", opacity: 0.35 }],
  },
  whitefish: {
    base: "#fbe9e2", lip: "#e5bfb4",
    bands: [{ d: band(0.82, 1.1, 0.06, 19), fill: "#ee9d96", opacity: 0.8 }],
    marks: [{ seed: 24, count: 10, width: [0.005, 0.011], lean: 0.14, color: "#f0c4ba", opacity: 0.8 }],
  },
  kinmedai: {
    base: "#f9d9cf", lip: "#d99a8d",
    bands: [{ d: band(0.46, 1.1, 0.05, 20), fill: "#d8383e" }, { d: band(0.46, 0.54, 0.05, 21), fill: "#f7b3a6" }],
    marks: [{ seed: 25, count: 6, width: [0.016, 0.028], lean: 0.1, color: "#5b1a1a", opacity: 0.4 }],
  },
  nodoguro: {
    base: "#fcebdf", lip: "#dcae98",
    bands: [
      { d: band(0.58, 1.1, 0.05, 40), fill: "#e08a80" },
      { d: band(0.58, 0.64, 0.05, 41), fill: "#f8d3c4" },
      { d: band(0.9, 1.1, 0.04, 42), fill: "#c8656a" },
    ],
    marks: [
      { seed: 43, count: 9, width: [0.01, 0.024], lean: 0.32, color: "#4a1c14", opacity: 0.55 },
      { seed: 44, count: 12, width: [0.003, 0.006], lean: 0.32, color: "#fff6ef", opacity: 0.7 },
    ],
  },
  wagyu: {
    base: "#c8434a", lip: "#7d3a2c",
    bands: [{ d: band(0.88, 1.1, 0.05, 22), fill: "#7a3a2a" }],
    marks: [
      { seed: 26, count: 18, width: [0.004, 0.016], lean: 0.1, bow: 0.06, color: "#ffe3d8" },
      { seed: 27, count: 16, width: [0.003, 0.009], lean: -0.14, bow: 0.05, color: "#ffe3d8", opacity: 0.85 },
    ],
  },
  tamago: {
    base: "#f7c948", lip: "#dba222",
    bands: [{ d: band(0.3, 0.35, 0.02, 23), fill: "#e8b02f" }, { d: band(0.62, 0.66, 0.02, 24), fill: "#e8b02f" }],
    belt: true,
  },
  tako: {
    base: "#fdebe6", lip: "#a8405a",
    bands: [{ d: band(0.74, 1.1, 0.14, 25), fill: "#b24a64" }, { d: band(-0.2, 0.1, 0.12, 26), fill: "#b24a64" }],
  },
  kani: {
    base: "#fff4ec", lip: "#e6b9a8",
    bands: [
      { d: band(-0.2, 0.24, 0.04, 45), fill: "#dc3f34" },
      { d: band(0.2, 0.27, 0.04, 46), fill: "#f39a86", opacity: 0.8 },
    ],
    marks: [{ seed: 47, count: 20, width: [0.003, 0.007], lean: 0.03, bow: 0, color: "#e9cdbf", opacity: 0.9 }],
    belt: true,
  },
  ika: {
    base: "#fdf4ee", lip: "#e7cfc6",
    marks: [
      { seed: 28, count: 17, width: [0.003, 0.004], lean: 0.12, bow: 0, color: "#dfc1b7" },
      { seed: 29, count: 17, width: [0.003, 0.004], lean: -0.12, bow: 0, color: "#dfc1b7" },
    ],
  },
};

export function Slab({ spec, clip }: { spec: SlabSpec; clip: string }) {
  const belt = [0.44, 0.56].map((t) => [onSlab(t, 1.02), onSlab(t, -0.02)]);
  return (
    <g>
      {spec.tail && (
        <path d="M586 236C612 204 636 196 634 216C650 214 650 236 634 242C640 258 618 268 590 262Z" fill="#e2603f" />
      )}
      <path d={LIP} fill={spec.lip} />
      <path d={SLAB} fill={spec.base} />
      <g clipPath={`url(#${clip})`}>
        {spec.bands?.map((b, i) => <path key={i} d={b.d} fill={b.fill} opacity={b.opacity} />)}
        {spec.marks?.map((m, i) => <path key={i} d={stripes(m)} fill={m.color} opacity={m.opacity} />)}
        <path d={band(0.9, 0.955, 0.01, 2)} fill="#fff" opacity="0.28" />
      </g>
      {spec.belt && (
        <path
          d={`M${at(belt[0][0])}L${at(belt[1][0])}L${at(belt[1][1])}C366 280 366 320 362 354L286 354C280 320 280 280 ${at(belt[0][1])}Z`}
          fill="#1d2a2c"
        />
      )}
    </g>
  );
}

const BEADS = (() => {
  const rand = seeded(6);
  const out: { x: number; y: number; r: number }[] = [];
  for (let row = 0; row < 5; row++) {
    const y = 128 + row * 19;
    const half = [104, 148, 162, 150, 112][row];
    for (let x = 320 - half + (row % 2) * 14; x <= 320 + half; x += 33)
      out.push({ x: round(x + (rand() - 0.5) * 8), y: round(y + (rand() - 0.5) * 6), r: round(18 + rand() * 4) });
  }
  return out;
})();

const LOBES = [
  [206, 172, -22], [262, 148, -12], [324, 138, 2], [388, 148, 14], [436, 174, 24],
  [234, 196, -14], [296, 186, -5], [358, 186, 7], [408, 200, 16],
] as const;

/** Soft toppings need something around them: nori here, a small dish when served alone. */
function Gunkan({ neta }: { neta: Neta }) {
  return (
    <g>
      <path d="M146 188C146 160 224 140 320 140S494 160 494 188V312C494 338 416 356 320 356S146 338 146 312Z" fill="#1d2a2c" />
      <path d="M146 206C150 232 226 250 320 250S490 232 494 206V188H146Z" fill="#2a3a3c" />
      <path d="M180 246V338M232 254V350M410 254V350M462 244V338" stroke="#2a3a3c" strokeWidth="3" />
      <ellipse cx="320" cy="188" rx="174" ry="48" fill="#fffaf6" />
      <Topping neta={neta} />
    </g>
  );
}

export function Topping({ neta }: { neta: Neta }) {
  return (
    <g>
      {neta === "ikura" &&
        BEADS.map((b, i) => (
          <g key={i}>
            <circle cx={b.x} cy={b.y} r={b.r} fill="#f0592a" stroke="#c93d17" strokeWidth="1.5" />
            <circle cx={b.x + 4} cy={b.y + 5} r={b.r * 0.42} fill="#f98a4e" />
            <circle cx={b.x - 6} cy={b.y - 7} r="4" fill="#ffe3d2" />
          </g>
        ))}
      {neta === "uni" &&
        LOBES.map(([x, y, r], i) => (
          <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
            <path d="M-26 34C-36 4 -26 -44 0 -46S36 4 26 34C16 46 -16 46 -26 34Z" fill={i % 2 ? "#ec9a2c" : "#f2a93b"} stroke="#cf7c17" strokeWidth="2" />
            <path d="M0 -36V30M-12 -18V24M12 -18V24" stroke="#cf7c17" strokeWidth="2.4" strokeDasharray="3 6" strokeLinecap="round" />
          </g>
        ))}
      {neta === "negitoro" && (
        <g>
          <path d="M160 190C168 140 238 104 322 106S478 140 482 190C470 222 400 232 320 232S174 222 160 190Z" fill="#df7375" />
          {NEGI.map((n, i) => (
            <path key={i} d={`M${n.x} ${n.y}l${n.dx} ${n.dy}`} stroke={n.c} strokeWidth={n.w} strokeLinecap="round" />
          ))}
        </g>
      )}
    </g>
  );
}

const NEGI = (() => {
  const rand = seeded(44);
  return Array.from({ length: 84 }, (_, i) => {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand());
    const scallion = i % 7 === 0;
    return {
      x: round(320 + Math.cos(a) * r * 146),
      y: round(170 + Math.sin(a) * r * 48),
      dx: round((rand() - 0.5) * 30),
      dy: round((rand() - 0.5) * 12),
      w: scallion ? 7 : 8,
      c: scallion ? "#7e9c3f" : ["#f3aaa5", "#c94f57", "#fbd2cb"][i % 3],
    };
  });
})();

export const ON_GUNKAN = new Set<Neta>(["uni", "ikura", "negitoro"]);

interface NigiriProps {
  neta: Neta;
  className?: string;
  title?: string;
  /** Fewer grains, for small sizes and long lists. */
  simple?: boolean;
}

export function Nigiri({ neta, className, title, simple }: NigiriProps) {
  const id = useId();
  const clip = `slab${id.replace(/[^a-zA-Z0-9]/g, "")}`;
  const spec = SLABS[neta];
  return (
    <svg
      viewBox="20 70 640 310"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <ellipse cx="324" cy="352" rx="226" ry="17" fill="#2b0a12" opacity="0.14" />
      {ON_GUNKAN.has(neta) || !spec ? (
        <Gunkan neta={neta} />
      ) : (
        <>
          <clipPath id={clip}>
            <path d={SLAB} />
          </clipPath>
          <Rice simple={simple} />
          <Slab spec={spec} clip={clip} />
        </>
      )}
    </svg>
  );
}
