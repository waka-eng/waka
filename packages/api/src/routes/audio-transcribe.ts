/**
 * `/api/audio/transcribe` — Synchronous live voice-to-text via Gemini 3.5 Transcribe.
 *
 * Browser `SpeechRecognition` locks to one UI locale (`en-US` vs `ko-KR`) and
 * cannot auto-detect Korean or mixed Korean/English speech when the UI is in
 * English. This route lets a signed-in human session send a short recorded clip
 * directly to the pinned Google AI Studio `google/gemini-3.5-transcribe` adapter
 * so live dictation works identically across Chrome, Safari, iOS, Android, and
 * Firefox without a language toggle.
 *
 * Guardrails (also recorded in `model-spend-stays-on-the-queue.test.ts`):
 *   - `requireAuth` + `humanSessionsOnly` (no guests, agent keys, or keeper keys).
 *   - Raw binary `audio/*` body bounded at `MAX_LIVE_TRANSCRIPTION_BYTES` (4 MiB).
 *   - Atomic Postgres daily duration reservation (`reserveTranscription`: 1 hour / 24h).
 *   - One in-flight live transcription per account.
 *   - Ephemeral: audio bytes and transcripts are never written to S3, DB, or logs.
 */
import { Hono, type MiddlewareHandler } from 'hono';

import {
  AudioTranscriptionError,
  LIVE_TRANSCRIPTION_TIMEOUT_MS,
  MAX_LIVE_TRANSCRIPTION_BYTES,
  transcribeAudio,
  type ReserveTranscription,
} from '../lib/audio-transcription.js';
import { AI_NOT_AGREED, aiSwitch, mayGoToAi } from '../lib/ai-answer.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import { reserveTranscription, TranscriptionAllowanceSpent } from '../lib/transcription-allowance.js';

export interface AudioTranscribeRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  transcribe?: typeof transcribeAudio;
  reserve?: (profileId: string) => ReserveTranscription;
  now?: () => number;
}

const inFlightAccounts = new Set<string>();

export function resetAudioTranscribeLimiterForTests(): void {
  inFlightAccounts.clear();
}

async function readBoundedAudioBody(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; status: 400 | 413; code: string; error: string }> {
  const declaredLength = Number.parseInt(request.headers.get('content-length') ?? '', 10);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, status: 413, code: 'audio_too_large_to_transcribe', error: 'Recording is too large to transcribe' };
  }

  if (request.body && typeof request.body.getReader === 'function') {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.byteLength) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return { ok: false, status: 413, code: 'audio_too_large_to_transcribe', error: 'Recording is too large to transcribe' };
        }
        chunks.push(value);
      }
    } catch {
      return { ok: false, status: 400, code: 'audio_unreadable', error: 'Recording could not be read' };
    }
    if (total === 0) {
      return { ok: false, status: 400, code: 'audio_empty', error: 'Recording is empty' };
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, bytes: merged };
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await request.arrayBuffer();
  } catch {
    return { ok: false, status: 400, code: 'audio_unreadable', error: 'Recording could not be read' };
  }
  if (buffer.byteLength === 0) {
    return { ok: false, status: 400, code: 'audio_empty', error: 'Recording is empty' };
  }
  if (buffer.byteLength > maxBytes) {
    return { ok: false, status: 413, code: 'audio_too_large_to_transcribe', error: 'Recording is too large to transcribe' };
  }
  return { ok: true, bytes: new Uint8Array(buffer) };
}

function classifyTranscriptionError(code: string): { status: 400 | 413 | 422 | 429 | 502 | 503 | 504; error: string } {
  switch (code) {
    case 'audio_empty':
      return { status: 400, error: 'Recording is empty' };
    case 'audio_format_mismatch':
      return { status: 400, error: 'Unsupported recording format' };
    case 'audio_unreadable':
    case 'audio_duration_unknown':
      return { status: 400, error: 'Recording could not be read' };
    case 'audio_too_large_to_transcribe':
      return { status: 413, error: 'Recording is too large to transcribe' };
    case 'audio_too_long':
      return { status: 413, error: 'Recording is too long to transcribe' };
    case 'transcription_blocked':
      return { status: 422, error: 'Recording could not be transcribed' };
    case 'transcription_http_429':
      return { status: 429, error: 'Transcription is busy. Try again shortly.' };
    case 'transcription_unconfigured':
    case 'transcription_provider_invalid':
      return { status: 503, error: 'Transcription is unavailable right now' };
    case 'transcription_timeout':
      return { status: 504, error: 'Transcription timed out. Try again.' };
    default:
      return { status: 502, error: 'Could not transcribe recording' };
  }
}

export function createAudioTranscribeRoutes(deps: AudioTranscribeRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const now = deps.now ?? (() => Date.now());

  routes.use('*', deps.authMiddleware ?? requireAuth, humanSessionsOnly);

  routes.post('/transcribe', async (c) => {
    c.header('Cache-Control', 'private, no-store');

    const contentType = c.req.header('content-type')?.trim() ?? '';
    if (!contentType.toLowerCase().startsWith('audio/')) {
      return c.json({ error: 'Unsupported recording format', code: 'audio_format_mismatch' }, 400);
    }

    const read = await readBoundedAudioBody(c.req.raw, MAX_LIVE_TRANSCRIPTION_BYTES);
    if (!read.ok) {
      return c.json({ error: read.error, code: read.code }, read.status);
    }

    const session = c.get('session');
    const accountId = session.account.id;
    if (inFlightAccounts.has(accountId)) {
      c.header('Retry-After', '2');
      return c.json({ error: 'A voice transcription is already running.', code: 'transcription_busy' }, 429);
    }

    /* Before a minute of theirs is counted. The road to AI asks again as it leaves (`lib/ai-answer.ts`). */
    if (aiSwitch() !== 'off' && !await mayGoToAi(getDatabase(), session.profile.id)) return c.json({ error: 'Not sent: they have not said it may go to AI', code: AI_NOT_AGREED }, 403);

    inFlightAccounts.add(accountId);
    try {
      const reserve = deps.reserve
        ? deps.reserve(session.profile.id)
        : reserveTranscription(getDatabase(), session.profile.id);
      const result = await (deps.transcribe ?? transcribeAudio)({
        bytes: read.bytes,
        contentType,
        signal: c.req.raw.signal,
        reserve,
        timeoutMs: LIVE_TRANSCRIPTION_TIMEOUT_MS,
      });
      return c.json({ transcript: result.transcript }, 200);
    } catch (error) {
      if (error instanceof TranscriptionAllowanceSpent) {
        const retryAfterSeconds = Math.max(1, Math.ceil((error.heldUntil.getTime() - now()) / 1000));
        c.header('Retry-After', String(retryAfterSeconds));
        return c.json(
          {
            error: 'Daily voice transcription limit reached. Try again later.',
            code: 'audio_daily_limit',
            retryAfter: error.heldUntil.toISOString(),
          },
          429,
        );
      }
      if (error instanceof AudioTranscriptionError) {
        if (error.code === 'transcription_canceled') {
          return c.json({ error: 'Transcription canceled', code: error.code }, 400);
        }
        const mapped = classifyTranscriptionError(error.code);
        return c.json({ error: mapped.error, code: error.code }, mapped.status);
      }
      return c.json({ error: 'Could not transcribe recording', code: 'transcription_failed' }, 502);
    } finally {
      inFlightAccounts.delete(accountId);
    }
  });

  return routes;
}
