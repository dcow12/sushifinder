"use client";

import { formatDate, isStale } from "@/lib/format";
import { ordering, orderingFacts, type FormatClaim, type Formats } from "@/lib/ordering";
import { quote, safeUrl } from "@/lib/places";
import { useToday } from "@/lib/use-today";

const SOURCE_NAMES: Record<FormatClaim["source"], string> = {
  "own-site": "Its own site",
  ordering: "Its ordering page",
  social: "Its social page",
  press: "Local press",
};

/** Where a claim was read, and when. */
export function ClaimSource({ claim }: { claim: FormatClaim }) {
  const today = useToday();
  const url = safeUrl(claim.url);
  const name = SOURCE_NAMES[claim.source];
  return (
    <>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="link">
          {name}
          <span aria-hidden="true">&nbsp;↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        name
      )}
      , checked <time dateTime={claim.checked}>{formatDate(claim.checked)}</time>
      {isStale(claim.checked, today) && <span className="font-medium text-akami">. Ask before you go</span>}
    </>
  );
}

/** One line for lists: what is confirmed, what is not, and the page that says so. */
export function OrderingLine({ formats, className = "" }: { formats: Formats | null | undefined; className?: string }) {
  const { confirmed, open, proof } = ordering(formats);
  return (
    <p className={`wrap-anywhere ${className}`}>
      {confirmed && <span className="font-medium">{confirmed}</span>}
      <span className="text-sm text-muted">
        {confirmed && ". "}
        {open && `${open}. `}
        {proof && <ClaimSource claim={proof} />}
      </span>
    </p>
  );
}

/** Every way of ordering, with the words that prove it. */
export function OrderingFacts({ formats }: { formats: Formats | null | undefined }) {
  return (
    <section aria-labelledby="ordering" className="mb-14">
      <h2 id="ordering" className="text-xl font-light">
        How it sells sushi
      </h2>
      <dl className="mt-4 grid gap-x-10 border-t border-soy sm:grid-cols-2">
        {orderingFacts(formats).map(({ name, answer, claim }) => (
          <div key={name} className="border-b border-line py-4">
            <dt className="text-sm text-muted">{name}</dt>
            <dd className="mt-0.5">
              <span className={claim ? "text-lg font-medium" : "text-lg font-light text-muted"}>{answer}</span>
              {claim && (
                <>
                  <q className="mt-2 block border-l-2 border-chutoro pl-3 wrap-anywhere [quotes:none]">{quote(claim.quote, 160)}</q>
                  <span className="mt-2 block text-sm text-muted">
                    <ClaimSource claim={claim} />
                  </span>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {formats?.note && <p className="mt-3 max-w-2xl text-muted">{formats.note}</p>}
    </section>
  );
}
