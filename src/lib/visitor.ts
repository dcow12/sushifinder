import { api } from "./api";

const KEY = "sf-visitor";
let fallback: string | null = null;

/**
 * A random id that keeps one browser's alerts and taste apart from another's.
 * It is not a login: anyone holding the id can read what was saved with it.
 */
function visitorId(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return saved;
    const id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    // Storage is blocked, so the id lasts as long as the page.
    return (fallback ??= crypto.randomUUID());
  }
}

/** A request on behalf of this browser, with an optional JSON body. */
export function visitorApi<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  return api<T>(path, {
    method,
    headers: { "X-Visitor": visitorId(), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
