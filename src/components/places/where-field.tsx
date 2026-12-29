"use client";

import { useId, useState } from "react";
import { toast } from "@/lib/toast";
import { useApi } from "@/lib/use-api";
import { locate, setSpot } from "@/lib/use-spot";

/** A town, area or ZIP code, or the visitor's own spot when they share it. */
export function WhereField({
  near,
  label,
  located,
  onNear,
  named,
}: {
  /** What the address says. */
  near: string;
  /** What the search understood, which can come from the sentence instead. */
  label: string | null;
  located: boolean;
  onNear: (near: string | null) => void;
  /** Only names, without the button that shares a location. */
  named?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState(near);
  const [last, setLast] = useState(near);
  const [asking, setAsking] = useState(false);
  if (near !== last) {
    setLast(near);
    setDraft(near);
  }
  const typed = draft.trim();
  const { data } = useApi<{ places: string[] }>(
    typed.length > 1 && typed !== near ? `/places/suggest?q=${encodeURIComponent(typed)}` : null,
    160,
  );
  const suggestions = data?.places ?? [];

  const commit = (value: string) => {
    if (value.trim() === near) return;
    if (value.trim() && !named) setSpot(null);
    onNear(value.trim() || null);
  };

  const share = async () => {
    setAsking(true);
    try {
      setSpot(await locate());
      setDraft("");
      onNear(null);
    } catch (error) {
      toast((error as Error).message);
    } finally {
      setAsking(false);
    }
  };

  return (
    <form
      className="flex w-full max-w-md items-end gap-x-3"
      onSubmit={(event) => {
        event.preventDefault();
        commit(draft);
      }}
    >
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-muted">
          Where
        </label>
        <input
          id={id}
          list={`${id}-list`}
          autoComplete="off"
          enterKeyHint="search"
          // Town and county names: a capital for each word on phones, and no red underline.
          autoCapitalize="words"
          spellCheck={false}
          maxLength={80}
          placeholder={located ? "Around you" : (label ?? "Town, county or ZIP")}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            // Picking from the list arrives as one change to a whole name.
            if (suggestions.includes(event.target.value)) commit(event.target.value);
          }}
          onBlur={() => commit(draft)}
          className="field mt-1 w-full"
        />
        <datalist id={`${id}-list`}>
          {suggestions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </div>
      {!named && <button
        type="button"
        className="chip min-h-[3.25rem] shrink-0"
        data-on={located}
        aria-disabled={asking}
        onClick={asking ? undefined : located ? () => setSpot(null) : share}
      >
        {asking ? "Finding you" : located ? "Using your location" : "Use my location"}
        {located && (
          <>
            <span aria-hidden="true">×</span>
            <span className="sr-only">, stop using it</span>
          </>
        )}
      </button>}
    </form>
  );
}
