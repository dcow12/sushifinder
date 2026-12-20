import { seeded } from "@/components/art/random";
import type { Grain } from "@/lib/facets";

const BINS = 22;
const ROOM = 30;

/** One grain of rice per menu line, piled above the slider at the value it has. */
export function Grains({ grains, min, end, limit }: { grains: Grain[]; min: number; end: number; limit: number | null }) {
  const rand = seeded(grains.length);
  const piles = new Map<number, Grain[]>();
  for (const grain of [...grains].sort((a, b) => Number(a.ayce) - Number(b.ayce) || a.at - b.at)) {
    const share = (Math.min(end, Math.max(min, grain.at)) - min) / (end - min);
    const bin = Math.round(share * BINS);
    piles.set(bin, [...(piles.get(bin) ?? []), grain]);
  }
  const tallest = Math.max(1, ...[...piles.values()].map((pile) => pile.length));
  const step = Math.min(6, ROOM / tallest);
  return (
    <span className="grains" aria-hidden="true">
      {[...piles].flatMap(([bin, pile]) =>
        pile.map((grain, height) => (
          <i
            key={`${bin}-${height}`}
            data-ayce={grain.ayce}
            data-out={limit !== null && grain.at > limit}
            style={{
              left: `${(bin / BINS) * 100}%`,
              bottom: Math.round(height * step * 10) / 10,
              rotate: `${Math.round(rand() * 24 - 12)}deg`,
            }}
          />
        )),
      )}
    </span>
  );
}
