"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { refreshInbox } from "@/lib/inbox";
import { waitForJob } from "@/lib/jobs";
import { removeLater } from "@/lib/toast";
import { useApi } from "@/lib/use-api";
import { visitorApi } from "@/lib/visitor";
import { MyMenus } from "./my-menus";
import { Review } from "./review";
import { SourcePicker, type Source } from "./source-picker";
import { SourceImage } from "./source-image";
import { countOf, type ImportDetail, type ImportSummary, type Saved, type Started } from "./types";

type Stage =
  | { step: "choose" }
  | { step: "reading"; id: string | null; photo: boolean }
  | { step: "review"; detail: ImportDetail }
  | { step: "saved"; saved: Saved };

const OFFLINE = "The SushiFinder service is not running, so menus cannot be read right now.";

const messageOf = (error: unknown) =>
  error instanceof ApiError
    ? error.offline
      ? OFFLINE
      : error.message
    : "Something went wrong. Try again.";

function start(source: Source): Promise<Started> {
  if (source.kind === "photo") {
    const form = new FormData();
    form.set("file", source.file);
    return visitorApi("/imports/photo", "POST", form);
  }
  if (source.kind === "page") return visitorApi("/imports/page", "POST", { url: source.url });
  if (source.kind === "text") return visitorApi("/imports/text", "POST", { text: source.text });
  return visitorApi("/imports/sample", "POST", { sample: source.sample });
}

export function MenuReader() {
  const [stage, setStage] = useState<Stage>({ step: "choose" });
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setMenus] = useState<ImportSummary[]>([]);
  /** Removed, but still there to be brought back. */
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const menus = saved.filter((menu) => !hidden.has(menu.id));

  const health = useApi<components["schemas"]["Health"]>("/health");
  const sentToClaude = health.data?.photoReader === "claude";
  const notice = problem ?? (health.offline ? OFFLINE : null);

  const loadMenus = () =>
    visitorApi<ImportSummary[]>("/imports").then(setMenus, () => setMenus([]));
  useEffect(() => void loadMenus(), []);

  // Each step replaces the one before it, along with the button that was pressed.
  const area = useRef<HTMLDivElement>(null);
  const shown = useRef(stage.step);
  useEffect(() => {
    if (shown.current !== stage.step) area.current?.focus({ preventScroll: true });
    shown.current = stage.step;
  }, [stage.step]);

  async function read(source: Source) {
    setProblem(null);
    const photo = source.kind === "photo" || (source.kind === "sample" && source.sample !== "page");
    setStage({ step: "reading", id: null, photo });
    let id: string | null = null;
    try {
      const started = await start(source);
      id = started.id;
      setStage({ step: "reading", id, photo });
      await waitForJob(started.jobId);
      await open(id);
    } catch (error) {
      setStage({ step: "choose" });
      setProblem(messageOf(error));
      // An import that could not be read is of no use to anyone.
      if (id) void visitorApi(`/imports/${id}`, "DELETE").catch(() => undefined);
    }
  }

  async function open(id: string) {
    setStage({ step: "review", detail: await visitorApi<ImportDetail>(`/imports/${id}`) });
    window.scrollTo({ top: 0 });
    void loadMenus();
  }

  async function remove(id: string) {
    if (stage.step === "review" && stage.detail.id === id) setStage({ step: "choose" });
    const name = menus.find((menu) => menu.id === id)?.label ?? "the menu";
    setHidden((current) => new Set(current).add(id));
    const show = () => setHidden((current) => new Set([...current].filter((other) => other !== id)));
    removeLater(`Removed ${name}`, show, async (leaving) => {
      await visitorApi(`/imports/${id}`, "DELETE", undefined, undefined, leaving);
      if (leaving) return;
      await loadMenus();
      void refreshInbox();
    });
  }

  async function finish(saved: Saved) {
    setStage({ step: "saved", saved });
    window.scrollTo({ top: 0 });
    void loadMenus();
    if (saved.jobId) await waitForJob(saved.jobId).catch(() => undefined);
    void refreshInbox();
  }

  return (
    <div ref={area} tabIndex={-1} className="outline-none">
      {stage.step === "choose" && (
        <>
          <p className="quiet mt-6 max-w-[40ch] text-lead!">
            A photo, a link or pasted text. It picks out the fish, the price and how it is made, and you check every
            line before it counts.
          </p>
          <p role="alert" className="mt-8 max-w-2xl border-l-4 border-akami pl-4 text-lg font-medium empty:hidden">
            {notice}
          </p>
          <SourcePicker sentToClaude={sentToClaude} onPick={read} onRefuse={setProblem} />
        </>
      )}

      {stage.step === "reading" && (
        <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
          {stage.photo && stage.id ? (
            <SourceImage id={stage.id} scanning />
          ) : (
            <div className="scan relative h-72 bg-shari" aria-hidden="true" />
          )}
          <div role="status">
            <p className="display text-section">
              {stage.photo ? "Reading the photo" : "Reading the page"}
            </p>
            <p className="mt-4 max-w-md text-lg font-light">
              {stage.photo
                ? sentToClaude
                  ? "Claude is copying out the text, then it is sorted into dishes."
                  : "Finding the text, then sorting it into dishes. The photo stays on the SushiFinder server."
                : "Checking that the site allows it, then sorting the text into dishes."}
            </p>
          </div>
        </div>
      )}

      {stage.step === "review" && (
        <Review
          key={stage.detail.id}
          detail={stage.detail}
          onSaved={finish}
          onCancel={() => void remove(stage.detail.id)}
        />
      )}

      {stage.step === "saved" && (
        <div className="mt-12 max-w-3xl" role="status">
          <p className="text-lead font-light leading-tight wrap-anywhere">
            {countOf(stage.saved.lines, stage.saved.packages)} from {stage.saved.restaurant.name}{" "}
            {stage.saved.lines + stage.saved.packages === 1 ? "is" : "are"} in your search now, next to the sample menus.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/demo/search" className="btn">
              Search the menus
            </Link>
            <button type="button" className="btn btn-pale" onClick={() => setStage({ step: "choose" })}>
              Read another
            </button>
          </div>
        </div>
      )}

      {stage.step !== "reading" && stage.step !== "review" && menus.length > 0 && (
        <MyMenus
          menus={menus}
          onOpen={(id) => void open(id).catch((error) => setProblem(messageOf(error)))}
          onRemove={(id) => {
            // With the last menu the whole list goes, and its heading with it.
            if (menus.length === 1) area.current?.focus({ preventScroll: true });
            void remove(id);
          }}
        />
      )}
    </div>
  );
}
