import type { Metadata } from "next";
import Link from "next/link";
import { PLANNED, WORKING } from "@/lib/roadmap";

export const metadata: Metadata = {
  title: "Roadmap",
  description: "What SushiFinder does today, what is planned, and how menu data is collected and checked.",
};

const RULES = [
  ["One page at a time", "A menu page is read once, when someone gives its link, and only if the site's robots.txt allows it."],
  ["Every fact has a source", "A price is stored with the menu line it was read from."],
  ["Dates are shown, not hidden", "Each line carries the day it was last checked. After 45 days it is flagged."],
  ["People have the last word", "Anything read by a machine is reviewed before it is saved."],
];

export default function RoadmapPage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display text-page">Roadmap</h1>

      <section className="mt-16 md:mt-24">
        <h2 className="text-xl font-light">Works today. Pick one to see it.</h2>
        <ul className="dim-list mt-5 border-t border-soy">
          {WORKING.map((item) => (
            <li key={item.title} className="border-b border-line">
              <Link
                href={item.href}
                className="sweep-row grid items-center gap-x-16 gap-y-2 py-5 lg:grid-cols-[1.1fr_1fr]"
              >
                <span className="display sweep w-fit text-row">{item.title}</span>
                <span className="max-w-[58ch] text-lg font-light">{item.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-28">
        <h2 className="display text-section">Not built yet</h2>
        <Pairs entries={PLANNED.map(({ title, text }) => [title, text])} />
      </section>

      <section className="mt-28">
        <h2 className="display text-section">How menus are checked</h2>
        <Pairs entries={RULES} />
      </section>
    </div>
  );
}

function Pairs({ entries }: { entries: string[][] }) {
  return (
    <dl className="mt-10 grid gap-x-16 gap-y-10 md:grid-cols-2">
      {entries.map(([title, text]) => (
        <div key={title} className="border-t border-line pt-5">
          <dt className="text-2xl font-light">{title}</dt>
          <dd className="mt-2 max-w-md text-muted">{text}</dd>
        </div>
      ))}
    </dl>
  );
}
