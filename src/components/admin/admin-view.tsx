"use client";

import { useEffect, useRef, useState } from "react";
import { AreaTable } from "@/components/coverage/area-table";
import { adminApi, saveSecret, savedSecret } from "@/lib/admin";
import { ApiError } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import type { Coverage } from "@/lib/coverage";
import { formatDate, plural } from "@/lib/format";
import { MENU_GAPS } from "@/lib/places";
import { Queue } from "./queue";

type Dashboard = Omit<components["schemas"]["Dashboard"], "coverage"> & { coverage: Coverage };

const n = (value: number) => value.toLocaleString("en-US");
const MISSING: Record<string, string> = { street: "Street address", phone: "Phone", website: "Website", hours: "Hours" };

function messageOf(error: unknown) {
  if (!(error instanceof ApiError)) return "That secret has characters that cannot be sent.";
  if (error.offline) return "The service is not running.";
  return error.status === 404 ? "The admin page is switched off. Set SUSHI_ADMIN_SECRET for the service to open it." : error.message;
}

export function AdminView() {
  const [secret, setSecret] = useState<string | null>(null);
  const [board, setBoard] = useState<Dashboard | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const open = async (given: string) => {
    setProblem(null);
    try {
      setBoard(await adminApi<Dashboard>(given, "/dashboard"));
      setSecret(given);
      saveSecret(given);
    } catch (error) {
      saveSecret(null);
      setProblem(messageOf(error));
    }
  };
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    const saved = savedSecret();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the secret is only known in the browser
    if (saved) void open(saved);
  }, []);

  if (!board || !secret)
    return (
      <div className="wrap min-h-[60dvh] pb-28 pt-10 md:pt-16">
        <h1 className="display text-section">Admin</h1>
        <form
          className="mt-8 max-w-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void open(String(new FormData(event.currentTarget).get("secret")));
          }}
        >
          <label htmlFor="secret" className="text-muted">
            Admin secret
          </label>
          <input id="secret" name="secret" type="password" required autoComplete="off" className="block min-h-11 w-full border-b-2 border-soy bg-transparent text-lg outline-none focus:border-glaze" />
          <p role="status" className="mt-3 font-medium text-akami empty:hidden">
            {problem}
          </p>
          <button type="submit" className="btn mt-6">
            Open
          </button>
        </form>
      </div>
    );

  const { coverage, waiting } = board;
  const refresh = () => void open(secret);
  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="display text-section">Admin</h1>
        <button
          type="button"
          className="chip min-h-11"
          onClick={() => {
            saveSecret(null);
            setBoard(null);
          }}
        >
          Lock
        </button>
      </div>

      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 border-t border-soy pt-8 lg:grid-cols-4">
        <Big label="Sushi places" value={coverage.totals.sushi} note={`${n(coverage.totals.japanese)} other Japanese`} />
        <Big label="Menus read" value={board.menus.read ?? 0} note={`of ${n(board.places)} places. None checked by a person`} />
        <Big label="Menu lines" value={board.items} note={`${n(board.priced)} with a price, ${plural(board.packages, "AYCE offer")}`} />
        <Big label="Waiting for you" value={waiting.submissions + waiting.duplicates + waiting.doubts + waiting.lines} note={`${plural(waiting.submissions, "report")} from visitors`} />
      </dl>

      <Section title="Review">
        <Queue secret={secret} waiting={waiting} onChange={refresh} />
      </Section>

      <div className="grid gap-x-16 lg:grid-cols-2">
        <Section title="How reading menus went">
          <Counts rows={Object.entries(board.menus).map(([status, count]) => [status === "read" ? "Read" : (MENU_GAPS[status as keyof typeof MENU_GAPS] ?? status), count])} />
        </Section>
        <Section title="Age of the menus that were read">
          <Counts rows={Object.entries(board.ages)} empty="No menus read yet" />
          <p className="mt-3 text-sm text-muted">{n(board.readings)} dated prices kept.</p>
        </Section>
        <Section title="Places missing a fact">
          <Counts rows={Object.entries(board.missing).map(([field, count]) => [MISSING[field] ?? field, count])} />
        </Section>
        <Section title="Outside services">
          {board.usage.length ? (
            <Counts
              rows={board.usage.map((u) => [`${u.service}, ${plural(u.calls, "call")}, ${u.failed} failed, since ${formatDate(u.since!)}`, `$${u.costUsd.toFixed(2)}`])}
            />
          ) : (
            <p className="text-muted">No calls counted yet. The menu reader’s own visits are free and listed under its runs.</p>
          )}
        </Section>
        <Section title="Menu reader runs">
          {board.runs.length ? (
            <Counts rows={board.runs.map((run) => [`${formatDate(run.on)}, ${run.kind}, ${run.minutes} minutes`, `${run.results.read ?? 0} of ${run.sites}`])} />
          ) : (
            <p className="text-muted">No runs recorded yet. Runs from before this page existed were not kept.</p>
          )}
        </Section>
        <Section title="Failed jobs">
          {board.failedJobs.length ? (
            <Counts rows={board.failedJobs.map((job) => [`${job.name}: ${job.error}`, job.finishedAt ? formatDate(job.finishedAt.slice(0, 10)) : ""])} />
          ) : (
            <p className="text-muted">None.</p>
          )}
        </Section>
      </div>

      <Section title="Menus that could not be read">
        <details>
          <summary className="link min-h-11 w-fit cursor-pointer">Show the first {board.failures.length}</summary>
          <ul className="mt-3 columns-1 gap-10 md:columns-2">
            {board.failures.map((failure) => (
              <li key={failure.id} className="break-inside-avoid border-b border-line py-2">
                <a href={`/places/${failure.id}`} className="link">
                  {failure.name}
                </a>
                <span className="block text-sm text-muted">{failure.note}</span>
              </li>
            ))}
          </ul>
        </details>
        <p className="mt-3 text-sm text-muted">
          Try them again with <code>python -m sushifinder.menus --retry</code>
        </p>
      </Section>

      <Section title="Coverage">
        <AreaTable coverage={coverage} />
      </Section>
    </div>
  );
}

const Big = ({ label, value, note }: { label: string; value: number; note: string }) => (
  <div>
    <dt>{label}</dt>
    <dd>
      <span className="display tabular mb-2 block text-section">{n(value)}</span>
      <span className="text-sm text-muted">{note}</span>
    </dd>
  </div>
);

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section aria-label={title} className="mt-16">
    <h2 className="mb-4 text-xl font-light">{title}</h2>
    {children}
  </section>
);

function Counts({ rows, empty }: { rows: [string, number | string][]; empty?: string }) {
  if (!rows.length) return <p className="text-muted">{empty}</p>;
  return (
    <dl className="border-t border-soy">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-6 border-b border-line py-2">
          <dt className="min-w-0 wrap-anywhere">{label}</dt>
          <dd className="tabular shrink-0 font-medium">{typeof value === "number" ? n(value) : value}</dd>
        </div>
      ))}
    </dl>
  );
}
