import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';

import {
  createDefaultJsonBodyLimit,
  DEFAULT_JSON_BODY_LIMIT_BYTES,
  shouldApplyDefaultJsonBodyLimit,
} from '../lib/default-json-body-limit.js';
import type { AuthEnv } from '../lib/middleware.js';
import { createConversationRoutes } from './conversations.js';
import { createExperienceRoutes, MAX_EXPERIENCES_LIST } from './experiences.js';
import { listTopOfMindVersions } from './top-of-mind.js';

describe('default JSON body limit', () => {
  const app = new Hono();
  app.use('/api/*', createDefaultJsonBodyLimit(128));
  app.post('/api/items', async (c) => c.json({ ok: true, size: (await c.req.text()).length }));
  app.post('/api/admin/cohorts/broadcast/extract', async (c) => c.json({ ok: true, size: (await c.req.text()).length }));
  app.post('/api/groups/g1/moments/m1/recording/transcript', async (c) => c.json({ ok: true, size: (await c.req.text()).length }));
  app.post('/api/audio/transcribe', async (c) => c.json({ ok: true, size: (await c.req.arrayBuffer()).byteLength }));

  it('uses a 512 KiB default ceiling', () => {
    expect(DEFAULT_JSON_BODY_LIMIT_BYTES).toBe(512 * 1024);
  });

  it('matches body write/delete paths except binary/multipart and dedicated large-JSON limits', () => {
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/inspirations', 'application/json; charset=utf-8')).toBe(true);
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/inspirations', 'text/plain; charset=utf-8')).toBe(true);
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/inspirations', 'application/x-www-form-urlencoded')).toBe(true);
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/inspirations', undefined)).toBe(true);
    expect(shouldApplyDefaultJsonBodyLimit('GET', '/api/inspirations', 'application/json')).toBe(false);
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/audio/transcribe', 'audio/webm')).toBe(false);
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/upload', 'image/jpeg')).toBe(false);
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/upload', 'video/mp4')).toBe(false);
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/upload', 'multipart/form-data; boundary=abc')).toBe(false);
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/upload', 'application/octet-stream')).toBe(false);
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/admin/cohorts/broadcast/extract', 'application/json')).toBe(false);
    expect(shouldApplyDefaultJsonBodyLimit('POST', '/api/groups/123/moments/456/recording/transcript', 'application/json')).toBe(false);
  });

  it('rejects oversized JSON, text/plain, and missing Content-Type bodies with 413 while allowing small JSON and excluded routes', async () => {
    const okRes = await app.request('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'hello' }),
    });
    expect(okRes.status).toBe(200);

    const tooBig = await app.request('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'x'.repeat(200) }),
    });
    expect(tooBig.status).toBe(413);

    const tooBigText = await app.request('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ text: 'x'.repeat(200) }),
    });
    expect(tooBigText.status).toBe(413);

    const tooBigNoHeader = await app.request('/api/items', {
      method: 'POST',
      body: JSON.stringify({ text: 'x'.repeat(200) }),
    });
    expect(tooBigNoHeader.status).toBe(413);

    const bigExtract = await app.request('/api/admin/cohorts/broadcast/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'x'.repeat(200) }),
    });
    expect(bigExtract.status).toBe(200);

    const bigTranscript = await app.request('/api/groups/g1/moments/m1/recording/transcript', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'x'.repeat(200) }),
    });
    expect(bigTranscript.status).toBe(200);

    const binaryAudio = await app.request('/api/audio/transcribe', {
      method: 'POST',
      headers: { 'content-type': 'audio/webm' },
      body: new Uint8Array(256),
    });
    expect(binaryAudio.status).toBe(200);

    const binaryImage = await app.request('/api/audio/transcribe', {
      method: 'POST',
      headers: { 'content-type': 'image/jpeg' },
      body: new Uint8Array(256),
    });
    expect(binaryImage.status).toBe(200);
  });
});

describe('query bounds and SQL counting', () => {
  it('caps GET /api/experiences at MAX_EXPERIENCES_LIST', async () => {
    const limitSpy = vi.fn(async () => []);
    const fakeDb = {
      select: () => ({
        from: () => ({
          leftJoin: () => ({
            where: () => ({
              groupBy: () => ({
                orderBy: () => ({
                  limit: limitSpy,
                }),
              }),
            }),
          }),
        }),
      }),
    };
    const app = new Hono<AuthEnv>();
    app.route(
      '/api/experiences',
      createExperienceRoutes({
        getDatabase: () => fakeDb as never,
        authMiddleware: async (c, next) => {
          c.set('session', {
            account: { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test' },
            profile: { id: '22222222-2222-4222-8222-222222222222', type: 'human' },
            keyScoped: false,
            guest: false,
          } as never);
          await next();
        },
      }),
    );

    const res = await app.request('/api/experiences');
    expect(res.status).toBe(200);
    expect(limitSpy).toHaveBeenCalledWith(MAX_EXPERIENCES_LIST);
  });

  it('counts top_of_mind_entries in SQL via groupBy in listTopOfMindVersions', async () => {
    const createdAt = new Date('2027-01-01T00:00:00.000Z');
    const groupBySpy = vi.fn(async () => [
      { topOfMindId: 'art-1', entryCount: 4 },
    ]);
    let call = 0;
    const fakeDb = {
      select: () => {
        call += 1;
        if (call === 1) {
          return {
            from: () => ({
              where: () => ({
                orderBy: () => ({
                  limit: async () => [
                    { id: 'art-1', version: 2, status: 'live', reason: 'initial', replacedById: null, replacedAt: null, createdAt },
                    { id: 'art-2', version: 1, status: 'superseded', reason: 'initial', replacedById: 'art-1', replacedAt: createdAt, createdAt },
                  ],
                }),
              }),
            }),
          };
        }
        return {
          from: () => ({
            where: () => ({
              groupBy: groupBySpy,
            }),
          }),
        };
      },
    };

    const versions = await listTopOfMindVersions(fakeDb as never, { profileId: 'p-1', limit: 10 });
    expect(groupBySpy).toHaveBeenCalledTimes(1);
    expect(versions.map((v) => v.entryCount)).toEqual([4, 0]);
  });

  it('rate limits GET /api/conversations?q= per profile with 429 and Retry-After', async () => {
    let clock = 1_000_000;
    const emptyRows: unknown[] = [];
    const fakeDb = {
      $with: () => ({ as: (q: unknown) => q }),
      with: () => ({
        select: () => ({
          from: () => ({
            innerJoin: () => ({
              where: () => ({
                orderBy: () => ({
                  limit: async () => emptyRows,
                }),
              }),
            }),
          }),
        }),
      }),
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => ({
              limit: async () => emptyRows,
            }),
          }),
          groupBy: () => ({
            having: () => ({}),
          }),
        }),
      }),
    };
    const app = new Hono<AuthEnv>();
    app.route(
      '/api/conversations',
      createConversationRoutes({
        getDatabase: () => fakeDb as never,
        searchRateLimit: { max: 2, windowMs: 60_000, now: () => clock },
        authMiddleware: async (c, next) => {
          c.set('session', {
            account: { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test' },
            profile: { id: '22222222-2222-4222-8222-222222222222', type: 'human' },
            keyScoped: false,
            guest: false,
          } as never);
          await next();
        },
      }),
    );

    expect((await app.request('/api/conversations?q=alpha')).status).toBe(200);
    expect((await app.request('/api/conversations?q=beta')).status).toBe(200);
    const blocked = await app.request('/api/conversations?q=gamma');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    // Non-search listings are unaffected by the search limiter.
    expect((await app.request('/api/conversations')).status).toBe(200);

    clock += 60_001;
    expect((await app.request('/api/conversations?q=gamma')).status).toBe(200);
  });
});
