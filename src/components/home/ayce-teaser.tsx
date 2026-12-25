import Link from "next/link";
import { Reveal } from "@/components/reveal";
import { comparePlan } from "@/lib/ayce";
import { ayceTiers, getRestaurant, items } from "@/lib/catalog";
import { formatPrice, formatPriceShort } from "@/lib/format";

const PLAN = { akami: 8, salmon: 4, hamachi: 4, hotate: 4, uni: 2 };
const pieces = Object.values(PLAN).reduce((a, b) => a + b, 0);
const restaurant = getRestaurant("c");
const { comparisons, alaCarteTotal } = comparePlan(
  ayceTiers.filter((t) => t.restaurantId === "c"),
  items.filter((i) => i.restaurantId === "c"),
  PLAN,
);
const premium = comparisons.find((c) => c.tier.id === "c-premium")!;

export function AyceTeaser() {
  return (
    <section className="on-dark bg-glaze text-blush">
      <div className="wrap py-24 md:py-36">
        <Reveal>
          <p className="mb-3 font-medium">Demo on sample menus</p>
          <h2 className="display max-w-[12ch] text-page">Is all you can eat worth it?</h2>
        </Reveal>
        <div className="mt-12 grid gap-10 md:mt-20 md:grid-cols-[1fr_1fr_1.1fr] md:items-end">
          <p>
            <span className="display tabular block text-section">{formatPrice(alaCarteTotal)}</span>
            <span className="mt-3 block text-lg font-light text-glaze-pale">{pieces} pieces, ordered one by one</span>
          </p>
          <p>
            <span className="display tabular block text-section">{formatPrice(premium.ayceTotal)}</span>
            <span className="mt-3 block text-lg font-light text-glaze-pale">
              The same {pieces} with {premium.tier.name}, {formatPriceShort(premium.tier.price)}
            </span>
          </p>
          <div className="md:justify-self-end">
            <p className="max-w-sm text-lg font-light">
              That is one order at {restaurant.name}. Change a few pieces and the answer flips, because packages cap or
              leave out the expensive cuts.
            </p>
            <Link href="/ayce" className="btn btn-pale mt-6">
              Compare at real restaurants
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
