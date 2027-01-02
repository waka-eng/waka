export type AdminJobStatus = "pending" | "running" | "succeeded" | "failed";
export type AdminJobType =
  | "enrich_attachment"
  | "derive_signals"
  | "refresh_top_of_mind"
  | "refresh_group_top_of_mind"
  | "reembed_signal";

/**
 * A queue row as this app is allowed to see it.
 *
 * `payloadSummary` is the whole of the detail view on purpose: the server
 * decides which payload keys are safe to name and hands over a bounded record,
 * so a new job type needs no change here and no raw payload ever reaches the
 * browser. Rows are keyed by `profileId` because a job belongs to the memory it
 * is working on, not to the login that happens to own it.
 */
export interface AdminBackgroundJob {
  id: string;
  profileId: string;
  type: AdminJobType | string;
  status: AdminJobStatus | string;
  attempts: number;
  maxAttempts: number;
  runAfter: string;
  lockedAt: string | null;
  lastError: string | null;
  idempotencyKey: string | null;
  createdAt: string;
  updatedAt: string;
  payloadSummary: Record<string, unknown>;
}

export interface ListBackgroundJobsFilters {
  status?: string;
  type?: string;
}

export class AdminApiError extends Error {
  readonly status: number;

  constructor(input: { status: number; message: string }) {
    super(input.message);
    this.name = "AdminApiError";
    this.status = input.status;
  }
}

export function adminApiPath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

function errorMessageForStatus(status: number, fallback: string): string {
  if (status === 404) {
    return "Admin routes are disabled. Set WAKA_ENABLE_BACKGROUND_JOBS_ADMIN=true on the API/dev server.";
  }
  if (status === 401 || status === 403) {
    return "Sign into the WAKA app first; this admin app requires the normal auth cookie.";
  }
  return fallback;
}

async function parseJsonBody(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function messageFromBody(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "error" in body) {
    const error = (body as { error?: unknown }).error;
    if (typeof error === "string" && error.trim().length > 0) return error;
  }
  return fallback;
}

function assertJob(value: unknown): AdminBackgroundJob {
  if (!value || typeof value !== "object") {
    throw new AdminApiError({ status: 200, message: "Malformed background job response" });
  }
  const candidate = value as Partial<AdminBackgroundJob>;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.profileId !== "string" ||
    typeof candidate.type !== "string" ||
    typeof candidate.status !== "string" ||
    typeof candidate.attempts !== "number" ||
    typeof candidate.maxAttempts !== "number" ||
    typeof candidate.runAfter !== "string" ||
    typeof candidate.createdAt !== "string" ||
    typeof candidate.updatedAt !== "string" ||
    typeof candidate.payloadSummary !== "object" ||
    candidate.payloadSummary === null
  ) {
    throw new AdminApiError({ status: 200, message: "Malformed background job response" });
  }
  return candidate as AdminBackgroundJob;
}

const READ_TIMEOUT_MS = 20_000;
const WRITE_TIMEOUT_MS = 60_000;

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

async function fetchWithDeadline(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  callerSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, timeoutMs);
  const onCallerAbort = () => controller.abort(callerSignal?.reason);
  if (callerSignal) {
    if (callerSignal.aborted) onCallerAbort();
    else callerSignal.addEventListener("abort", onCallerAbort, { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw new AdminApiError({ status: 0, message: "Request timed out" });
    }
    if (callerSignal?.aborted || isAbortError(error)) {
      throw error;
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
    callerSignal?.removeEventListener("abort", onCallerAbort);
  }
}

async function fetchJobRequest(
  path: string,
  fallback: string,
  signal?: AbortSignal,
): Promise<AdminBackgroundJob> {
  let res: Response;
  try {
    res = await fetchWithDeadline(
      adminApiPath(path),
      {
        method: "GET",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
      READ_TIMEOUT_MS,
      signal,
    );
  } catch (error) {
    if (error instanceof AdminApiError || signal?.aborted || isAbortError(error)) throw error;
    throw new AdminApiError({ status: 0, message: fallback });
  }

  const body = await parseJsonBody(res);
  if (!res.ok) {
    throw new AdminApiError({
      status: res.status,
      message: errorMessageForStatus(res.status, messageFromBody(body, "Failed to load job detail")),
    });
  }

  if (!body || typeof body !== "object" || !("job" in body)) {
    throw new AdminApiError({ status: res.status, message: "Malformed background job detail response" });
  }

  return assertJob((body as { job: unknown }).job);
}

export async function fetchBackgroundJobs(
  filters: ListBackgroundJobsFilters = {},
  signal?: AbortSignal,
): Promise<AdminBackgroundJob[]> {
  const query = new URLSearchParams();
  if (filters.status) query.set("status", filters.status);
  if (filters.type) query.set("type", filters.type);

  const url = adminApiPath(`/api/admin/background-jobs${query.size ? `?${query}` : ""}`);
  let res: Response;
  try {
    res = await fetchWithDeadline(
      url,
      {
        method: "GET",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
      READ_TIMEOUT_MS,
      signal,
    );
  } catch (error) {
    if (error instanceof AdminApiError || signal?.aborted || isAbortError(error)) throw error;
    throw new AdminApiError({ status: 0, message: "Network unreachable while loading jobs" });
  }

  const body = await parseJsonBody(res);
  if (!res.ok) {
    throw new AdminApiError({
      status: res.status,
      message: errorMessageForStatus(res.status, messageFromBody(body, "Failed to load jobs")),
    });
  }

  if (!body || typeof body !== "object" || !Array.isArray((body as { jobs?: unknown }).jobs)) {
    throw new AdminApiError({ status: res.status, message: "Malformed background jobs response" });
  }

  return (body as { jobs: unknown[] }).jobs.map(assertJob);
}

export async function fetchBackgroundJobDetail(
  id: string,
  signal?: AbortSignal,
): Promise<AdminBackgroundJob> {
  return fetchJobRequest(
    `/api/admin/background-jobs/${id}`,
    "Network unreachable while loading job detail",
    signal,
  );
}

export async function retryBackgroundJob(
  id: string,
  signal?: AbortSignal,
): Promise<AdminBackgroundJob> {
  let res: Response;
  try {
    res = await fetchWithDeadline(
      adminApiPath(`/api/admin/background-jobs/${id}/retry`),
      {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
      WRITE_TIMEOUT_MS,
      signal,
    );
  } catch (error) {
    if (error instanceof AdminApiError || signal?.aborted || isAbortError(error)) throw error;
    throw new AdminApiError({ status: 0, message: "Network unreachable while retrying job" });
  }

  const body = await parseJsonBody(res);
  if (!res.ok) {
    throw new AdminApiError({
      status: res.status,
      message: errorMessageForStatus(res.status, messageFromBody(body, "Failed to retry job")),
    });
  }

  if (!body || typeof body !== "object" || !("job" in body)) {
    throw new AdminApiError({ status: res.status, message: "Malformed retry response" });
  }

  return assertJob((body as { job: unknown }).job);
}
