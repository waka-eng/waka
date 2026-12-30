/**
 * `/api/admin/cohorts/broadcast/*` — Verified-admin-only synchronous broadcast
 * card extraction routes.
 *
 * Mounted inside `createAdminCohortRoutes` AFTER `no-store`, `requireAuth`,
 * `humanSessionsOnly`, `WAKA_ADMIN_HUB=1`, `cohortsAvailable()`,
 * `requireAdminUser`, and `readLedger`. Kept in its own small module so
 * `model-spend-stays-on-the-queue.test.ts` can acknowledge ONLY this file
 * without blinding the spend guard on the rest of `admin-cohorts.ts`.
 *
 * Never writes to the database, never persists raw transcripts, and never
 * returns another person's `profileId`.
 */
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import {
  BroadcastExtractionError,
  EXTRACT_MAX_BODY_BYTES,
  EXTRACT_MODEL_TIMEOUT_MS,
  extractBroadcastCards,
  normalizeSource,
} from '../lib/broadcast-extraction.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { ModelProvider } from '../lib/model-provider.js';

const EXTRACT_WINDOW_MS = 10 * 60 * 1000;
const EXTRACT_MAX_PER_WINDOW = 6;

const extractTextSourceSchema = z
  .object({
    kind: z.literal('text'),
    text: z.string(),
    fileName: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const broadcastExtractRequestSchema = z
  .object({
    source: extractTextSourceSchema,
    language: z.enum(['source', 'ko', 'en', 'en_ko']).default('source'),
    speaker: z.string().trim().max(120).nullable().optional(),
  })
  .strict();

export interface AdminBroadcastExtractDependencies {
  provider?: ModelProvider;
  timeoutMs?: number;
  now?: () => number;
}

const inFlightAccounts = new Set<string>();
const accountRuns = new Map<string, number[]>();

export function resetBroadcastExtractLimiterForTests(): void {
  inFlightAccounts.clear();
  accountRuns.clear();
}

function checkAndReserveRateLimit(accountId: string, nowMs: number): { ok: true } | { ok: false; code: 'extract_busy' | 'extract_rate_limited'; retryAfterSec?: number } {
  if (inFlightAccounts.has(accountId)) {
    return { ok: false, code: 'extract_busy' };
  }
  const cutoff = nowMs - EXTRACT_WINDOW_MS;
  const recent = (accountRuns.get(accountId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= EXTRACT_MAX_PER_WINDOW) {
    accountRuns.set(accountId, recent);
    const oldest = recent[0]!;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + EXTRACT_WINDOW_MS - nowMs) / 1000));
    return { ok: false, code: 'extract_rate_limited', retryAfterSec };
  }
  inFlightAccounts.add(accountId);
  return { ok: true };
}

function recordRateLimitRun(accountId: string, nowMs: number): void {
  const cutoff = nowMs - EXTRACT_WINDOW_MS;
  const recent = (accountRuns.get(accountId) ?? []).filter((ts) => ts > cutoff);
  recent.push(nowMs);
  accountRuns.set(accountId, recent);
}

async function readBoundedJson(c: Context): Promise<{ ok: true; data: unknown } | { ok: false; status: 400 | 413; code: 'invalid_request' | 'source_too_long' }> {
  const contentLength = Number.parseInt(c.req.header('content-length') ?? '', 10);
  if (Number.isFinite(contentLength) && contentLength > EXTRACT_MAX_BODY_BYTES) {
    return { ok: false, status: 413, code: 'source_too_long' };
  }
  let rawText: string;
  try {
    rawText = await c.req.text();
  } catch {
    return { ok: false, status: 400, code: 'invalid_request' };
  }
  if (Buffer.byteLength(rawText, 'utf8') > EXTRACT_MAX_BODY_BYTES) {
    return { ok: false, status: 413, code: 'source_too_long' };
  }
  try {
    return { ok: true, data: JSON.parse(rawText) };
  } catch {
    return { ok: false, status: 400, code: 'invalid_request' };
  }
}

function statusForExtractionError(code: BroadcastExtractionError['code']): 413 | 422 | 429 | 502 | 504 {
  switch (code) {
    case 'source_too_long':
      return 413;
    case 'source_too_short':
    case 'source_unreadable':
    case 'nothing_found':
      return 422;
    case 'monthly_limit':
      return 429;
    case 'extract_timed_out':
      return 504;
    case 'model_unavailable':
      return 502;
  }
}

export function createAdminBroadcastExtractRoutes(deps: AdminBroadcastExtractDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const now = deps.now ?? (() => Date.now());

  routes.post('/extract', async (c) => {
    const raw = await readBoundedJson(c);
    if (!raw.ok) {
      return c.json(
        { error: raw.status === 413 ? 'Source is too long' : 'Invalid extraction request', code: raw.code },
        raw.status,
      );
    }

    const parsed = broadcastExtractRequestSchema.safeParse(raw.data);
    if (!parsed.success) {
      return c.json({ error: 'Invalid extraction request', code: 'invalid_request' }, 400);
    }

    const { source, language, speaker } = parsed.data;
    let normalized;
    try {
      normalized = normalizeSource(source.text, source.fileName);
    } catch (error) {
      if (error instanceof BroadcastExtractionError) {
        return c.json({ error: error.message, code: error.code }, statusForExtractionError(error.code));
      }
      return c.json({ error: 'Source could not be read', code: 'source_unreadable' }, 422);
    }

    const accountId = c.get('session').account.id;
    const nowMs = now();
    const slot = checkAndReserveRateLimit(accountId, nowMs);
    if (!slot.ok) {
      if (slot.retryAfterSec) c.header('Retry-After', String(slot.retryAfterSec));
      return c.json(
        {
          error:
            slot.code === 'extract_busy'
              ? 'An extraction is already running. Wait for it to finish.'
              : 'Too many extractions in a short window. Try again soon.',
          code: slot.code,
        },
        429,
      );
    }

    recordRateLimitRun(accountId, nowMs);

    try {
      const result = await extractBroadcastCards(
        {
          passages: normalized.passages,
          detected: normalized.detected,
          language,
          speaker: speaker ?? null,
          titleHint: normalized.titleHint,
        },
        {
          signal: c.req.raw.signal,
          provider: deps.provider,
          timeoutMs: deps.timeoutMs ?? EXTRACT_MODEL_TIMEOUT_MS,
        },
      );
      return c.json(result, 200);
    } catch (error) {
      if (error instanceof BroadcastExtractionError) {
        return c.json({ error: error.message, code: error.code }, statusForExtractionError(error.code));
      }
      return c.json({ error: 'Card extraction failed', code: 'model_unavailable' }, 502);
    } finally {
      inFlightAccounts.delete(accountId);
    }
  });

  return routes;
}
