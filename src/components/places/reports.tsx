"use client";

import { useRef, useState } from "react";
import { formatDate, formatPrice, plural } from "@/lib/format";
import type { PlacePage } from "@/lib/places";
import { Contribute, FORMS, type ContributionKind } from "./contribute";

const KINDS: ContributionKind[] = ["price", "outdated", "closed", "correction"];

/** What visitors reported and a person approved, and the way to report something. */
export function Reports({ page: { place, reports } }: { page: PlacePage }) {
  const [kind, setKind] = useState<ContributionKind | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section aria-labelledby="reports" className="mt-16">
      {reports.length > 0 && (
        <>
          <h2 className="text-xl font-light">{plural(reports.length, "report")} from visitors</h2>
          <ul className="mb-14 mt-3">
            {reports.map((report, index) => (
              <li key={index} className="border-b border-line py-3">
                {report.kind === "price"
                  ? `${report.details.item}, ${formatPrice(Number(report.details.price))}${report.details.pieces ? ` for ${report.details.pieces}` : ""}`
                  : report.kind === "correction"
                    ? `${report.details.field}: ${report.details.value}`
                    : FORMS[report.kind].title}
                {report.details.note && `. ${report.details.note}`}
                <span className="block text-sm text-muted">Sent by a visitor on {formatDate(report.sentOn)}, not on the restaurant’s own menu</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h2 id="reports" ref={heading} tabIndex={-1} className="text-xl font-light outline-none">
        Been here lately?
      </h2>
      <div className="mt-4 flex flex-wrap gap-2">
        {KINDS.map((option) => (
          <button key={option} type="button" className="chip min-h-11" data-on={kind === option} aria-expanded={kind === option} onClick={() => setKind(kind === option ? null : option)}>
            {FORMS[option].title}
          </button>
        ))}
      </div>
      {kind && (
        <Contribute
          key={kind}
          kind={kind}
          place={place.id}
          onDone={() => {
            setKind(null);
            heading.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </section>
  );
}
