import Link from "next/link";
import { Nigiri } from "@/components/art/nigiri";
import { Reveal } from "@/components/reveal";
import { AS_OF, ayceTiers, getCut, items, restaurants } from "@/lib/catalog";
import { formatPrice } from "@/lib/format";
import { explain, NO_TASTE, recommend, type Verdict } from "@/lib/taste";

const RATED: [string, Verdict][] = [
  ["otoro", "love"],
  ["salmon-belly", "love"],
  ["uni", "no"],
];
const [pick] = recommend(
  { restaurants, items, ayceTiers },
  { ...NO_TASTE, ratings: Object.fromEntries(RATED) },
  { maxDistance: null, maxPiecePrice: null },
  AS_OF,
).filter((p) => p.cut.rare);

/** Three rated plates and the pick they really lead to. */
export function TasteTeaser() {
  return (
    <section className="on-dark overflow-hidden bg-soy text-blush">
      <div className="wrap py-24 md:py-32">
        <Reveal>
          <p className="mb-3 font-medium">Demo on sample menus</p>
          <h2 className="display max-w-[14ch] text-page">Name two you love</h2>
        </Reveal>
        <div className="mt-14 grid items-center gap-x-12 gap-y-14 lg:mt-20 lg:grid-cols-[1.1fr_1fr]">
          <ul className="belt-still">
            {RATED.map(([id, verdict]) => {
              const cut = getCut(id);
              return (
                <li key={id} className="belt-slot w-auto! min-w-0 flex-1! px-1.5!" data-verdict={verdict}>
                  <div className="belt-plate w-full!" style={{ "--rim": "var(--color-chutoro)" } as React.CSSProperties}>
                    <Nigiri neta={cut.neta} simple className="relative w-[86%]" />
                  </div>
                  <p className="mt-6 text-lg font-medium max-sm:text-base">{cut.label}</p>
                  <p className="text-chutoro">{verdict === "love" ? "Love it" : "Pass"}</p>
                </li>
              );
            })}
          </ul>
          <div className="border-t border-blush/25 pt-8 lg:border-l lg:border-t-0 lg:py-4 lg:pl-12">
            <p className="text-lg font-light text-chutoro">So try</p>
            <p className="display mt-2 text-section">{pick.cut.label}</p>
            <ul className="mt-5 text-xl font-light">
              {pick.reasons
                .filter((r) => !r.against)
                .slice(0, 2)
                .map(explain)
                .map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
            </ul>
            <p className="mt-3 text-chutoro">
              {formatPrice(pick.perPiece)} a piece at {pick.restaurant.name}
            </p>
            <Link href="/taste" className="btn btn-pale mt-8">
              Rate some plates
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
