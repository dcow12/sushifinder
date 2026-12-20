import type { Metadata } from "next";
import { PLANNED, WORKING, type RoadmapItem } from "@/lib/roadmap";

export const metadata: Metadata = {
  title: "Roadmap",
  description: "What SushiFinder does today, what is planned, and how menu data will be collected and checked.",
};

const RULES = [
  ["Public pages only", "Menus come from pages anyone can open, within each site's robots.txt and terms."],
  ["Every fact has a source", "A price is stored with the menu line it was read from."],
  ["Dates are shown, not hidden", "Each line carries the day it was last checked. After 45 days it is flagged."],
  ["People can correct it", "Anything read by a machine is reviewed before it is saved."],
];

export default function RoadmapPage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display text-[clamp(3.5rem,11vw,10rem)]">Roadmap</h1>
      <div className="mt-16 grid gap-20 lg:grid-cols-2 lg:gap-16">
        <List title="Works today" entries={WORKING} tone="text-akami" />
        <List title="Planned" entries={PLANNED} tone="text-muted" />
      </div>
      <section className="mt-28">
        <h2 className="display text-[clamp(2.75rem,7vw,6rem)]">How menus will be checked</h2>
        <dl className="mt-10 grid gap-x-16 gap-y-8 md:grid-cols-2">
          {RULES.map(([title, text]) => (
            <div key={title} className="border-t border-line pt-5">
              <dt className="text-2xl font-light">{title}</dt>
              <dd className="mt-2 max-w-md text-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

function List({ title, entries, tone }: { title: string; entries: RoadmapItem[]; tone: string }) {
  return (
    <section>
      <h2 className={`text-xl font-medium ${tone}`}>{title}</h2>
      <ul className="mt-4">
        {entries.map((item) => (
          <li key={item.title} className="border-t border-line py-6">
            <h3 className="display text-[clamp(2rem,3.6vw,3.25rem)]">{item.title}</h3>
            <p className="mt-3 max-w-md text-lg font-light">{item.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
