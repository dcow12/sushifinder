import { listCuts } from "@/lib/describe";
import { formatPriceShort, midSentence } from "@/lib/format";
import type { Exclusion } from "@/lib/search";

/** Packages that were checked and leave the craving out. */
export function Exclusions({ exclusions }: { exclusions: Exclusion[] }) {
  if (!exclusions.length) return null;
  return (
    <section className="mt-14 border border-glaze p-[min(1.5rem,6.5vw)]" aria-labelledby="ruled-out">
      <h2 id="ruled-out" className="text-xl font-light text-glaze">
        AYCE packages that leave it out
      </h2>
      <ul className="mt-3">
        {exclusions.map(({ tier, restaurant, cuts }) => (
          <li key={tier.id} className="flex flex-wrap justify-between gap-x-6 border-t border-line py-3">
            <span>
              {tier.name}, {formatPriceShort(tier.price)} at{" "}
              <span className="whitespace-nowrap">{restaurant.name}</span>
            </span>
            <span className="text-muted">No {midSentence(listCuts(cuts.map((c) => c.id)))}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
