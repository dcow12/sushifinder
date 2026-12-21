"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FORMS } from "@/components/places/contribute";
import { adminApi } from "@/lib/admin";
import type { components } from "@/lib/api-schema";
import { formatDate } from "@/lib/format";
import { safeUrl } from "@/lib/places";
import { toast, undoable } from "@/lib/toast";

type Schemas = components["schemas"];
type Kind = "submissions" | "duplicate" | "doubt" | "status" | "line";

interface Row {
  id: string;
  title: string;
  why: string;
  place?: string | null;
  url?: string | null;
}

const TABS: { kind: Kind; label: string; yes: string; no: string }[] = [
  { kind: "submissions", label: "From visitors", yes: "Publish", no: "Turn down" },
  { kind: "duplicate", label: "Possible duplicates", yes: "Same place", no: "Two places" },
  { kind: "status", label: "May have closed", yes: "Closed", no: "Still open" },
  { kind: "doubt", label: "Doubtful names", yes: "Serves sushi", no: "Leave out" },
  { kind: "line", label: "Menu lines", yes: "Reader was wrong", no: "Rightly held back" },
];

const NEXT = "The next import acts on what you decide here.";
const NOTES: Record<Kind, string> = {
  submissions: "Reports show on the site as soon as you publish them.",
  duplicate: NEXT,
  status: NEXT,
  doubt: NEXT,
  line: "Deciding only clears the line from this list. It does not publish it.",
};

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

  async function decide(row: Row, decision: "approved" | "rejected") {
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
    undoable(`${decision === "approved" ? tab.yes : tab.no}: ${row.title.slice(0, 60)}`, async () => {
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
            <div className="flex gap-2">
              <button type="button" className="chip min-h-11" onClick={() => void decide(row, "approved")}>
                {tab.yes}
              </button>
              <button type="button" className="chip min-h-11" onClick={() => void decide(row, "rejected")}>
                {tab.no}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
