"use client";

import { useEffect, useRef, useState } from "react";
import { visitorApi } from "@/lib/visitor";
import type { Row } from "./types";

/** The photo lives behind the visitor id, so it is fetched and shown as a blob. */
function usePhoto(id: string): string | null {
  const [photo, setPhoto] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    let url: string | null = null;
    const controller = new AbortController();
    visitorApi<Blob>(`/imports/${id}/image`, "GET", undefined, controller.signal).then(
      (blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPhoto({ id, url });
      },
      () => undefined,
    );
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  return photo?.id === id ? photo.url : null;
}

export function SourceImage({
  id,
  scanning = false,
  rows = [],
  active,
  onPick,
}: {
  id: string;
  scanning?: boolean;
  rows?: Row[];
  active?: string | null;
  onPick?: (key: string) => void;
}) {
  const url = usePhoto(id);
  const frame = useRef<HTMLDivElement>(null);

  // Keep the active line in view when the photo is taller than its frame.
  useEffect(() => {
    const box = rows.find((r) => r.key === active)?.draft?.box;
    const element = frame.current;
    if (!box || !element) return;
    const middle = (box[1] + box[3] / 2) * element.scrollHeight;
    element.scrollTo({ top: middle - element.clientHeight / 2, behavior: "smooth" });
  }, [active, rows]);

  if (!url) return <div className="min-h-72 bg-shari" />;
  return (
    <div ref={frame} className="max-h-[calc(100dvh-8rem)] overflow-y-auto overscroll-contain bg-shari">
      <div className={`relative ${scanning ? "scan" : ""}`}>
        {/* A blob address cannot go through next/image. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="The menu photo being read" className="block w-full" />
        {rows.map((row) => {
          const box = row.draft?.box;
          if (!box) return null;
          const [left, top, width, height] = box.map((v) => `${v * 100}%`);
          return (
            <button
              key={row.key}
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              data-active={row.key === active}
              data-keep={row.keep}
              className="photo-box"
              style={{ left, top, width, height }}
              onClick={() => onPick?.(row.key)}
            />
          );
        })}
      </div>
    </div>
  );
}
