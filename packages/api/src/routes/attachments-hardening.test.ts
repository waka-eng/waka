/**
 * Hermetic unit tests for attachment URL scheme hardening and preview-image
 * proxy throttling.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDatabase`, `authMiddleware`, and
 * `previewImage` stand in for Postgres and remote image origins so schema
 * validation and per-account concurrency/rate limiting run without a DB or
 * outbound network.
 */
import type { MiddlewareHandler } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AuthEnv } from '../lib/middleware.js';
import { createAttachmentRoutes, resetPreviewImageLimiterForTests } from './attachments.js';

const ACCOUNT_ID = '00000000-0000-4000-8000-000000000001';
const PROFILE_ID = '00000000-0000-4000-8000-000000000002';
const INSPIRATION_ID = '00000000-0000-4000-8000-000000000003';
const ATTACHMENT_ID = '00000000-0000-4000-8000-000000000004';

function fakeAuth(accountId = ACCOUNT_ID): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    c.set('session', {
      sessionId: '00000000-0000-4000-8000-000000000099',
      account: { id: accountId, email: 'reader@example.test', emailVerified: true },
      profile: {
        id: PROFILE_ID,
        accountId,
        type: 'human',
        name: 'Reader',
        preferredLocale: 'en-US',
      },
      keyScoped: false,
      guest: false,
    } as unknown as AuthEnv['Variables']['session']);
    await next();
  };
}

function fakePreviewDb() {
  return {
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: () => ({
            limit: async () => [
              {
                row: {
                  id: ATTACHMENT_ID,
                  profileId: PROFILE_ID,
                  inspirationId: INSPIRATION_ID,
                  type: 'link',
                  previewImageUrl: 'https://images.example.test/thumb.png',
                },
                accountId: ACCOUNT_ID,
                type: 'human',
              },
            ],
          }),
        }),
      }),
    }),
  } as never;
}

afterEach(() => {
  resetPreviewImageLimiterForTests();
  vi.restoreAllMocks();
});

describe('attachment route hardening', () => {
  it('refuses non-http(s) URLs in POST /attachments for both link and remote image types', async () => {
    const dbSpy = vi.fn();
    const routes = createAttachmentRoutes({
      authMiddleware: fakeAuth(),
      getDatabase: () => ({ select: dbSpy }) as never,
    });

    for (const type of ['link', 'image'] as const) {
      for (const badUrl of ['javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'ftp://example.test/a']) {
        const res = await routes.request('/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ inspirationId: INSPIRATION_ID, type, url: badUrl }),
        });
        expect(res.status, `${type} ${badUrl}`).toBe(400);
      }
    }
    expect(dbSpy).not.toHaveBeenCalled();
  });

  it('caps concurrent and per-minute preview-image proxy fetches per account', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const previewImage = vi.fn(async () => {
      await gate;
      return { bytes: new Uint8Array([1, 2, 3]), contentType: 'image/png' };
    });
    const routes = createAttachmentRoutes({
      authMiddleware: fakeAuth(),
      getDatabase: fakePreviewDb,
      previewImage,
    });

    const inflight = [
      routes.request(`/${ATTACHMENT_ID}/preview-image`),
      routes.request(`/${ATTACHMENT_ID}/preview-image`),
      routes.request(`/${ATTACHMENT_ID}/preview-image`),
    ];
    await Promise.resolve();
    await Promise.resolve();

    // 4th concurrent fetch from the same account is rejected with 429.
    const fourth = await routes.request(`/${ATTACHMENT_ID}/preview-image`);
    expect(fourth.status).toBe(429);
    expect(fourth.headers.get('retry-after')).toBe('2');

    release();
    const settled = await Promise.all(inflight);
    for (const res of settled) expect(res.status).toBe(200);

    // Rapid sequential requests hit the 30/min ceiling cleanly.
    const fastRoutes = createAttachmentRoutes({
      authMiddleware: fakeAuth(),
      getDatabase: fakePreviewDb,
      previewImage: async () => ({ bytes: new Uint8Array([1, 2, 3]), contentType: 'image/png' }),
    });
    for (let i = 0; i < 27; i += 1) {
      const ok = await fastRoutes.request(`/${ATTACHMENT_ID}/preview-image`);
      expect(ok.status).toBe(200);
    }
    const limited = await fastRoutes.request(`/${ATTACHMENT_ID}/preview-image`);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
  });
});
