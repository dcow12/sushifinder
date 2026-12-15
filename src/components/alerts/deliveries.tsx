"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { plural } from "@/lib/format";
import { refreshInbox } from "@/lib/inbox";
import { waitForJob } from "@/lib/jobs";
import { visitorApi } from "@/lib/visitor";

type Drop = components["schemas"]["Drop"];
type Inbox = components["schemas"]["Inbox"];

interface Outcome {
  line: string;
  place: string;
  matched: number;
}

/** Adds invented menu lines one at a time, so alerts can be seen working. */
export function Deliveries({
  disabled,
  hasAlerts,
  onDelivered,
}: {
  disabled: boolean;
  hasAlerts: boolean;
  onDelivered: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await work();
      await refreshInbox();
      onDelivered();
    } catch (error) {
      setOutcome(null);
      setMessage(error instanceof ApiError ? error.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const deliver = () =>
    act(async () => {
      const drop = await api<Drop>("/demo/drops", { method: "POST" });
      if (!drop.jobId) {
        setOutcome(null);
        setMessage("Every sample delivery is already on the menus.");
        return;
      }
      await waitForJob(drop.jobId);
      const after = await visitorApi<Inbox>("/inbox");
      setOutcome({
        line: drop.menuText ?? "",
        place: drop.restaurant?.name ?? "",
        matched: after.entries.find((entry) => entry.id === drop.itemId)?.alerts.length ?? 0,
      });
    });

  const undo = () =>
    act(async () => {
      await api("/demo/drops", { method: "DELETE" });
      setOutcome(null);
      setMessage("The sample deliveries are off the menus again.");
    });

  return (
    <section aria-labelledby="deliveries" className="self-start bg-shari p-5 sm:p-8">
      <h2 id="deliveries" className="display text-[clamp(2rem,3.4vw,3.25rem)]">
        Try it with a delivery
      </h2>
      <p className="mt-4 text-lg font-light">
        These menus are samples, so nothing arrives on its own. Add an invented line to one of them and every alert is
        checked against it.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" className="btn" disabled={disabled} aria-disabled={busy} onClick={deliver}>
          Add a sample line
        </button>
        <button type="button" className="chip min-h-13" disabled={disabled} aria-disabled={busy} onClick={undo}>
          Take them back
        </button>
      </div>
      <div role="status" className="mt-6 empty:hidden">
        {outcome && (
          <>
            <p>{outcome.place} added</p>
            <blockquote className="mt-2 border-l-2 border-chutoro pl-3">{outcome.line}</blockquote>
            <p className="mt-3 font-medium">
              {outcome.matched > 0 ? (
                <a href="#inbox" className="link text-akami">
                  It answers {plural(outcome.matched, "alert")} of yours
                </a>
              ) : hasAlerts ? (
                "None of your alerts asked for it"
              ) : (
                "Save an alert first to see it matched"
              )}
            </p>
          </>
        )}
        {message}
      </div>
    </section>
  );
}
