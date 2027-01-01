import { modelIsGone, noteModelGone } from './model-gone.js';
import {recordModelUsage} from './model-usage.js';
import {refuseAtModelCeiling} from './model-spend-meter.js';
import {refuseWithoutTheirYes} from './ai-answer.js';
const DEFAULT_MODEL_REQUEST_TIMEOUT_MS = 25_000;

/**
 * The road's patience for the ENTIRE answer, headers and body both.
 *
 * With streaming off, the provider sends the body only when generation
 * finishes — so "reading the body" IS the generation time, and the 25s
 * header deadline used to be cleared the moment headers arrived, leaving
 * `response.json()` unbounded. Observed live (2026-08-31, pipeline eval
 * run 2): one extraction call answered 200 and then stalled its body for
 * seven minutes until the test runner killed the process — the other half
 * of the 2026-08-30 finish_reason:length incident, which bounded the
 * answer's SIZE but not its TIME. Three minutes is far past any legitimate
 * generation under OPENROUTER_MAX_OUTPUT_TOKENS with reasoning off (the
 * slowest healthy full pipeline runs finish ~15 calls in under 100s); a
 * stall past it is a hang, and the timeout throws. A background job that
 * lets it escape is retried by the queue's backoff with time left to
 * matter. A chat reply is the exception: it is deliberately not replayed
 * (conversation-replies.ts marks it failed and the person's Retry button
 * spends the next attempt).
 */
const DEFAULT_MODEL_EXCHANGE_TIMEOUT_MS = 180_000;

export class ModelRequestTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`Model request timed out after ${timeoutMs}ms`);
    this.name = "ModelRequestTimeoutError";
  }
}

export function getModelRequestTimeoutMs(): number {
  const parsed = Number.parseInt(process.env.WAKA_MODEL_TIMEOUT_MS ?? "", 10);
  if (!Number.isFinite(parsed)) return DEFAULT_MODEL_REQUEST_TIMEOUT_MS;
  return Math.max(1_000, Math.min(parsed, 120_000));
}

/**
 * A RESPONSE THAT IS NOT STREAMED SENDS ITS HEADERS ONLY WHEN THE ANSWER IS
 * DONE, so its header deadline is a cap on generation, not on connecting.
 * Live (principles-as-context goal, 2026-12-09), the top-of-mind synthesis
 * ran a 17 s median on the reasoning model and hit the 25 s default on 5 of
 * 19 calls. Unstreamed calls get 90 s by default; an explicit
 * `WAKA_MODEL_TIMEOUT_MS` still wins, and the exchange deadline still bounds it.
 */
const DEFAULT_UNSTREAMED_MODEL_TIMEOUT_MS = 90_000;
export function getUnstreamedModelTimeoutMs(): number {
  const set = Number.parseInt(process.env.WAKA_MODEL_TIMEOUT_MS ?? "", 10);
  return Number.isFinite(set) ? getModelRequestTimeoutMs()
    : Math.min(DEFAULT_UNSTREAMED_MODEL_TIMEOUT_MS, getModelExchangeTimeoutMs());
}

export function getModelExchangeTimeoutMs(): number {
  const parsed = Number.parseInt(process.env.WAKA_MODEL_EXCHANGE_TIMEOUT_MS ?? "", 10);
  if (!Number.isFinite(parsed)) return DEFAULT_MODEL_EXCHANGE_TIMEOUT_MS;
  return Math.max(1_000, Math.min(parsed, 600_000));
}

/** Statuses the Response constructor refuses a body for. */
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

async function readBoundedBody(response: Response, limit: number): Promise<ArrayBuffer> {
  const reader = response.body?.getReader();
  if (!reader) return new ArrayBuffer(0);

  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        throw new Error('Model response exceeded the byte limit');
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body.buffer;
}


/**
 * Bound every provider round-trip. Abort is not enough on its own because an
 * injected or non-conforming fetch implementation may ignore the signal, so
 * the explicit race guarantees the worker gets control back and can retry.
 *
 * Two deadlines: `timeoutMs` to the response HEADERS (a road that cannot
 * even answer in 25s is down), and `exchangeTimeoutMs` to the fully-read
 * BODY (generation time lives here; see DEFAULT_MODEL_EXCHANGE_TIMEOUT_MS).
 * The body is buffered inside the deadline and handed back as a rebuilt
 * Response, so callers keep reading `.ok` / `.json()` exactly as before —
 * now from memory, with nothing left unbounded.
 */
export async function fetchModelWithTimeout(
  fetchFn: typeof fetch,
  input: Parameters<typeof fetch>[0],
  init: RequestInit = {},
  timeoutMs = getModelRequestTimeoutMs(),
  exchangeTimeoutMs = Math.max(getModelExchangeTimeoutMs(), getModelRequestTimeoutMs()),
  label?:string,
  responsePolicy?: { maxBytes: number; skipErrorBody?: boolean },
): Promise<Response> {
  /* The one road to every provider, so the one place a ceiling refuses
     (`model-spend-meter.ts`). Before anything is sent or counted. */
  const ceiling = refuseAtModelCeiling();
  if (ceiling) await ceiling;
  /* And the one place that asks whether these words may go at all (`ai-answer.ts`), last, so nothing comes between. */
  const unanswered = refuseWithoutTheirYes();
  if (unanswered) await unanswered;
  const started=performance.now();let google=false,usageRecorded=false,operation=label??'other';
  try{const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);google=url.hostname==='generativelanguage.googleapis.com';
    if(!label&&url.pathname.endsWith(':embedContent'))operation='embedding';}catch{/* Unknown destinations carry no provider attribution. */}
  const controller = new AbortController();
  const upstreamSignal = init.signal;
  if (upstreamSignal?.aborted) throw new DOMException("Model request aborted", "AbortError");
  let abortFromUpstream: (() => void) | undefined;
  const upstreamAbort = upstreamSignal ? new Promise<never>((_, reject) => {
    abortFromUpstream = () => {
      controller.abort();
      reject(new DOMException("Model request aborted", "AbortError"));
    };
    upstreamSignal.addEventListener("abort", abortFromUpstream, { once: true });
  }) : undefined;
  const abortRaces = upstreamAbort ? [upstreamAbort] : [];

  let headerTimer: ReturnType<typeof setTimeout> | undefined;
  let exchangeTimer: ReturnType<typeof setTimeout> | undefined;
  const headerDeadline = new Promise<never>((_, reject) => {
    headerTimer = setTimeout(() => {
      controller.abort();
      reject(new ModelRequestTimeoutError(timeoutMs));
    }, timeoutMs);
  });
  const exchangeDeadline = new Promise<never>((_, reject) => {
    exchangeTimer = setTimeout(() => {
      controller.abort();
      reject(new ModelRequestTimeoutError(exchangeTimeoutMs));
    }, exchangeTimeoutMs);
  });

  try {
    const response = await Promise.race([
      fetchFn(input, { ...init, signal: controller.signal }),
      headerDeadline,
      exchangeDeadline,
      ...abortRaces,
    ]);
    if (headerTimer) clearTimeout(headerTimer);
    const skipBody = !response.ok && responsePolicy?.skipErrorBody;
    if (skipBody) void response.body?.cancel().catch(() => {});
    const body = skipBody ? new ArrayBuffer(0) : await Promise.race([
      responsePolicy ? readBoundedBody(response, responsePolicy.maxBytes) : response.arrayBuffer(),
      exchangeDeadline,
      ...abortRaces,
    ]);
    if (!response.ok && modelIsGone(response.status, new TextDecoder().decode(body))) noteModelGone(input instanceof Request ? input.url : String(input), init.body);
    if(google){let usage:unknown=null;try{usage=JSON.parse(new TextDecoder().decode(body));}catch{/* Unpriced remains explicit. */}
      recordModelUsage('gemini',operation,usage,performance.now()-started,response.ok?'received':'http_error');usageRecorded=true;}
    return new Response(NULL_BODY_STATUSES.has(response.status) ? null : body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch(error){if(google&&!usageRecorded)recordModelUsage('gemini',operation,null,performance.now()-started,'unknown');throw error;} finally {
    if (headerTimer) clearTimeout(headerTimer);
    if (exchangeTimer) clearTimeout(exchangeTimer);
    if(abortFromUpstream)upstreamSignal?.removeEventListener("abort", abortFromUpstream);
  }
}

export interface SafeGeminiErrorDetails {
  status: number;
  statusText: string;
  providerCode?: string;
}

function extractSafeProviderCode(body: unknown): string | undefined {
  if (body === null || typeof body !== "object") return undefined;
  const error = (body as { error?: unknown }).error;
  if (error && typeof error === "object") {
    const status = (error as { status?: unknown }).status;
    if (typeof status === "string" && /^[A-Z0-9_:-]{1,80}$/.test(status)) {
      return status;
    }
    const code = (error as { code?: unknown }).code;
    if (typeof code === "number" && Number.isSafeInteger(code)) return String(code);
    if (typeof code === "string" && /^[A-Z0-9_:-]{1,80}$/.test(code)) return code;
  }
  const code = (body as { code?: unknown }).code;
  if (typeof code === "number" && Number.isSafeInteger(code)) return String(code);
  if (typeof code === "string" && /^[A-Z0-9_:-]{1,80}$/.test(code)) return code;
  return undefined;
}

export async function safeGeminiErrorDetails(response: Response): Promise<SafeGeminiErrorDetails> {
  let providerCode: string | undefined;
  try {
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.toLowerCase().includes("json")) {
      providerCode = extractSafeProviderCode(await response.clone().json());
    }
  } catch {
    providerCode = undefined;
  }

  return {
    status: response.status,
    statusText: response.statusText,
    ...(providerCode ? { providerCode } : {}),
  };
}

export function formatSafeGeminiError(prefix: string, details: SafeGeminiErrorDetails): string {
  const code = details.providerCode ? ` providerCode=${details.providerCode}` : "";
  return `${prefix}: HTTP ${details.status} ${details.statusText}${code}`;
}
