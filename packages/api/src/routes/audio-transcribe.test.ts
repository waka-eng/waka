/**
 * Hermetic unit tests for `POST /api/audio/transcribe`.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `transcribe` and `authMiddleware` stand
 * in for OpenRouter HTTP and Postgres sessions so no audio leaves the machine
 * and no DB is required. Body bounding, MIME checks, human-session enforcement,
 * in-flight throttling, allowance 429 mapping, and error isolation all run real.
 */
import type { MiddlewareHandler } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AUDIO_TRANSCRIPTION_MODEL,
  AudioTranscriptionError,
  LIVE_TRANSCRIPTION_TIMEOUT_MS,
  MAX_LIVE_TRANSCRIPTION_BYTES,
  type transcribeAudio,
} from '../lib/audio-transcription.js';
import type { AuthEnv } from '../lib/middleware.js';
import { TranscriptionAllowanceSpent } from '../lib/transcription-allowance.js';
import { createAudioTranscribeRoutes, resetAudioTranscribeLimiterForTests } from './audio-transcribe.js';

function fakeSession(overrides: { type?: 'human' | 'agent'; keyScoped?: boolean; accountId?: string } = {}): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    c.set('session', {
      account: { id: overrides.accountId ?? 'acct-1', email: 'person@example.test', emailVerified: true },
      profile: {
        id: 'prof-1',
        accountId: overrides.accountId ?? 'acct-1',
        type: overrides.type ?? 'human',
        name: 'Person',
        preferredLocale: 'en-US',
      },
      keyScoped: overrides.keyScoped ?? false,
      guest: false,
    } as unknown as AuthEnv['Variables']['session']);
    await next();
  };
}

function makeWavBytes(): Uint8Array {
  const bytes = Buffer.alloc(44 + 16000 * 2);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16000, 24);
  bytes.writeUInt32LE(32000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  return bytes;
}

afterEach(() => {
  resetAudioTranscribeLimiterForTests();
  vi.restoreAllMocks();
});

describe('POST /api/audio/transcribe', () => {
  it('refuses unauthenticated requests with 401', async () => {
    const routes = createAudioTranscribeRoutes();
    const res = await routes.request('/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: makeWavBytes(),
    });
    expect(res.status).toBe(401);
  });

  it('refuses agent sessions and key-scoped credentials with 403', async () => {
    const transcribe = vi.fn<typeof transcribeAudio>();
    for (const session of [fakeSession({ type: 'agent' }), fakeSession({ keyScoped: true })]) {
      const routes = createAudioTranscribeRoutes({
        authMiddleware: session,
        transcribe,
        reserve: () => async () => async () => undefined,
      });
      const res = await routes.request('/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: makeWavBytes(),
      });
      expect(res.status).toBe(403);
    }
    expect(transcribe).not.toHaveBeenCalled();
  });

  it('transcribes Korean and mixed Korean/English speech and sets private no-store headers', async () => {
    const reserve = vi.fn(() => async () => async () => undefined);
    const transcribe = vi.fn<typeof transcribeAudio>().mockResolvedValue({
      mimeType: 'audio/webm',
      durationSeconds: 4.2,
      durationIsUpperBound: true,
      audioHash: 'a'.repeat(64),
      model: AUDIO_TRANSCRIPTION_MODEL,
      transcript: '오늘 스누티 세션에서 들은 product intuition 얘기가 너무 좋았어.',
    });
    const routes = createAudioTranscribeRoutes({
      authMiddleware: fakeSession(),
      transcribe,
      reserve,
    });

    const audio = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]);
    const res = await routes.request('/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/webm;codecs=opus' },
      body: audio,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toEqual({
      transcript: '오늘 스누티 세션에서 들은 product intuition 얘기가 너무 좋았어.',
    });
    expect(reserve).toHaveBeenCalledWith('prof-1');
    expect(transcribe).toHaveBeenCalledOnce();
    const call = transcribe.mock.calls[0]![0];
    expect(call.contentType).toBe('audio/webm;codecs=opus');
    expect(call.timeoutMs).toBe(LIVE_TRANSCRIPTION_TIMEOUT_MS);
    expect(Buffer.from(call.bytes)).toEqual(Buffer.from(audio));
  });

  it('returns an empty transcript cleanly when no speech is heard', async () => {
    const transcribe = vi.fn<typeof transcribeAudio>().mockResolvedValue({
      mimeType: 'audio/wav',
      durationSeconds: 1,
      durationIsUpperBound: false,
      audioHash: 'b'.repeat(64),
      model: AUDIO_TRANSCRIPTION_MODEL,
      transcript: '',
    });
    const routes = createAudioTranscribeRoutes({
      authMiddleware: fakeSession(),
      transcribe,
      reserve: () => async () => async () => undefined,
    });
    const res = await routes.request('/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: makeWavBytes(),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ transcript: '' });
  });

  it('rejects non-audio, empty, and oversized bodies before calling transcription', async () => {
    const transcribe = vi.fn<typeof transcribeAudio>();
    const routes = createAudioTranscribeRoutes({
      authMiddleware: fakeSession(),
      transcribe,
      reserve: () => async () => async () => undefined,
    });

    const wrongType = await routes.request('/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(wrongType.status).toBe(400);
    expect(((await wrongType.json()) as { code: string }).code).toBe('audio_format_mismatch');

    const empty = await routes.request('/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/webm' },
      body: new Uint8Array(),
    });
    expect(empty.status).toBe(400);
    expect(((await empty.json()) as { code: string }).code).toBe('audio_empty');

    const tooBigHeader = await routes.request('/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/webm', 'Content-Length': String(MAX_LIVE_TRANSCRIPTION_BYTES + 1) },
      body: new Uint8Array([1, 2, 3]),
    });
    expect(tooBigHeader.status).toBe(413);
    expect(((await tooBigHeader.json()) as { code: string }).code).toBe('audio_too_large_to_transcribe');

    const tooBigStream = await routes.request('/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/webm' },
      body: new Uint8Array(MAX_LIVE_TRANSCRIPTION_BYTES + 1),
    });
    expect(tooBigStream.status).toBe(413);
    expect(((await tooBigStream.json()) as { code: string }).code).toBe('audio_too_large_to_transcribe');

    expect(transcribe).not.toHaveBeenCalled();
  });

  it('maps daily allowance exhaustion to 429 with Retry-After and retryAfter timestamp', async () => {
    const nowMs = Date.parse('2026-12-31T10:00:00.000Z');
    const until = new Date('2026-12-31T11:00:00.000Z');
    const transcribe = vi.fn<typeof transcribeAudio>().mockRejectedValue(new TranscriptionAllowanceSpent(until));
    const routes = createAudioTranscribeRoutes({
      authMiddleware: fakeSession(),
      transcribe,
      reserve: () => async () => async () => undefined,
      now: () => nowMs,
    });

    const res = await routes.request('/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: makeWavBytes(),
    });
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('3600');
    expect(await res.json()).toEqual({
      error: 'Daily voice transcription limit reached. Try again later.',
      code: 'audio_daily_limit',
      retryAfter: until.toISOString(),
    });
  });

  it('limits each account to one concurrent live transcription at a time', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const transcribe = vi.fn<typeof transcribeAudio>().mockImplementation(async () => {
      await gate;
      return {
        mimeType: 'audio/wav',
        durationSeconds: 1,
        durationIsUpperBound: false,
        audioHash: 'c'.repeat(64),
        model: AUDIO_TRANSCRIPTION_MODEL,
        transcript: '첫 번째',
      };
    });
    const routes = createAudioTranscribeRoutes({
      authMiddleware: fakeSession({ accountId: 'acct-busy' }),
      transcribe,
      reserve: () => async () => async () => undefined,
    });

    const first = routes.request('/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: makeWavBytes(),
    });
    await Promise.resolve();
    const second = await routes.request('/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: makeWavBytes(),
    });
    expect(second.status).toBe(429);
    expect(second.headers.get('retry-after')).toBe('2');
    expect(((await second.json()) as { code: string }).code).toBe('transcription_busy');

    release();
    const settled = await first;
    expect(settled.status).toBe(200);
    expect(await settled.json()).toEqual({ transcript: '첫 번째' });
  });

  it('classifies transcription errors without leaking upstream details', async () => {
    for (const [err, expectedStatus, expectedCode] of [
      [new AudioTranscriptionError('audio_format_mismatch', false), 400, 'audio_format_mismatch'],
      [new AudioTranscriptionError('audio_too_long', false), 413, 'audio_too_long'],
      [new AudioTranscriptionError('transcription_blocked', false), 422, 'transcription_blocked'],
      [new AudioTranscriptionError('transcription_http_429', true), 429, 'transcription_http_429'],
      [new AudioTranscriptionError('transcription_unconfigured', false), 503, 'transcription_unconfigured'],
      [new AudioTranscriptionError('transcription_timeout', true), 504, 'transcription_timeout'],
      [new AudioTranscriptionError('transcription_http_502', true), 502, 'transcription_http_502'],
      [new Error('secret upstream body with private words'), 502, 'transcription_failed'],
    ] as const) {
      const routes = createAudioTranscribeRoutes({
        authMiddleware: fakeSession(),
        transcribe: vi.fn<typeof transcribeAudio>().mockRejectedValue(err),
        reserve: () => async () => async () => undefined,
      });
      const res = await routes.request('/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: makeWavBytes(),
      });
      expect(res.status).toBe(expectedStatus);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe(expectedCode);
      expect(JSON.stringify(body)).not.toContain('secret upstream');
    }
  });
});
