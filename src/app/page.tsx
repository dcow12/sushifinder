import Link from "next/link";
import { AyceTeaser } from "@/components/home/ayce-teaser";
import { CravingsList } from "@/components/home/cravings-list";
import { CitationDemo, FinePrintDemo, NamesDemo, PiecePriceDemo } from "@/components/home/demos";
import { Hero } from "@/components/home/hero";
import { HowItWorks } from "@/components/home/how-it-works";
import { RareTeaser } from "@/components/home/rare-teaser";
import { ReaderTeaser } from "@/components/home/reader-teaser";
import { TasteTeaser } from "@/components/home/taste-teaser";
import { Reveal } from "@/components/reveal";
import { SectionLabel } from "@/components/section-label";
import { ayceTiers, cuts, items, restaurants } from "@/lib/catalog";
import { lowerFirst } from "@/lib/format";
import { PLANNED } from "@/lib/roadmap";
import { listWords } from "@/lib/taste";

const STATS = [
  { value: restaurants.length, label: "Sample restaurants" },
  { value: items.length + ayceTiers.length, label: "Menu lines" },
  { value: cuts.length, label: "Cuts it knows" },
];

export default function HomePage() {
  return (
    <>
      <Hero stats={STATS} />

      <section className="wrap py-28 md:py-44">
        <Reveal>
          <p className="quiet max-w-[26ch] text-[clamp(2rem,5vw,4.5rem)]! md:ml-[16%]">
            You never crave a restaurant. You crave one bite of one fish, and then you read nine menus to find it.
          </p>
        </Reveal>
      </section>

      <section className="wrap pb-28 md:pb-40">
        <SectionLabel as="h2">Cravings, cheapest nigiri first</SectionLabel>
        <CravingsList />
      </section>

      <section className="wrap pb-20 md:pb-32">
        <SectionLabel as="h2">How a menu becomes an answer</SectionLabel>
        <HowItWorks
          steps={[
            {
              title: "One fish, many names",
              text: "Fatty tuna, toro and otoro sit on the same map, so any of them finds the others.",
              demo: <NamesDemo />,
            },
            {
              title: "Priced by the piece",
              text: "Two for $17 and six for $39 are hard to compare. One piece against one piece is not.",
              demo: <PiecePriceDemo />,
            },
            {
              title: "The AYCE fine print",
              text: "Packages are read cut by cut: what is unlimited, what is capped and what costs extra.",
              demo: <FinePrintDemo />,
            },
            {
              title: "The line it came from",
              text: "Every result carries its menu line and the day it was last checked.",
              demo: <CitationDemo />,
            },
          ]}
        />
      </section>

      <AyceTeaser />

      <ReaderTeaser />
      <TasteTeaser />
      <RareTeaser />

      <section className="wrap pb-24 md:pb-32">
        <SectionLabel as="h2">Planned, not built yet</SectionLabel>
        <p className="quiet mt-8 max-w-[40ch] text-[clamp(1.375rem,2.4vw,2rem)]!">
          {listWords(PLANNED.map((item, index) => (index ? lowerFirst(item.title) : item.title)))}.{" "}
          <Link href="/roadmap" className="link">
            Read the roadmap
          </Link>
        </p>
      </section>
    </>
  );
}
