/**
 * Read-only Tiro REST API adapter (`https://api.tiro.ooo`).
 *
 * Security & operational invariants:
 * - Fixed base URL (`https://api.tiro.ooo`); never read from env or caller.
 * - `redirect: 'error'` on every fetch so Bearer tokens can never follow a
 *   redirect to another host.
 * - Every path identifier (`workspaceGuid`, `noteGuid`, `summaryId`) is
 *   checked against `TIRO_ID_RE` before `encodeURIComponent`.
 * - Bounded reads: 4s per call, 10s total budget across pagination, max 5
 *   paragraph pages, max 3 MB cumulative response bytes.
 * - Skips `locked: true` paragraphs before returning (defense in depth on top
 *   of `normalizeTiroParagraphs`).
 * - Summary text is best-effort and capped at 4,000 chars — used strictly as
 *   an optional hint, never as the grounding source.
 * - Never logs response bodies, transcripts, or `TIRO_API_KEY`.
 */
import { EXTRACT_MAX_HINT_CHARS } from './broadcast-extraction.js';

export const TIRO_API_ORIGIN = 'https://api.tiro.ooo';
export const TIRO_CALL_TIMEOUT_MS = 4_000;
export const TIRO_TOTAL_TIMEOUT_MS = 10_000;
export const TIRO_MAX_PARAGRAPH_PAGES = 5;
export const TIRO_MAX_TOTAL_BYTES = 3 * 1024 * 1024;
export const TIRO_NOTES_PAGE_SIZE = 50;
export const TIRO_PARAGRAPHS_PAGE_SIZE = 1000;

export const TIRO_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
export const TIRO_KEY_SHAPE_RE = /^[\x21-\x7e]{1,128}\.[\x21-\x7e]{8,512}$/;

export type TiroErrorCode =
  | 'tiro_not_configured'
  | 'tiro_key_refused'
  | 'tiro_not_found'
  | 'tiro_unavailable'
  | 'source_too_long'
  | 'invalid_request';

export class TiroClientError extends Error {
  constructor(
    readonly code: TiroErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'TiroClientError';
  }
}

export interface TiroWorkspace {
  id: string;
  name: string;
}

export interface TiroRecordingSummary {
  id: string;
  title: string;
  recordedAt: string | null;
  seconds: number | null;
}

export interface TiroRecordingPage {
  workspaceId: string;
  recordings: TiroRecordingSummary[];
  nextCursor: string | null;
}

export interface TiroRecordingExtractionInput {
  noteId: string;
  titleHint: string | null;
  paragraphs: unknown[];
  /** How many parts were locked, and so are not among them. */
  locked: number;
  summaryHint: string | null;
}

export interface TiroClientDeps {
  apiKey?: string | null;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => number;
  callTimeoutMs?: number;
  totalTimeoutMs?: number;
  maxParagraphPages?: number;
  maxTotalBytes?: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

function resolveApiKey(deps: TiroClientDeps = {}): string | null {
  const raw = deps.apiKey !== undefined ? deps.apiKey : (deps.env ?? process.env).TIRO_API_KEY;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed !== raw || !TIRO_KEY_SHAPE_RE.test(trimmed)) return null;
  return trimmed;
}

/** True iff `TIRO_API_KEY` is present and matches Tiro's `{id}.{secret}` shape. */
export function tiroConfigured(deps: TiroClientDeps = {}): boolean {
  return resolveApiKey(deps) !== null;
}

export function isValidTiroId(value: string): boolean {
  return TIRO_ID_RE.test(value);
}

function assertTiroId(value: string, label: string): string {
  if (!isValidTiroId(value)) {
    throw new TiroClientError('invalid_request', `Invalid Tiro ${label} identifier.`);
  }
  return value;
}

function assertCursor(value: string | undefined): string | undefined {
  if (value === undefined || value === '') return undefined;
  if (value.length > 512 || /[\r\n\0]/.test(value)) {
    throw new TiroClientError('invalid_request', 'Invalid Tiro pagination cursor.');
  }
  return value;
}

function requireApiKey(deps: TiroClientDeps = {}): string {
  const key = resolveApiKey(deps);
  if (!key) {
    throw new TiroClientError('tiro_not_configured', 'Tiro is not connected on this environment.');
  }
  return key;
}

async function readBoundedResponseText(
  response: Response,
  remainingBytes: number,
): Promise<{ text: string; bytes: number }> {
  const headerLen = Number.parseInt(response.headers.get('content-length') ?? '', 10);
  if (Number.isFinite(headerLen) && headerLen > remainingBytes) {
    try {
      await response.body?.cancel();
    } catch {
      // ignore cancel errors
    }
    throw new TiroClientError('source_too_long', 'Tiro recording exceeds the size limit.');
  }

  if (!response.body) {
    const text = await response.text();
    const bytes = Buffer.byteLength(text, 'utf8');
    if (bytes > remainingBytes) {
      throw new TiroClientError('source_too_long', 'Tiro recording exceeds the size limit.');
    }
    return { text, bytes };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > remainingBytes) {
        try {
          await reader.cancel();
        } catch {
          // ignore cancel errors
        }
        throw new TiroClientError('source_too_long', 'Tiro recording exceeds the size limit.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = Buffer.concat(chunks);
  return { text: merged.toString('utf8'), bytes: total };
}

interface FetchBudget {
  deadlineMs: number;
  remainingBytes: number;
}

async function tiroFetchText(
  path: string,
  accept: 'application/json' | 'text/plain',
  apiKey: string,
  budget: FetchBudget,
  signal: AbortSignal | undefined,
  deps: TiroClientDeps,
): Promise<string> {
  const now = deps.now ?? (() => Date.now());
  const callTimeoutMs = deps.callTimeoutMs ?? TIRO_CALL_TIMEOUT_MS;
  const remainingMs = budget.deadlineMs - now();
  if (remainingMs <= 0) {
    throw new TiroClientError('tiro_unavailable', 'Tiro request timed out.');
  }

  const timeoutMs = Math.min(callTimeoutMs, remainingMs);
  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutController.signal])
    : timeoutController.signal;

  const fetchImpl = deps.fetchImpl ?? fetch;
  const url = `${TIRO_API_ORIGIN}${path}`;

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: accept,
      },
      signal: combinedSignal,
    });
    if (response.status === 401 || response.status === 403) {
      throw new TiroClientError('tiro_key_refused', 'Tiro rejected the configured API key.');
    }
    if (response.status === 404) {
      throw new TiroClientError('tiro_not_found', 'Tiro recording or workspace was not found.');
    }
    if (!response.ok) {
      throw new TiroClientError('tiro_unavailable', 'Tiro is temporarily unavailable.');
    }
    /* Inside the clock: an answer that starts and never ends is no answer. */
    const { text, bytes } = await readBoundedResponseText(response, budget.remainingBytes);
    budget.remainingBytes = Math.max(0, budget.remainingBytes - bytes);
    return text;
  } catch (error) {
    if (error instanceof TiroClientError) throw error;
    throw new TiroClientError('tiro_unavailable', 'Could not reach Tiro right now.');
  } finally {
    clearTimeout(timer);
  }
}

async function tiroFetchJson(
  path: string,
  apiKey: string,
  budget: FetchBudget,
  signal: AbortSignal | undefined,
  deps: TiroClientDeps,
): Promise<unknown> {
  const text = await tiroFetchText(path, 'application/json', apiKey, budget, signal, deps);
  try {
    return JSON.parse(text);
  } catch {
    throw new TiroClientError('tiro_unavailable', 'Tiro returned an unreadable response.');
  }
}

function firstIdString(obj: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number' && Number.isSafeInteger(val) && val >= 0) return String(val);
  }
  return null;
}

function extractPlainTextFromRichNode(node: unknown, out: string[], depth = 0): void {
  if (depth > 20 || node === null || node === undefined) return;
  if (typeof node === 'string') {
    const trimmed = node.trim();
    if (trimmed) out.push(trimmed);
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) extractPlainTextFromRichNode(child, out, depth + 1);
    return;
  }
  if (!isRecord(node)) return;
  if (typeof node.text === 'string' && node.text.trim()) {
    out.push(node.text.trim());
  }
  if (node.content !== undefined) {
    extractPlainTextFromRichNode(node.content, out, depth + 1);
  }
}

function firstString(obj: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

function firstFiniteNumber(obj: Record<string, unknown>, keys: readonly string[]): number | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return Math.round(val);
  }
  return null;
}

function arrayFromEnvelope(payload: unknown, keys: readonly string[]): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) return [];
  for (const key of keys) {
    if (Array.isArray(payload[key])) return payload[key] as unknown[];
  }
  return [];
}

function nextCursorFromEnvelope(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  for (const key of ['nextCursor', 'next_cursor', 'cursor']) {
    const val = payload[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

export async function listTiroWorkspaces(
  options: { signal?: AbortSignal } = {},
  deps: TiroClientDeps = {},
): Promise<TiroWorkspace[]> {
  const apiKey = requireApiKey(deps);
  const now = deps.now ?? (() => Date.now());
  const budget: FetchBudget = {
    deadlineMs: now() + (deps.totalTimeoutMs ?? TIRO_TOTAL_TIMEOUT_MS),
    remainingBytes: deps.maxTotalBytes ?? TIRO_MAX_TOTAL_BYTES,
  };

  const payload = await tiroFetchJson('/v1/external/workspaces', apiKey, budget, options.signal, deps);
  const rows = arrayFromEnvelope(payload, ['content', 'workspaces', 'items', 'data']);
  const workspaces: TiroWorkspace[] = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const id = firstString(row, ['workspaceGuid', 'guid', 'id']);
    if (!id || !isValidTiroId(id)) continue;
    const name = firstString(row, ['name', 'title']) ?? 'Tiro workspace';
    workspaces.push({ id, name: name.slice(0, 120) });
  }
  return workspaces;
}

export async function listTiroRecordings(
  input: { workspaceId?: string; cursor?: string } = {},
  options: { signal?: AbortSignal } = {},
  deps: TiroClientDeps = {},
): Promise<TiroRecordingPage> {
  const apiKey = requireApiKey(deps);
  const now = deps.now ?? (() => Date.now());
  const budget: FetchBudget = {
    deadlineMs: now() + (deps.totalTimeoutMs ?? TIRO_TOTAL_TIMEOUT_MS),
    remainingBytes: deps.maxTotalBytes ?? TIRO_MAX_TOTAL_BYTES,
  };

  const cursor = assertCursor(input.cursor);
  let workspaceId = input.workspaceId?.trim() || '';
  if (workspaceId) {
    assertTiroId(workspaceId, 'workspace');
  } else {
    const workspaces = await listTiroWorkspaces(options, deps);
    if (workspaces.length === 0) {
      return { workspaceId: '', recordings: [], nextCursor: null };
    }
    workspaceId = workspaces[0]!.id;
  }

  const params = new URLSearchParams({ size: String(TIRO_NOTES_PAGE_SIZE) });
  if (cursor) params.set('cursor', cursor);

  const path = `/v1/external/workspaces/${encodeURIComponent(workspaceId)}/notes?${params.toString()}`;
  const payload = await tiroFetchJson(path, apiKey, budget, options.signal, deps);
  const rows = arrayFromEnvelope(payload, ['content', 'notes', 'items', 'data']);

  const recordings: TiroRecordingSummary[] = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const id = firstString(row, ['noteGuid', 'guid', 'id']);
    if (!id || !isValidTiroId(id)) continue;
    const title = (firstString(row, ['title', 'name']) ?? 'Untitled recording').slice(0, 160);
    const recordedAt = firstString(row, ['recordingStartAt', 'createdAt', 'updatedAt']);
    const seconds = firstFiniteNumber(row, ['recordingDurationSeconds', 'durationSeconds', 'duration']);
    recordings.push({ id, title, recordedAt, seconds });
  }

  return {
    workspaceId,
    recordings,
    nextCursor: nextCursorFromEnvelope(payload),
  };
}

export async function fetchTiroRecordingForExtraction(
  noteId: string,
  options: { signal?: AbortSignal } = {},
  deps: TiroClientDeps = {},
): Promise<TiroRecordingExtractionInput> {
  const apiKey = requireApiKey(deps);
  const validNoteId = assertTiroId(noteId.trim(), 'recording');
  const now = deps.now ?? (() => Date.now());
  const maxPages = deps.maxParagraphPages ?? TIRO_MAX_PARAGRAPH_PAGES;
  const budget: FetchBudget = {
    deadlineMs: now() + (deps.totalTimeoutMs ?? TIRO_TOTAL_TIMEOUT_MS),
    remainingBytes: deps.maxTotalBytes ?? TIRO_MAX_TOTAL_BYTES,
  };

  const encodedNoteId = encodeURIComponent(validNoteId);
  const paragraphs: unknown[] = [];
  let locked = 0;
  let titleHint: string | null = null;
  let cursor: string | null = null;
  const seenCursors = new Set<string>();

  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams({ size: String(TIRO_PARAGRAPHS_PAGE_SIZE) });
    if (cursor) params.set('cursor', cursor);
    const path = `/v1/external/notes/${encodedNoteId}/paragraphs?${params.toString()}`;
    const payload = await tiroFetchJson(path, apiKey, budget, options.signal, deps);

    if (!titleHint && isRecord(payload)) {
      const maybeTitle = firstString(payload, ['title', 'noteTitle']);
      if (maybeTitle) titleHint = maybeTitle.slice(0, 160);
    }

    const rows = arrayFromEnvelope(payload, ['content', 'paragraphs', 'items', 'data']);
    for (const row of rows) {
      if (isRecord(row) && row.locked === true) {
        locked++;
        continue;
      }
      paragraphs.push(row);
    }

    const next = nextCursorFromEnvelope(payload);
    if (!next || seenCursors.has(next)) {
      cursor = null;
      break;
    }
    seenCursors.add(next);
    cursor = next;
  }

  if (cursor) {
    throw new TiroClientError('source_too_long', 'Tiro recording has too many transcript pages.');
  }

  // Optional best-effort summary hint (never blocks or fails extraction, never replaces grounded paragraphs).
  let summaryHint: string | null = null;
  if (budget.deadlineMs - now() >= 1_500 && budget.remainingBytes > 8_192) {
    try {
      const summaryList = await tiroFetchJson(
        `/v1/external/notes/${encodedNoteId}/summaries`,
        apiKey,
        budget,
        options.signal,
        deps,
      );
      const summaries = arrayFromEnvelope(summaryList, ['content', 'summaries', 'items', 'data']);
      const firstSummary = summaries.find((item): item is Record<string, unknown> => isRecord(item));
      const summaryId = firstSummary ? firstIdString(firstSummary, ['summaryId', 'guid', 'id']) : null;
      if (summaryId && isValidTiroId(summaryId) && budget.deadlineMs - now() >= 800) {
        const rawSummary = await tiroFetchText(
          `/v1/external/notes/${encodedNoteId}/summaries/${encodeURIComponent(summaryId)}?format=text/plain`,
          'application/json',
          apiKey,
          budget,
          options.signal,
          deps,
        );
        let hintText = rawSummary.trim();
        if (hintText.startsWith('{') || hintText.startsWith('[')) {
          try {
            const parsedSummary = JSON.parse(hintText) as unknown;
            const parts: string[] = [];
            if (isRecord(parsedSummary) && parsedSummary.content !== undefined) {
              extractPlainTextFromRichNode(parsedSummary.content, parts);
            } else {
              extractPlainTextFromRichNode(parsedSummary, parts);
            }
            hintText = parts.join('\n').trim();
          } catch {
            // keep raw text fallback
          }
        }
        if (hintText) {
          summaryHint = hintText.slice(0, EXTRACT_MAX_HINT_CHARS);
        }
      }
    } catch {
      summaryHint = null;
    }
  }

  return {
    noteId: validNoteId,
    titleHint,
    paragraphs,
    locked,
    summaryHint,
  };
}
