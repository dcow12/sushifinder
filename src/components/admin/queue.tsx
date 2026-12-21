"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FORMS } from "@/components/places/contribute";
import { adminApi } from "@/lib/admin";
import type { components } from "@/lib/api-schema";
import { getCut } from "@/lib/catalog";
import { formatDate, formatPriceShort } from "@/lib/format";
import type { CutId } from "@/lib/types";
import { safeUrl } from "@/lib/places";
import { toast, undoable } from "@/lib/toast";

type Schemas = components["schemas"];
type Kind = "submissions" | "duplicate" | "doubt" | "status" | "line";
type Answer = Exclude<Schemas["ItemVerdict"]["decision"], "pending">;

interface Row {
  id: string;
  title: string;
  why: string;
  place?: string | null;
  url?: string | null;
  cut?: string | null;
  price?: number | null;
  pieces?: number | null;
}

const TABS: { kind: Kind; label: string; yes: string; no: string }[] = [
  { kind: "submissions", label: "From visitors", yes: "Publish", no: "Turn down" },
  { kind: "duplicate", label: "Possible duplicates", yes: "Same place", no: "Two places" },
  { kind: "status", label: "May have closed", yes: "Closed", no: "Still open" },
  { kind: "doubt", label: "Doubtful names", yes: "Serves sushi", no: "Leave out" },
  { kind: "line", label: "Menu lines", yes: "Done", no: "Not sushi" },
];

const NEXT = "The next import acts on what you decide here.";
const NOTES: Record<Kind, string> = {
  submissions: "Reports show on the site as soon as you publish them.",
  duplicate: NEXT,
  status: NEXT,
  doubt: NEXT,
  line: "Say what a line is, and the next menu import publishes it as checked by a person. Anything else stays off the site.",
};

const STYLE_ANSWERS: { answer: Answer; label: string }[] = [
  { answer: "nigiri", label: "Nigiri" },
  { answer: "sashimi", label: "Sashimi" },
  { answer: "roll", label: "Roll" },
];

/** What the buttons of a row say. Only a menu line with a fish can be published. */
function answers(tab: (typeof TABS)[number], row: Row): { answer: Answer; label: string }[] {
  const no = { answer: "rejected" as const, label: tab.no };
  if (tab.kind !== "line") return [{ answer: "approved", label: tab.yes }, no];
  return row.cut ? [...STYLE_ANSWERS, no] : [{ answer: "rejected", label: tab.yes }];
}

const taken = (row: Row) =>
  `Read as ${getCut(row.cut as CutId).label.toLowerCase()}${row.price == null ? "" : `, ${formatPriceShort(row.price)}`}${row.pieces ? ` for ${row.pieces}` : ""}.`;

const pathOf = (kind: Kind) => (kind === "submissions" ? "/submissions" : `/queue?kind=${kind}`);

async function load(secret: string, kind: Kind): Promise<Row[]> {
  if (kind !== "submissions") return adminApi<Schemas["QueueItem"][]>(secret, pathOf(kind));
  const sent = await adminApi<Schemas["Submission"][]>(secret, pathOf(kind));
  return sent.map((s) => ({
    id: s.id,
    title: FORMS[s.kind].title,
    why: `${Object.entries(s.details).map(([key, value]) => `${key}: ${value}`).join(", ") || "No details"}. Sent ${formatDate(s.createdAt.slice(0, 10))}`,
    place: s.place,
  }));
}

export function Queue({ secret, waiting, onChange }: { secret: string; waiting: Schemas["Waiting"]; onChange: () => void }) {
  const [kind, setKind] = useState<Kind>("submissions");
  const [rows, setRows] = useState<{ kind: Kind; list: Row[] } | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const tab = TABS.find((t) => t.kind === kind)!;

  const reload = useCallback(
    () =>
      load(secret, kind).then(
        (list) => setRows({ kind, list }),
        () => toast("The queue could not be loaded."),
      ),
    [secret, kind],
  );
  useEffect(() => void reload(), [reload]);

  async function decide(row: Row, { answer: decision, label }: { answer: Answer; label: string }) {
    const path = `/${kind === "submissions" ? "submissions" : "queue"}/${row.id}`;
    try {
      await adminApi(secret, path, { decision });
    } catch {
      toast("That was not saved. Try again.");
      return;
    }
    status.current?.focus({ preventScroll: true });
    setRows((now) => now && { ...now, list: now.list.filter((r) => r.id !== row.id) });
    onChange();
    undoable(`${label}: ${row.title.slice(0, 60)}`, async () => {
      await adminApi(secret, path, { decision: "pending" });
      await reload();
      onChange();
    });
  }

  const shown = rows?.kind === kind ? rows.list : null;
  const counts: Partial<Record<Kind, number>> = { submissions: waiting.submissions, duplicate: waiting.duplicates, line: waiting.lines };
  return (
    <>
      <div role="group" aria-label="What to review" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.kind} type="button" className="chip min-h-11" data-on={kind === t.kind} aria-pressed={kind === t.kind} onClick={() => setKind(t.kind)}>
            {t.label}
            {counts[t.kind] !== undefined && ` ${counts[t.kind]!.toLocaleString("en-US")}`}
          </button>
        ))}
      </div>
      <p ref={status} tabIndex={-1} role="status" className="mt-4 text-sm text-muted outline-none">
        {!shown ? "Loading" : shown.length ? NOTES[kind] : "Nothing is waiting here."}
      </p>
      <ul className="mt-3 border-t border-soy empty:border-0">
        {shown?.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-line py-3">
            <div className="min-w-0 flex-1 basis-72">
              <p className="wrap-anywhere">{row.title}</p>
              <p className="text-sm text-muted wrap-anywhere">
                {row.cut && `${taken(row)} `}
                {row.why}
                {row.place && (
                  <>
                    {" "}
                    <Link href={`/places/${row.place}`} className="link">
                      Restaurant
                    </Link>
                  </>
                )}
                {safeUrl(row.url) && (
                  <>
                    {" "}
                    <a href={safeUrl(row.url)!} target="_blank" rel="noopener noreferrer nofollow" className="link">
                      Menu page<span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </>
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {answers(tab, row).map((choice) => (
                <button key={choice.label} type="button" className="chip min-h-11" onClick={() => void decide(row, choice)}>
                  {choice.label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
