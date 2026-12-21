"use client";

import { api } from "./api";

const KEY = "sf-admin";

/** The secret stays in this tab and is gone when the tab closes. */
export const savedSecret = () => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export function saveSecret(secret: string | null) {
  try {
    if (secret) sessionStorage.setItem(KEY, secret);
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage is blocked. The secret has to be typed again after a reload.
  }
}

export function adminApi<T>(secret: string, path: string, body?: unknown): Promise<T> {
  return api<T>(`/admin${path}`, {
    method: body === undefined ? "GET" : "POST",
    // Header values are bytes, so anything else is refused before it is sent.
    headers: { "X-Admin-Secret": secret, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
