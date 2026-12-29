"use client";

import { useMemo, useRef, useState } from "react";
import { nameSource } from "@/components/citation";
import { ApiError } from "@/lib/api";
import { plural } from "@/lib/format";
import { visitorApi } from "@/lib/visitor";
import { ReviewPackage } from "./review-package";
import { ReviewRow } from "./review-row";
import { SourceImage } from "./source-image";
import {
  countOf,
  emptyRow,
  missing,
  missingInPackage,
  toPackagePayload,
  toPackageRow,
  toPayload,
  toRow,
  toSpot,
  type DraftItem,
  type DraftTier,
  type ImportDetail,
  type PackageRow,
  type Row,
  type Saved,
  type Spot,
} from "./types";

export function Review({
  detail,
  onSaved,
  onCancel,
}: {
  detail: ImportDetail;
  onSaved: (saved: Saved) => void;
  onCancel: () => void;
}) {
  const draft = detail.draft!;
  const [rows, setRows] = useState<Row[]>(() => (draft.items as DraftItem[]).map(toRow));
  const [packages, setPackages] = useState<PackageRow[]>(() => ((draft.tiers ?? []) as DraftTier[]).map(toPackageRow));
  const [active, setActive] = useState<string | null>(null);
  const [name, setName] = useState(draft.title ?? "");
  const [miles, setMiles] = useState("2");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const add = useRef<HTMLButtonElement>(null);

  const kept = rows.filter((r) => r.keep);
  const keptPackages = packages.filter((p) => p.keep);
  const unfinished = [...kept.filter((r) => missing(r).length > 0), ...keptPackages.filter((p) => missingInPackage(p).length > 0)];
  const doubtful = [...kept, ...keptPackages].filter((r) => r.draft?.issues.length);
  const spots = useMemo(
    () => [...rows.flatMap((r) => (r.draft ? [toSpot({ ...r, draft: r.draft })] : [])), ...packages.map(toSpot)],
    [rows, packages],
  );

  const change = (key: string, patch: Partial<Row>) =>
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const changePackage = (key: string, patch: Partial<PackageRow>) =>
    setPackages((current) => current.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  function show(key: string) {
    setActive(key);
    document.getElementById(`line-${key}`)?.scrollIntoView({ block: "center" });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (unfinished.length) {
      setProblem(`${plural(unfinished.length, "line")} still ${unfinished.length === 1 ? "needs" : "need"} something.`);
      show(unfinished[0].key);
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      const body = { name, distanceMi: Number(miles), items: kept.map(toPayload), tiers: keptPackages.map(toPackagePayload) };
      onSaved(await visitorApi<Saved>(`/imports/${detail.id}/save`, "POST", body));
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "Something went wrong. Try again.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <p className="quiet mt-6 max-w-[46ch] text-lead!" role="status">
        {countOf(rows.length, packages.length)} read from {nameSource(detail)}.{" "}
        {doubtful.length > 0
          ? `${doubtful.length} marked in red ${doubtful.length === 1 ? "needs" : "need"} a look.`
          : `Check ${rows.length + packages.length === 1 ? "it" : "them"} against the menu.`}
      </p>

      <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:gap-14">
        <div className="lg:sticky lg:top-24 lg:self-start">
          {detail.kind === "photo" ? (
            <SourceImage id={detail.id} spots={spots} active={active} onPick={show} />
          ) : (
            <SourceText spots={spots} active={active} onPick={show} />
          )}
        </div>

        <div>
          <ol className="border-t border-soy">
            {rows.map((row) => (
              <ReviewRow
                key={row.key}
                row={row}
                active={row.key === active}
                onActive={() => setActive(row.key)}
                onChange={(patch) => change(row.key, patch)}
                onRemove={() => {
                  add.current?.focus({ preventScroll: true });
                  setRows((current) => current.filter((r) => r.key !== row.key));
                }}
              />
            ))}
          </ol>
          <button
            ref={add}
            type="button"
            className="chip mt-5 min-h-11"
            onClick={() => {
              const key = `new-${crypto.randomUUID()}`;
              setRows((current) => [...current, emptyRow(key)]);
              setActive(key);
            }}
          >
            Add a line by hand
          </button>

          {packages.length > 0 && (
            <section className="mt-12" aria-labelledby="packages">
              <h2 id="packages" className="text-xl font-light text-glaze">
                All you can eat
              </h2>
              <ul className="mt-3 border-t border-glaze">
                {packages.map((row) => (
                  <ReviewPackage
                    key={row.key}
                    row={row}
                    active={row.key === active}
                    onActive={() => setActive(row.key)}
                    onChange={(patch) => changePackage(row.key, patch)}
                  />
                ))}
              </ul>
            </section>
          )}
          {(draft.skipped?.length ?? 0) > 0 && (
            <details className="mt-8">
              <summary className="link w-fit">{plural(draft.skipped!.length, "line")} left out as not a dish</summary>
              <ul className="mt-3 text-muted">
                {draft.skipped!.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            </details>
          )}

          <fieldset className="mt-14 bg-shari p-5 sm:p-8">
            <legend className="sr-only">Save this menu</legend>
            <div className="grid gap-5 sm:grid-cols-[1fr_9rem]">
              <label>
                Name of the place
                <input
                  required
                  maxLength={80}
                  autoComplete="off"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="field mt-1.5 w-full"
                />
              </label>
              <label>
                Miles from you
                {/* Plain text with a decimal keypad: a number field changes its value when the page
                    is scrolled with the pointer over it, and nobody notices before saving. */}
                <input
                  required
                  inputMode="decimal"
                  autoComplete="off"
                  pattern="\d{0,2}(\.\d{1,2})?|100"
                  title="A distance up to 100 miles, like 2.5"
                  value={miles}
                  onChange={(event) => setMiles(event.target.value)}
                  className="field tabular mt-1.5 w-full"
                />
              </label>
            </div>
            <p className="mt-4 text-muted">
              Saved for this browser only. Nobody else sees it, and you can remove it along with its photo at any time.
            </p>
            <p role="alert" className="mt-4 font-medium text-akami empty:hidden">
              {problem}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="submit" className="btn" disabled={kept.length + keptPackages.length === 0} aria-disabled={saving}>
                Save {countOf(kept.length, keptPackages.length)}
              </button>
              <button type="button" className="chip min-h-13" onClick={onCancel}>
                Throw away
              </button>
            </div>
          </fieldset>
        </div>
      </div>
    </form>
  );
}

function SourceText({ spots, active, onPick }: { spots: Spot[]; active: string | null; onPick: (key: string) => void }) {
  return (
    <div className="max-h-[calc(100dvh-8rem)] overflow-y-auto bg-shari p-5 sm:p-8">
      <p className="text-muted">The text as it was read</p>
      <ul className="mt-4 grid gap-1">
        {spots.map(({ key, source }) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => onPick(key)}
              className={`w-full px-2 py-1 text-left wrap-anywhere transition-colors ${key === active ? "bg-otoro" : "hover:bg-blush"}`}
            >
              {source}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
