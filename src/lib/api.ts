import type { components } from "./api-schema";
import type { SearchResponse } from "./search";

/**
 * Typed access to the Python service. Pages keep working from the bundled
 * sample data when it is not running, and say so.
 */

type Schemas = components["schemas"];

export type Meaning = Schemas["Meaning"];

export interface ApiSearchResponse extends SearchResponse {
  unknown: string[];
  meaning: Required<Meaning>;
  /** Whether any menu line, now or later, could be what was asked for. */
  answerable: boolean;
}

export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 when the service could not be reached. */
    readonly status: number,
  ) {
    super(message);
  }

  get offline() {
    return this.status === 0 || this.status >= 500;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ApiError("The SushiFinder service is not running.", 0);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : "The request could not be completed.";
    throw new ApiError(detail, response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.headers.get("content-type")?.startsWith("image/") ? (response.blob() as T) : response.json();
}
