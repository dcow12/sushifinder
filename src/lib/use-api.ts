"use client";

import { useEffect, useState } from "react";
import { ApiError } from "./api";
import { visitorApi } from "./visitor";

export interface ApiState<T> {
  /** The latest answer. Stays on screen while a newer one loads. */
  data: T | null;
  loading: boolean;
  offline: boolean;
  error: string | null;
}

/** Loads a path, waits for typing to pause, and drops answers that arrive late. */
export function useApi<T>(path: string | null, delay = 0): ApiState<T> {
  const [settled, setSettled] = useState<{ path: string; data: T | null; error: ApiError | null } | null>(null);

  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await visitorApi<T>(path, "GET", undefined, controller.signal);
        setSettled({ path, data, error: null });
      } catch (error) {
        if (controller.signal.aborted) return;
        const known = error instanceof ApiError ? error : new ApiError("Something went wrong.", 500);
        setSettled({ path, data: null, error: known });
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, delay]);

  const current = settled?.path === path;
  return {
    data: path === null ? null : (settled?.data ?? null),
    loading: path !== null && !current,
    offline: current && (settled.error?.offline ?? false),
    error: current ? (settled.error?.message ?? null) : null,
  };
}
