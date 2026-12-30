import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BroadcastExtractionError,
  EXTRACT_MAX_BODY_BYTES,
  type BroadcastExtractionModelResult,
} from '../lib/broadcast-extraction.js';
import type { AuthEnv } from '../lib/middleware.js';
import { ModelDidNotAnswerError, type ModelProvider } from '../lib/model-provider.js';
import { ModelCeilingReached } from '../lib/model-spend-meter.js';
import { TIRO_API_ORIGIN, type TiroClientDeps } from '../lib/tiro-client.js';
import { createAdminCohortRoutes } from './admin-cohorts.js';
import { resetBroadcastExtractLimiterForTests } from './admin-broadcast-extract.js';

const ADMIN_SESSION = {
  account: { id: '11111111-1111-4111-8111-111111111111', email: 'team@waka.im', emailVerified: true },
  profile: { id: '22222222-2222-4222-8222-222222222222', type: 'human' as const, name: 'Admin' },
};

const VALID_TALK = [
  'Kim: Most students treat Silicon Valley like a museum they walk through once, then fly back home and forget what changed inside them.',
  'Kim: Build one small tool you actually use every Tuesday before raising a single dollar or writing a pitch deck.',
  'Kim: Six honest rejections teach more than forty polite compliments when you ship prototypes in 14 days.',
].join('\n\n');

const GOOD_MODEL_RESULT: BroadcastExtractionModelResult = {
  title: 'Building Small Sharp Tools',
  intro: 'Key lines from Kim.',
  cards: [
    {
      kind: 'text',
      body: 'Build one small tool you actually use every Tuesday before raising a single dollar.',
      secondaryText: null,
      attribution: 'Kim',
      url: null,
      at: 1,
      anchor: 'Build one small tool you actually use every Tuesday',
    },
  ],
};

function makeApp(options: {
  authed?: boolean;
  isAdmin?: boolean;
  hubOn?: boolean;
  cohortsOn?: boolean;
  provider?: ModelProvider;
  timeoutMs?: number;
  tiro?: TiroClientDeps;
} = {}) {
  const { authed = true, isAdmin = true, hubOn = true, cohortsOn = true, provider, timeoutMs, tiro } = options;
  const fakeDb = new Proxy(
    {},
    {
      get() {
        throw new Error('Extraction route must never touch the database');
      },
    },
  );
  const app = new Hono<AuthEnv>();
  app.route(
    '/api/admin/cohorts',
    createAdminCohortRoutes({
      getDatabase: () => fakeDb as never,
      authMiddleware: async (c, next) => {
        if (!authed) return c.json({ error: 'Unauthorized' }, 401);
        c.set('session', ADMIN_SESSION as never);
        await next();
      },
      hubAvailable: () => hubOn,
      cohortsOn: () => cohortsOn,
      adminAuthorization: async (c, next) => {
        if (!isAdmin) return c.json({ error: 'Forbidden' }, 403);
        await next();
      },
      extractProvider: provider,
      extractTimeoutMs: timeoutMs,
      extractTiro: tiro,
    }),
  );
  return app;
}

function postExtract(app: Hono<AuthEnv>, body: unknown, headers: Record<string, string> = {}) {
  return app.request('/api/admin/cohorts/broadcast/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const jsonOf = (res: Response) => res.json() as Promise<Record<string, unknown>>;

describe('POST /api/admin/cohorts/broadcast/extract', () => {
  beforeEach(() => {
    resetBroadcastExtractLimiterForTests();
  });

  it('enforces 401 auth, 404 flags, and 403 admin authorization before touching provider', async () => {
    const extractMock = vi.fn().mockResolvedValue(GOOD_MODEL_RESULT);
    const provider = { name: 'test', extractBroadcastCards: extractMock } as unknown as ModelProvider;

    const r401 = await postExtract(makeApp({ authed: false, provider }), { source: { kind: 'text', text: VALID_TALK } });
    expect(r401.status).toBe(401);

    const r404Hub = await postExtract(makeApp({ hubOn: false, provider }), { source: { kind: 'text', text: VALID_TALK } });
    expect(r404Hub.status).toBe(404);

    const r404Cohorts = await postExtract(makeApp({ cohortsOn: false, provider }), { source: { kind: 'text', text: VALID_TALK } });
    expect(r404Cohorts.status).toBe(404);

    const r403 = await postExtract(makeApp({ isAdmin: false, provider }), { source: { kind: 'text', text: VALID_TALK } });
    expect(r403.status).toBe(403);

    expect(extractMock).not.toHaveBeenCalled();
  });

  it('returns extracted cards with zero DB writes, no profileId in payload, and no-store cache header', async () => {
    const extractMock = vi.fn().mockResolvedValue(GOOD_MODEL_RESULT);
    const provider = { name: 'test', extractBroadcastCards: extractMock } as unknown as ModelProvider;
    const app = makeApp({ provider });

    const res = await postExtract(app, {
      source: { kind: 'text', text: VALID_TALK, fileName: 'talk.txt' },
      language: 'source',
      speaker: 'Kim',
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const json = (await res.json()) as Record<string, unknown>;
    expect(json).toEqual({
      title: 'Building Small Sharp Tools',
      intro: 'Key lines from Kim.',
      sourceKind: 'external',
      items: [
        {
          kind: 'text',
          body: 'Build one small tool you actually use every Tuesday before raising a single dollar.',
          secondaryText: null,
          attribution: 'Kim',
          url: null,
        },
      ],
      checks: [{ quote: 'Build one small tool you actually use every Tuesday before raising a single dollar or writing a pitch deck.', speaker: 'Kim', look: [] }],
      spare: [],
      leftOut: { notInTalk: 0, repeated: 0, unusable: 0 },
      locked: 0,
    });
    expect(JSON.stringify(json)).not.toContain('profileId');
  });

  it('maps 400 invalid JSON/schema, 413 oversized body, and 422 short/unreadable/nothing_found cleanly', async () => {
    const provider = {
      name: 'test',
      extractBroadcastCards: vi.fn().mockResolvedValue({ title: 'Empty', intro: null, cards: [] }),
    } as unknown as ModelProvider;
    const app = makeApp({ provider });

    const badJson = await postExtract(app, '{not json');
    expect(badJson.status).toBe(400);
    expect((await jsonOf(badJson)).code).toBe('invalid_request');

    const extraKey = await postExtract(app, { source: { kind: 'text', text: VALID_TALK }, bogus: true });
    expect(extraKey.status).toBe(400);

    const tooBigHeader = await postExtract(
      app,
      { source: { kind: 'text', text: VALID_TALK } },
      { 'Content-Length': String(EXTRACT_MAX_BODY_BYTES + 10) },
    );
    expect(tooBigHeader.status).toBe(413);
    expect((await jsonOf(tooBigHeader)).code).toBe('source_too_long');

    const tooShort = await postExtract(app, { source: { kind: 'text', text: 'Short text.' } });
    expect(tooShort.status).toBe(422);
    expect((await jsonOf(tooShort)).code).toBe('source_too_short');

    const badUnknownJson = await postExtract(app, {
      source: { kind: 'text', text: '{"hello":"world"}', fileName: 'unknown.json' },
    });
    expect(badUnknownJson.status).toBe(422);
    expect((await jsonOf(badUnknownJson)).code).toBe('source_unreadable');

    const nothingFound = await postExtract(app, { source: { kind: 'text', text: VALID_TALK } });
    expect(nothingFound.status).toBe(422);
    expect((await jsonOf(nothingFound)).code).toBe('nothing_found');
  });

  it('enforces in-flight exclusivity, releases lock on failure, enforces 6/10min rate limit with Retry-After, and maps ceiling/timeout/502', async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const extractMock = vi.fn().mockImplementationOnce(async () => {
      await firstGate;
      throw new ModelDidNotAnswerError('provider hiccup');
    });
    const provider = { name: 'test', extractBroadcastCards: extractMock } as unknown as ModelProvider;
    const app = makeApp({ provider });

    // Start first request -> stays in flight
    const p1 = postExtract(app, { source: { kind: 'text', text: VALID_TALK } });
    await Promise.resolve();
    await Promise.resolve();

    // Concurrent second request gets 429 extract_busy
    const busyRes = await postExtract(app, { source: { kind: 'text', text: VALID_TALK } });
    expect(busyRes.status).toBe(429);
    expect((await jsonOf(busyRes)).code).toBe('extract_busy');

    // First request fails with 502 and MUST release the in-flight lock
    releaseFirst();
    const res1 = await p1;
    expect(res1.status).toBe(502);
    expect((await jsonOf(res1)).code).toBe('model_unavailable');

    // Ceiling -> 429 monthly_limit
    extractMock.mockRejectedValueOnce(new ModelCeilingReached());
    const ceilingRes = await postExtract(app, { source: { kind: 'text', text: VALID_TALK } });
    expect(ceilingRes.status).toBe(429);
    expect((await jsonOf(ceilingRes)).code).toBe('monthly_limit');

    // Timeout -> 504 extract_timed_out
    extractMock.mockRejectedValueOnce(new BroadcastExtractionError('extract_timed_out', 'Timed out'));
    const timeoutRes = await postExtract(app, { source: { kind: 'text', text: VALID_TALK } });
    expect(timeoutRes.status).toBe(504);
    expect((await jsonOf(timeoutRes)).code).toBe('extract_timed_out');

    // Fill remaining 3 runs in the 6-per-10-min window, then 7th gets 429 extract_rate_limited + Retry-After
    extractMock.mockResolvedValue(GOOD_MODEL_RESULT);
    for (let i = 0; i < 3; i++) {
      const ok = await postExtract(app, { source: { kind: 'text', text: VALID_TALK } });
      expect(ok.status).toBe(200);
    }
    const limited = await postExtract(app, { source: { kind: 'text', text: VALID_TALK } });
    expect(limited.status).toBe(429);
    expect((await jsonOf(limited)).code).toBe('extract_rate_limited');
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('reports Tiro availability cleanly on /sources and serves /tiro/workspaces, /tiro/recordings, and kind:tiro extraction with zero DB writes', async () => {
    const VALID_TIRO_KEY = 'tiro_ws.secret_token_1234567890';
    const extractMock = vi.fn().mockResolvedValue(GOOD_MODEL_RESULT);
    const provider = { name: 'test', extractBroadcastCards: extractMock } as unknown as ModelProvider;

    // 1. Unconfigured -> /sources returns { tiro: false } and Tiro endpoints return 404 tiro_not_configured
    const unconfiguredApp = makeApp({ provider, tiro: { apiKey: '' } });
    const srcOff = await unconfiguredApp.request('/api/admin/cohorts/broadcast/sources');
    expect(srcOff.status).toBe(200);
    expect(await srcOff.json()).toEqual({ tiro: false });

    const wsOff = await unconfiguredApp.request('/api/admin/cohorts/broadcast/tiro/workspaces');
    expect(wsOff.status).toBe(404);
    expect((await jsonOf(wsOff)).code).toBe('tiro_not_configured');

    const recOff = await unconfiguredApp.request('/api/admin/cohorts/broadcast/tiro/recordings');
    expect(recOff.status).toBe(404);
    expect((await jsonOf(recOff)).code).toBe('tiro_not_configured');

    const extOff = await postExtract(unconfiguredApp, { source: { kind: 'tiro', id: 'note_01' } });
    expect(extOff.status).toBe(404);
    expect((await jsonOf(extOff)).code).toBe('tiro_not_configured');

    // 2. Configured with mock Tiro fetch
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === `${TIRO_API_ORIGIN}/v1/external/workspaces`) {
        return new Response(JSON.stringify({ content: [{ workspaceGuid: 'ws_1', name: 'SNUTI' }] }), { status: 200 });
      }
      if (url === `${TIRO_API_ORIGIN}/v1/external/workspaces/ws_1/notes?size=50`) {
        return new Response(
          JSON.stringify({
            content: [{ noteGuid: 'note_01', title: 'Opening Keynote', recordingDurationSeconds: 1800 }],
            nextCursor: null,
          }),
          { status: 200 },
        );
      }
      if (url === `${TIRO_API_ORIGIN}/v1/external/notes/note_01/paragraphs?size=1000`) {
        return new Response(
          JSON.stringify({
            content: [
              { paragraphUuid: 'p0', locked: true, transcript: { content: 'PRIVATE LOCKED PASSAGE' } },
              {
                paragraphUuid: 'p1',
                diarizedSegments: [{ speakerName: 'Kim', content: VALID_TALK }],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === `${TIRO_API_ORIGIN}/v1/external/notes/note_01/summaries`) {
        return new Response(JSON.stringify({ content: [{ summaryId: 's1' }] }), { status: 200 });
      }
      if (url === `${TIRO_API_ORIGIN}/v1/external/notes/note_01/summaries/s1?format=text/plain`) {
        return new Response('Summary hint: focus on small tools.', { status: 200 });
      }
      if (url.includes('note_missing')) {
        return new Response(JSON.stringify({ error: 'missing' }), { status: 404 });
      }
      if (url.includes('note_refused')) {
        return new Response(JSON.stringify({ error: 'bad key' }), { status: 401 });
      }
      return new Response(JSON.stringify({ error: 'down' }), { status: 503 });
    }) as unknown as typeof fetch;

    const app = makeApp({ provider, tiro: { apiKey: VALID_TIRO_KEY, fetchImpl } });

    const srcOn = await app.request('/api/admin/cohorts/broadcast/sources');
    expect(srcOn.status).toBe(200);
    expect(await srcOn.json()).toEqual({ tiro: true });

    const wsOn = await app.request('/api/admin/cohorts/broadcast/tiro/workspaces');
    expect(wsOn.status).toBe(200);
    expect(await wsOn.json()).toEqual({ workspaces: [{ id: 'ws_1', name: 'SNUTI' }] });

    const recOn = await app.request('/api/admin/cohorts/broadcast/tiro/recordings?workspace=ws_1');
    expect(recOn.status).toBe(200);
    expect(await recOn.json()).toEqual({
      workspaceId: 'ws_1',
      recordings: [{ id: 'note_01', title: 'Opening Keynote', recordedAt: null, seconds: 1800 }],
      nextCursor: null,
    });

    const extOk = await postExtract(app, {
      source: { kind: 'tiro', id: 'note_01', title: 'Opening Keynote' },
      language: 'source',
    });
    expect(extOk.status).toBe(200);
    const body = await jsonOf(extOk);
    expect(body.sourceKind).toBe('tiro');
    expect(body.locked).toBe(1);
    expect(extractMock).toHaveBeenCalledTimes(1);
    const modelArg = extractMock.mock.calls[0]![0] as { hint?: string | null; passages: Array<{ text: string }> };
    expect(modelArg.hint).toBe('Summary hint: focus on small tools.');
    expect(JSON.stringify(modelArg.passages)).not.toContain('PRIVATE LOCKED PASSAGE');

    // Error status mappings
    const notFound = await postExtract(app, { source: { kind: 'tiro', id: 'note_missing' } });
    expect(notFound.status).toBe(404);
    expect((await jsonOf(notFound)).code).toBe('tiro_not_found');

    const keyRefused = await postExtract(app, { source: { kind: 'tiro', id: 'note_refused' } });
    expect(keyRefused.status).toBe(502);
    expect((await jsonOf(keyRefused)).code).toBe('tiro_key_refused');

    const badId = await postExtract(app, { source: { kind: 'tiro', id: '../escape' } });
    expect(badId.status).toBe(400);
    expect((await jsonOf(badId)).code).toBe('invalid_request');

    // 3. Real process.env fallback when no tiro deps are injected (default runtime wiring)
    const prevKey = process.env.TIRO_API_KEY;
    try {
      process.env.TIRO_API_KEY = VALID_TIRO_KEY;
      const defaultApp = makeApp({ provider });
      const srcEnvOn = await defaultApp.request('/api/admin/cohorts/broadcast/sources');
      expect(srcEnvOn.status).toBe(200);
      expect(await srcEnvOn.json()).toEqual({ tiro: true });
    } finally {
      if (prevKey === undefined) delete process.env.TIRO_API_KEY;
      else process.env.TIRO_API_KEY = prevKey;
    }
  });
});
