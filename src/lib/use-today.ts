"use client";

import { useSyncExternalStore } from "react";
import { AS_OF } from "./catalog";

const today = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
};

/** Today as an ISO date. The date of the samples until the page has loaded. */
export const useToday = () =>
  useSyncExternalStore(
    () => () => undefined,
    today,
    () => AS_OF,
  );
