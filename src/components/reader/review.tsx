"use client";

import { useRef, useState } from "react";
import { nameSource } from "@/components/citation";
import { ApiError } from "@/lib/api";
import { plural } from "@/lib/format";
import { visitorApi } from "@/lib/visitor";
import { ReviewRow } from "./review-row";
import { SourceImage } from "./source-image";
import { emptyRow, missing, toPayload, toRow, type DraftItem, type ImportDetail, type Row, type Saved } from "./types";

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
  const [active, setActive] = useState<string | null>(null);
  const [name, setName] = useState(draft.title ?? "");
  const [miles, setMiles] = useState("2");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const add = useRef<HTMLButtonElement>(null);

  const kept = rows.filter((r) => r.keep);
  const unfinished = kept.filter((r) => missing(r).length > 0);
  const doubtful = kept.filter((r) => r.draft?.issues.length);

  const change = (key: string, patch: Partial<Row>) =>
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...patch } : r)));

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
      const body = { name, distanceMi: Number(miles), items: kept.map(toPayload) };
      onSaved(await visitorApi<Saved>(`/imports/${detail.id}/save`, "POST", body));
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "Something went wrong. Try again.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <p className="quiet mt-6 max-w-[46ch] text-lead!" role="status">
        {plural(rows.length, "line")} read from {nameSource(detail)}.{" "}
        {doubtful.length > 0
          ? `${plural(doubtful.length, "line")} marked in red ${doubtful.length === 1 ? "needs" : "need"} a look.`
          : "Check them against the menu."}
      </p>

      <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:gap-14">
        <div className="lg:sticky lg:top-24 lg:self-start">
          {detail.kind === "photo" ? (
            <SourceImage id={detail.id} rows={rows} active={active} onPick={show} />
          ) : (
            <SourceText rows={rows} active={active} onPick={show} />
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

          {(draft.packages?.length ?? 0) > 0 && (
            <div className="mt-8">
              <p className="text-glaze">An AYCE package is on this menu. Packages are not imported yet.</p>
              {draft.packages?.map((line) => (
                <blockquote key={line} className="mt-2 border-l-2 border-glaze pl-3 text-base">
                  {line}
                </blockquote>
              ))}
            </div>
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
                <input
                  required
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  inputMode="decimal"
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
              <button type="submit" className="btn" disabled={kept.length === 0} aria-disabled={saving}>
                Save {plural(kept.length, "line")}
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

function SourceText({ rows, active, onPick }: { rows: Row[]; active: string | null; onPick: (key: string) => void }) {
  return (
    <div className="max-h-[calc(100dvh-8rem)] overflow-y-auto bg-shari p-5 sm:p-8">
      <p className="text-muted">The text as it was read</p>
      <ul className="mt-4 grid gap-1">
        {rows.flatMap((row) =>
          row.draft ? (
            <li key={row.key}>
              <button
                type="button"
                onClick={() => onPick(row.key)}
                className={`w-full px-2 py-1 text-left transition-colors ${row.key === active ? "bg-otoro" : "hover:bg-blush"}`}
              >
                {row.draft.source}
              </button>
            </li>
          ) : (
            []
          ),
        )}
      </ul>
    </div>
  );
}
