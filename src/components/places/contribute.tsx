"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { undoable } from "@/lib/toast";
import { visitorApi } from "@/lib/visitor";

export type ContributionKind = components["schemas"]["ContributionIn"]["kind"];

interface Field {
  name: string;
  label: string;
  required?: boolean;
  /** An example answer, shown in the empty field. */
  hint?: string;
  /** Something to keep in mind, shown under the label the whole time. */
  rule?: string;
  decimal?: boolean;
  /** What a usable answer looks like, and what to say when it does not, so the form can tell before sending. */
  pattern?: string;
  invalid?: string;
}

const NOTE: Field = { name: "note", label: "Anything else", rule: "No names or phone numbers, please" };

export const FORMS: Record<ContributionKind, { title: string; fields: Field[] }> = {
  outdated: { title: "The menu here is out of date", fields: [NOTE] },
  closed: { title: "This place has closed", fields: [NOTE] },
  price: {
    title: "Add a price you saw",
    fields: [
      { name: "item", label: "Dish", required: true, hint: "Otoro nigiri" },
      {
        name: "price",
        label: "Price in dollars",
        required: true,
        decimal: true,
        hint: "9.50",
        pattern: "\\$?\\s*\\d{1,4}([.,]\\d{1,2})?",
        invalid: "Write the price as a number, like 7.50",
      },
      { name: "pieces", label: "Pieces for that price", hint: "2", pattern: "\\d{1,3}", invalid: "Write the number of pieces, like 2" },
      NOTE,
    ],
  },
  correction: {
    title: "Something else is wrong",
    fields: [
      { name: "field", label: "What is wrong", required: true, hint: "Hours, address, phone" },
      { name: "value", label: "What it should be", required: true },
      NOTE,
    ],
  },
  missing: {
    title: "A place we do not have",
    fields: [
      { name: "name", label: "Name", required: true },
      { name: "city", label: "Town", required: true },
      { name: "website", label: "Its own website" },
      NOTE,
    ],
  },
};

/** One short form. Nothing sent here is shown to anyone before a person has read it. */
export function Contribute({ kind, place, onDone }: { kind: ContributionKind; place?: string; onDone: () => void }) {
  const id = useId();
  const { title, fields } = FORMS[kind];
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), [kind]);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const form = new FormData(event.currentTarget);
    const details = Object.fromEntries(fields.map((f) => [f.name, String(form.get(f.name) ?? "").trim()]).filter(([, value]) => value));
    if (details.price) details.price = details.price.replace(/^\$\s*/, "").replace(",", ".");
    setSending(true);
    setProblem(null);
    try {
      const { id: sent } = await visitorApi<{ id: string }>("/contributions", "POST", { kind, place: place ?? null, details });
      undoable("Thank you. A person will read it before it is shown", () => visitorApi(`/contributions/${sent}`, "DELETE"));
      onDone();
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.offline
          ? "The service is not running, so this cannot be sent right now."
          : error instanceof ApiError && error.status === 422
            ? "That could not be used. Write the price as a number, like 7.50."
            : (error as Error).message,
      );
      setSending(false);
    }
  }

  return (
    <form
      onSubmit={send}
      // Escape closes it, as it would any other panel that opened in place.
      onKeyDown={(event) => {
        if (event.key === "Escape" && !sending) {
          event.preventDefault();
          onDone();
        }
      }}
      className="mt-6 max-w-md border-t border-soy pt-5"
      aria-labelledby={`${id}title`}
    >
      <h3 id={`${id}title`} className="text-lg font-medium">
        {title}
      </h3>
      {fields.map((field, index) => (
        <div key={field.name} className="mt-4">
          <label htmlFor={id + field.name} className="text-sm text-muted">
            {field.label}
            {!field.required && " (optional)"}
          </label>
          {/* Not a placeholder, which goes away at the first letter, before anyone has taken it in. */}
          {field.rule && (
            <p id={`${id}${field.name}-rule`} className="text-sm text-muted">
              {field.rule}
            </p>
          )}
          <input
            ref={index === 0 ? first : undefined}
            id={id + field.name}
            name={field.name}
            required={field.required}
            maxLength={300}
            inputMode={field.decimal ? "decimal" : field.pattern ? "numeric" : undefined}
            pattern={field.pattern}
            onInvalid={field.invalid ? (event) => event.currentTarget.setCustomValidity(field.invalid!) : undefined}
            onInput={field.invalid ? (event) => event.currentTarget.setCustomValidity("") : undefined}
            placeholder={field.hint}
            aria-describedby={field.rule ? `${id}${field.name}-rule` : undefined}
            autoComplete="off"
            className="block min-h-11 w-full border-b-2 border-soy bg-transparent text-lg outline-none placeholder:text-muted focus:border-glaze"
          />
        </div>
      ))}
      <p role="status" className="mt-3 font-medium text-akami empty:hidden">
        {problem}
      </p>
      <div className="mt-6 flex items-center gap-5">
        <button type="submit" className="btn" aria-disabled={sending}>
          {sending ? "Sending" : "Send"}
        </button>
        <button type="button" className="link min-h-11" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
