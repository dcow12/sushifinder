"use client";

import { useEffect, useState } from "react";
import { Nigiri } from "@/components/art/nigiri";

export type Source =
  | { kind: "photo"; file: File }
  | { kind: "page"; url: string }
  | { kind: "text"; text: string }
  | { kind: "sample"; sample: "photo" | "board" | "page" };

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MOST_BYTES = 10_000_000;

/** What the server would refuse, said before a large file is sent over a phone connection. */
function refusal(file: File): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return "This file is not a JPEG, PNG or WebP image.";
  if (file.size > MOST_BYTES) return "This photo is larger than 10 MB.";
  return null;
}

const SAMPLES = [
  ["photo", "A printed menu"],
  ["board", "A chalkboard"],
  ["page", "A web page"],
] as const;

export function SourcePicker({
  sentToClaude,
  onPick,
  onRefuse,
}: {
  /** Photos leave the server to be read, which has to be said before one is chosen. */
  sentToClaude: boolean;
  onPick: (source: Source) => void;
  /** Says why a chosen file cannot be read. */
  onRefuse: (problem: string) => void;
}) {
  const pickPhoto = (file: File) => {
    const problem = refusal(file);
    if (problem) onRefuse(problem);
    else onPick({ kind: "photo", file });
  };

  // A screenshot of a menu is often already on the clipboard, so pasting it anywhere here reads it.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      const problem = refusal(file);
      if (problem) onRefuse(problem);
      else onPick({ kind: "photo", file });
    };
    addEventListener("paste", onPaste);
    return () => removeEventListener("paste", onPaste);
  }, [onPick, onRefuse]);
  const [over, setOver] = useState(false);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");

  return (
    <>
      <div className="mt-10 grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-[1.15fr_1fr]">
        <label
          className="tray group"
          data-over={over}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          // Moving over the words or the drawings inside the tray is still being over it.
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            const file = event.dataTransfer.files[0];
            if (file) pickPhoto(file);
          }}
        >
          <input
            type="file"
            accept={PHOTO_TYPES.join(",")}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) pickPhoto(file);
              event.target.value = "";
            }}
          />
          <span className="display text-section transition-colors group-hover:text-akami">
            {over ? "Let go" : "Choose a photo"}
          </span>
          <span className="flex items-end justify-between gap-6 max-sm:flex-col-reverse max-sm:items-start">
            <span className="max-w-xs text-lg font-light">
              Or drop or paste one here. Straight on and well lit works best. JPEG, PNG or WebP, up to 10 MB.
              {sentToClaude && " Photos are sent to Claude, a service by Anthropic, to be read."}
            </span>
            <span className="flex w-full max-w-72 gap-1 sm:w-1/2" aria-hidden="true">
              <Nigiri neta="akami" className="min-w-0 flex-1" />
              <Nigiri neta="salmon" className="min-w-0 flex-1" />
              <Nigiri neta="ikura" className="min-w-0 flex-1" />
            </span>
          </span>
        </label>

        <div className="grid grid-cols-1 content-between gap-10">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onPick({ kind: "page", url });
            }}
          >
            <label htmlFor="menu-url" className="text-xl font-light">
              A link to a menu page
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                id="menu-url"
                required
                type="text"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                maxLength={2000}
                placeholder="https://"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                className="field min-w-0 flex-1 basis-56"
              />
              <button type="submit" className="btn">
                Read the page
              </button>
            </div>
            <p className="mt-2 text-sm text-muted">
              One public page, read once. Sites that ask readers to stay out are left alone.
            </p>
          </form>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onPick({ kind: "text", text });
            }}
          >
            <label htmlFor="menu-text" className="text-xl font-light">
              Or the text itself
            </label>
            <textarea
              id="menu-text"
              spellCheck={false}
              required
              rows={4}
              maxLength={40_000}
              placeholder={"NIGIRI (2 pc)\nSalmon belly  9.00\ntorched, sea salt"}
              value={text}
              onChange={(event) => setText(event.target.value)}
              className="field mt-3 w-full"
            />
            <button type="submit" className="btn mt-2">
              Read the text
            </button>
          </form>
        </div>
      </div>
      <div className="mt-12 flex flex-wrap items-center gap-2">
        <p className="mr-2 text-lg font-light">No menu at hand? Try one made for this:</p>
        {SAMPLES.map(([sample, label]) => (
          <button key={sample} type="button" className="chip min-h-11" onClick={() => onPick({ kind: "sample", sample })}>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
