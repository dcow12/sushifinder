"use client";

import { useEffect, useRef } from "react";

/**
 * The page opens on the whole counter and moves in on the plate. The movement is
 * plain CSS and never covers anything, so this only ends it early. A key or a
 * scroll shows the settled view at once. A press holds the view still until it is
 * over, so that what was under the finger is still there when it lifts.
 */
export function useCamera() {
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const moves = () =>
      (stage.current?.closest(".omakase")?.getAnimations({ subtree: true }) ?? []).filter(
        (move) => move instanceof CSSAnimation && move.animationName.startsWith("camera-") && move.playState !== "finished",
      );
    const hold = () => moves().forEach((move) => move.pause());
    const settle = () => moves().forEach((move) => move.finish());
    // The click comes right after the pointer lifts, so wait for it.
    const afterPress = () => setTimeout(settle);

    const page = new AbortController();
    const quiet = { capture: true, passive: true, signal: page.signal };
    addEventListener("pointerdown", hold, quiet);
    addEventListener("pointerup", afterPress, quiet);
    addEventListener("pointercancel", settle, quiet);
    addEventListener("keydown", settle, quiet);
    addEventListener("wheel", settle, quiet);
    return () => page.abort();
  }, []);
  return stage;
}
