import { api, ApiError } from "./api";
import type { components } from "./api-schema";

type Job = components["schemas"]["JobOut"];

/** Waits for a background job and returns its result, or throws its message. */
export async function waitForJob<T>(id: string, timeoutMs = 60_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (let pause = 120; Date.now() < deadline; pause = Math.min(pause * 1.4, 1500)) {
    const job = await api<Job>(`/jobs/${id}`);
    if (job.status === "done") return job.result as T;
    if (job.status === "failed") throw new ApiError(job.error ?? "This did not work.", 422);
    await new Promise((resolve) => setTimeout(resolve, pause));
  }
  throw new ApiError("This is taking longer than expected. Try again in a minute.", 504);
}
