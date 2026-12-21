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

/** A request on behalf of this browser. The body is sent as JSON, or as it is for a form. */
export function visitorApi<T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal, keepalive?: boolean): Promise<T> {
  const json = body !== undefined && !(body instanceof FormData);
  return api<T>(path, {
    method,
    signal,
    // Lets a request finish after the page is gone.
    keepalive,
    headers: { "X-Visitor": visitorId(), ...(json && { "Content-Type": "application/json" }) },
    body: json ? JSON.stringify(body) : (body as FormData | undefined),
  });
}
