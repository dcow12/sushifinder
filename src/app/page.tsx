import Link from "next/link";
import { AyceTeaser } from "@/components/home/ayce-teaser";
import { CravingsList } from "@/components/home/cravings-list";
import { Hero } from "@/components/home/hero";
import { HowItWorks } from "@/components/home/how-it-works";
import { RareTeaser } from "@/components/home/rare-teaser";
import { ReaderTeaser } from "@/components/home/reader-teaser";
import { TasteTeaser } from "@/components/home/taste-teaser";
import { Reveal } from "@/components/reveal";
import { SectionLabel } from "@/components/section-label";
import { cuts } from "@/lib/catalog";
import { lowerFirst } from "@/lib/format";
import { realCounts } from "@/lib/real-counts";
import { PLANNED } from "@/lib/roadmap";
import { listWords } from "@/lib/taste";

const real = realCounts();

const STATS = [
  { value: real.sushi, label: "Sushi places" },
  { value: real.read, label: "Menus read" },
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
        <CravingsList rows={real.rows} />
        <p className="mt-6 max-w-2xl text-muted">Lowest price for one piece on the few real menus that state both a price and a number of pieces. Read by software, so check before you go.</p>
      </section>

      <section className="wrap pb-20 md:pb-32">
        <SectionLabel as="h2">How a menu becomes an answer</SectionLabel>
        <HowItWorks />
      </section>

      <AyceTeaser />

      <ReaderTeaser />
      <TasteTeaser />
      <RareTeaser />

      <section className="wrap pb-24 md:pb-32">
        <SectionLabel as="h2">Planned, not built yet</SectionLabel>
        <p className="quiet mt-8 max-w-[40ch] text-lead!">
          {listWords(PLANNED.map((item, index) => (index ? lowerFirst(item.title) : item.title)))}.{" "}
          <Link href="/roadmap" className="link">
            Read the roadmap
          </Link>
        </p>
      </section>
    </>
  );
}
