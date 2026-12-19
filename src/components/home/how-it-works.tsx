"use client";

import { useEffect, useRef, useState } from "react";
import { CitationDemo, FinePrintDemo, NamesDemo, PiecePriceDemo } from "./demos";

const STEPS = [
  {
    title: "One fish has many names",
    text: "Fatty tuna, toro and otoro sit on the same map, so any of them finds the others.",
    Demo: NamesDemo,
  },
  {
    title: "Priced by the piece",
    text: "Two for $17 and six for $39 are hard to compare. One piece against one piece is not.",
    Demo: PiecePriceDemo,
  },
  {
    title: "The AYCE fine print",
    text: "Packages are read cut by cut: what is unlimited, what is capped and what costs extra.",
    Demo: FinePrintDemo,
  },
  {
    title: "The line it came from",
    text: "Every result carries its menu line and the day it was last checked.",
    Demo: CitationDemo,
  },
];

/**
 * A list on the left drives the panel on the right: whichever title is closest
 * to the middle of the screen decides what the panel shows. On small screens
 * each panel simply follows its title.
 *
 * Both layouts are in the page, so the panels are drawn here and not passed in:
 * a drawing made once and placed twice would repeat its ids.
 */
export function HowItWorks() {
  const [active, setActive] = useState(0);
  const rows = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const middle = window.innerHeight * 0.46;
      let best = 0;
      let distance = Infinity;
      rows.current.forEach((row, index) => {
        if (!row) return;
        const box = row.getBoundingClientRect();
        const d = Math.abs(box.top + box.height / 2 - middle);
        if (d < distance) {
          distance = d;
          best = index;
        }
      });
      setActive(best);
    };
    const request = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
    };
  }, []);

  return (
    <div className="grid lg:grid-cols-[1.05fr_1fr] lg:gap-16">
      <ol className="lg:py-[14vh]">
        {STEPS.map(({ title, text, Demo }, index) => (
          <li
            key={title}
            ref={(node) => {
              rows.current[index] = node;
            }}
            data-active={index === active}
            className="group relative border-line py-12 max-lg:border-b lg:flex lg:min-h-[52vh] lg:flex-col lg:justify-center lg:pl-8"
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-[16%] left-0 hidden w-1 origin-top scale-y-0 bg-akami transition-transform duration-500 ease-slice group-data-[active=true]:scale-y-100 lg:block"
            />
            <h3 className="display text-section transition-colors duration-300 lg:group-data-[active=true]:text-akami">
              {title}
            </h3>
            <p className="mt-4 max-w-md text-lg font-light transition-opacity duration-300 lg:opacity-75 lg:group-data-[active=true]:opacity-100">
              {text}
            </p>
            <div className="mt-8 lg:hidden"><Demo /></div>
          </li>
        ))}
      </ol>
      <div className="hidden lg:block">
        <div className="sticky top-16 grid h-[calc(100svh-4rem)] items-center border-l border-line pl-16">
          {STEPS.map(({ title, text, Demo }, index) => (
            <div
              key={title}
              aria-hidden={index !== active}
              inert={index !== active}
              className="col-start-1 row-start-1 transition-[opacity,transform] duration-500 ease-settle data-[on=false]:translate-y-6 data-[on=false]:opacity-0"
              data-on={index === active}
            >
              <Demo />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
