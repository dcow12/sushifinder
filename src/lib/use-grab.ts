"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

/** A mouse has to move this far before a press becomes a drag. */
const FAR = 6;
/** A finger has to rest this long, so that a swipe still scrolls the page. */
const HOLD_MS = 220;
/** A phone may send the click of a touch this long after the finger lifts. */
const CLICK_MS = 500;

export interface Grab<T> {
  /** What is in the hand right now. */
  held: T | null;
  /** Whether letting go now would drop it on the target. */
  over: boolean;
  /** Goes on the element that follows the pointer. */
  ghost: React.RefObject<HTMLDivElement | null>;
  /** Goes on the element that takes the drop. */
  target: React.RefObject<HTMLDivElement | null>;
  start: (item: T, event: ReactPointerEvent<HTMLElement>) => void;
  /** True right after a drop, when the browser still sends the click that belongs to it. */
  dropped: () => boolean;
}

/**
 * Picks things up with a mouse, a pen or a finger. It only adds to the page:
 * everything it does also works with a click, a tap or the keyboard.
 */
export function useGrab<T>(onDrop: (item: T) => void): Grab<T> {
  const [held, setHeld] = useState<T | null>(null);
  const [over, setOver] = useState(false);
  const ghost = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });
  const justDropped = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  });

  const move = useCallback(() => {
    if (ghost.current) ghost.current.style.transform = `translate(${at.current.x}px, ${at.current.y}px) translate(-50%, -60%)`;
  }, []);
  // The ghost appears where the pointer already is.
  useEffect(move, [held, move]);
  useEffect(() => () => stop.current?.(), []);

  const start = useCallback(
    (item: T, event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !event.isPrimary) return;
      stop.current?.();
      justDropped.current = false;
      const from = { x: event.clientX, y: event.clientY };
      const { pointerId, pointerType, currentTarget: source } = event;
      const touch = pointerType === "touch";
      let holding = false;

      const inside = () => {
        const box = target.current?.getBoundingClientRect();
        return Boolean(box && at.current.x >= box.left && at.current.x <= box.right && at.current.y >= box.top && at.current.y <= box.bottom);
      };
      const lift = () => {
        holding = true;
        setHeld(item);
        setOver(inside());
      };
      const timer = touch ? setTimeout(lift, HOLD_MS) : undefined;

      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        at.current = { x: e.clientX, y: e.clientY };
        if (!holding) {
          if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < FAR) return;
          // A finger that moves at once is scrolling.
          if (touch) return end();
          lift();
        }
        move();
        setOver(inside());
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        at.current = { x: e.clientX, y: e.clientY };
        // A finger that rested and lifted in place was a slow tap.
        const slowTap = touch && Math.hypot(e.clientX - from.x, e.clientY - from.y) < FAR;
        const lands = holding && (slowTap || inside());
        if (holding) {
          justDropped.current = true;
          setTimeout(() => (justDropped.current = false), touch ? CLICK_MS : 0);
        }
        end();
        if (lands) drop.current(item);
      };
      const onKey = (e: KeyboardEvent) => e.key === "Escape" && end();
      const still = (e: Event) => holding && e.preventDefault();
      const noMenu = (e: Event) => touch && e.preventDefault();

      function end() {
        clearTimeout(timer);
        holding = false;
        stop.current = null;
        setHeld(null);
        setOver(false);
        removeEventListener("pointermove", onMove);
        removeEventListener("pointerup", onUp);
        removeEventListener("pointercancel", end);
        removeEventListener("keydown", onKey);
        source.removeEventListener("touchmove", still);
        source.removeEventListener("contextmenu", noMenu);
      }
      at.current = from;
      stop.current = end;
      addEventListener("pointermove", onMove);
      addEventListener("pointerup", onUp);
      addEventListener("pointercancel", end);
      addEventListener("keydown", onKey);
      source.addEventListener("touchmove", still, { passive: false });
      source.addEventListener("contextmenu", noMenu);
    },
    [move],
  );

  const dropped = useCallback(() => justDropped.current, []);
  return { held, over, ghost, target, start, dropped };
}
