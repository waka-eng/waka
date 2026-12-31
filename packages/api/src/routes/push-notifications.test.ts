/**
 * Unit tests for `/api/devices/push` and `/api/admin/push` routes and helpers.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the auth middleware (hand-crafted session),
 * the database handle (in-memory query stub for route-contract verification), and
 * the push transport (`PushSender` fake). Every Zod validator, quiet-hours calculation,
 * deep-link allowlist and middleware gate is real code. Who is told, what is counted and what is
 * forgotten is held over the real database in `lib/push-hold-back.db.test.ts`.
 */
import type { MiddlewareHandler } from 'hono';
import { describe, expect, it, vi } from 'vitest';

import {
  isDeviceInQuietHours,
  isValidPushDeepLinkPath,
} from '../lib/push-notifications.js';
import type { PushSender } from '../lib/push-sender.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createAdminPushRoutes } from './admin-push.js';
import { createPushDeviceRoutes } from './push-devices.js';

const PROFILE_ID = '11111111-1111-4111-8111-111111111111';
const SESSION_ID = '22222222-2222-4222-8222-222222222222';
const GROUP_ID = '33333333-3333-4333-8333-333333333333';
const MOMENT_ID = '44444444-4444-4444-8444-444444444444';
const INSTALL_ID = '55555555-5555-4555-8555-555555555555';
const REQUEST_ID = '77777777-7777-4777-8777-777777777777';

function makeSession(overrides: Partial<AuthenticatedSession> = {}): AuthenticatedSession {
  return {
    sessionId: SESSION_ID,
    account: { id: PROFILE_ID, email: 'team@waka.im', emailVerified: true },
    profile: { id: PROFILE_ID, accountId: PROFILE_ID, type: 'human', name: 'Admin', preferredLocale: 'ko-KR' },
    ...overrides,
  };
}

function authWith(session: AuthenticatedSession): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    c.set('session', session);
    await next();
  };
}

describe('deep-link allowlist & quiet hours', () => {
  it('allows only verified internal WAKA app paths and rejects external/admin/injection URLs', () => {
    for (const ok of [
      '/',
      '/?open=saves',
      '/lists/waiting',
      `/lists/${GROUP_ID}`,
      '/together',
      `/together/c/${GROUP_ID}`,
      `/together/c/${GROUP_ID}/t/${MOMENT_ID}`,
      `/together/c/${GROUP_ID}/people`,
      `/together/c/${GROUP_ID}/week`,
      '/week',
      '/days',
    ]) {
      expect(isValidPushDeepLinkPath(ok), ok).toBe(true);
    }

    for (const bad of [
      '',
      'https://evil.example',
      '//evil.example/together',
      '/admin',
      '/admin/push',
      '/?open=saves&evil=1',
      '/together/c/not-a-uuid',
      '/lists/waiting\nX-Inject: 1',
      '/../etc/passwd',
    ]) {
      expect(isValidPushDeepLinkPath(bad), bad).toBe(false);
    }
  });

  it('detects 22:00-09:00 local quiet hours across UTC midnight wraparound', () => {
    // Seoul (UTC+9): 22:00 KST = 13:00 UTC (minute 780). Quiet window is 13:00..23:59 UTC.
    expect(isDeviceInQuietHours(780, new Date('2027-01-05T13:00:00Z'))).toBe(true); // 22:00 KST
    expect(isDeviceInQuietHours(780, new Date('2027-01-05T23:59:00Z'))).toBe(true); // 08:59 KST
    expect(isDeviceInQuietHours(780, new Date('2027-01-06T00:00:00Z'))).toBe(false); // 09:00 KST
    expect(isDeviceInQuietHours(780, new Date('2027-01-05T05:00:00Z'))).toBe(false); // 14:00 KST
    // San Francisco (UTC-8): 22:00 PST = 06:00 UTC (minute 360). Quiet window is 06:00..16:59 UTC.
    expect(isDeviceInQuietHours(360, new Date('2027-01-05T06:30:00Z'))).toBe(true);
    expect(isDeviceInQuietHours(360, new Date('2027-01-05T17:00:00Z'))).toBe(false);
    // An hour nobody knows, or that is none: night.
    for (const unknown of [null, -1, 1440, 7.5]) expect(isDeviceInQuietHours(unknown, new Date('2027-01-05T03:00:00Z'))).toBe(true);
  });
});

describe('/api/devices/push routes', () => {
  it('refuses guests and agents before touching the database', async () => {
    const getDb = vi.fn(() => {
      throw new Error('DB should not be touched');
    });
    for (const s of [
      makeSession({ guest: true }),
      makeSession({ profile: { id: PROFILE_ID, accountId: PROFILE_ID, type: 'agent', name: 'A', preferredLocale: 'en-US' } }),
    ]) {
      const app = createPushDeviceRoutes({ getDatabase: getDb as never, authMiddleware: authWith(s) });
      const res = await app.request('/push', { method: 'GET' });
      expect(res.status).toBe(403);
    }
    expect(getDb).not.toHaveBeenCalled();
  });

  it('validates PUT and DELETE payloads and persists registration cleanly', async () => {
    const txDeleteWhere = vi.fn().mockResolvedValue(undefined);
    const txInsertOnConflict = vi.fn().mockResolvedValue(undefined);
    const dbDeleteWhere = vi.fn().mockResolvedValue(undefined);
    const fakeDb = {
      transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) =>
        fn({
          delete: () => ({ where: txDeleteWhere }),
          insert: () => ({ values: () => ({ onConflictDoUpdate: txInsertOnConflict }) }),
        }),
      ),
      delete: () => ({ where: dbDeleteWhere }),
    };

    const app = createPushDeviceRoutes({
      getDatabase: (() => fakeDb) as never,
      authMiddleware: authWith(makeSession()),
    });

    const badRes = await app.request('/push', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ installation: 'not-uuid', platform: 'ios', token: 'short' }),
    });
    expect(badRes.status).toBe(400);

    const putRes = await app.request('/push', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        installation: INSTALL_ID,
        platform: 'ios',
        token: 'a'.repeat(64),
        night: 780,
      }),
    });
    expect(putRes.status).toBe(200);
    expect(txDeleteWhere).toHaveBeenCalledTimes(1);
    expect(txInsertOnConflict).toHaveBeenCalledTimes(1);

    const delRes = await app.request('/push', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ installation: INSTALL_ID }),
    });
    expect(delRes.status).toBe(200);
    expect(dbDeleteWhere).toHaveBeenCalledTimes(1);
  });
});

describe('/api/admin/push routes', () => {
  it('returns 404 when admin hub is disabled and 403 for non-admin', async () => {
    const getDb = vi.fn(() => {
      throw new Error('DB should not be touched');
    });
    const offApp = createAdminPushRoutes({
      getDatabase: getDb as never,
      authMiddleware: authWith(makeSession()),
      hubAvailable: () => false,
    });
    expect((await offApp.request('/')).status).toBe(404);

    vi.stubEnv('WAKA_ADMIN_EMAILS', 'team@waka.im');
    try {
      const nonAdminApp = createAdminPushRoutes({
        getDatabase: getDb as never,
        authMiddleware: authWith(makeSession({ account: { id: PROFILE_ID, email: 'student@snu.ac.kr', emailVerified: true } })),
        hubAvailable: () => true,
      });
      expect((await nonAdminApp.request('/')).status).toBe(403);
    } finally {
      vi.unstubAllEnvs();
    }
    expect(getDb).not.toHaveBeenCalled();
  });

  it('rejects invalid deep-link paths on POST /send with 400 before touching DB', async () => {
    const getDb = vi.fn(() => {
      throw new Error('DB should not be touched');
    });
    const app = createAdminPushRoutes({
      getDatabase: getDb as never,
      authMiddleware: authWith(makeSession()),
      hubAvailable: () => true,
      cohortsOn: () => true,
      adminAuthorization: async (_c, next) => {
        await next();
      },
    });
    const res = await app.request('/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: REQUEST_ID,
        audience: 'all',
        title: 'Hello',
        body: 'Tap here',
        deepLinkPath: 'https://evil.example',
      }),
    });
    expect(res.status).toBe(400);
    expect(getDb).not.toHaveBeenCalled();
  });

  it('has no way to turn the night off', async () => {
    const getDb = vi.fn(() => {
      throw new Error('DB should not be touched');
    });
    const app = createAdminPushRoutes({
      getDatabase: getDb as never,
      authMiddleware: authWith(makeSession()),
      hubAvailable: () => true,
      cohortsOn: () => true,
      adminAuthorization: async (_c, next) => {
        await next();
      },
    });
    for (const [where, body] of [
      ['/preview', { audience: 'all', respectQuietHours: false }],
      ['/send', { requestId: REQUEST_ID, audience: 'all', title: 'Hello', body: 'Tap here', respectQuietHours: false }],
    ] as const) {
      const res = await app.request(where, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      expect(res.status, where).toBe(400);
    }
    expect(getDb).not.toHaveBeenCalled();
  });

  it('returns 503 without inserting an audit row when delivery credentials are unconfigured', async () => {
    const insertSpy = vi.fn();
    let selectCall = 0;
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => {
            selectCall += 1;
            if (selectCall === 1) return { limit: () => Promise.resolve([]) };
            return Promise.resolve([{ id: GROUP_ID }]);
          },
        }),
      }),
      execute: vi.fn().mockResolvedValue(
        ['a', 'b', 'c', 'd', 'e'].map((one) => ({ installationId: one, profileId: one, platform: 'ios', token: `ios-ok-token-${one}`, nightFrom: null, among: GROUP_ID })),
      ),
      insert: insertSpy,
    };

    const sender: PushSender = {
      status: () => ({
        ios: { configured: false, sandbox: false, bundleId: 'im.waka.app' },
        android: { configured: false },
      }),
      sendBatch: vi.fn(),
    };

    const app = createAdminPushRoutes({
      getDatabase: (() => fakeDb) as never,
      authMiddleware: authWith(makeSession()),
      hubAvailable: () => true,
      cohortsOn: () => true,
      adminAuthorization: async (_c, next) => {
        await next();
      },
      sender,
    });

    const res = await app.request('/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: REQUEST_ID,
        audience: 'all',
        title: 'Test',
        body: 'Body',
      }),
    });

    expect(res.status).toBe(503);
    const json = (await res.json()) as { code: string; unconfiguredPlatforms: string[] };
    expect(json.code).toBe('platform_unconfigured');
    expect(json.unconfiguredPlatforms).toEqual(['ios']);
    expect(insertSpy).not.toHaveBeenCalled();
    expect(sender.sendBatch).not.toHaveBeenCalled();
  });

  it('POST /test-self delivers only to admin own devices without writing audit rows', async () => {
    const insertSpy = vi.fn();
    const fakeDb = {
      execute: vi.fn().mockResolvedValue([
        { installationId: INSTALL_ID, profileId: PROFILE_ID, platform: 'ios', token: 'my-iphone-token-1234', nightFrom: null },
      ]),
      insert: insertSpy,
    };
    const sender: PushSender = {
      status: () => ({
        ios: { configured: true, sandbox: true, bundleId: 'im.waka.app.dev' },
        android: { configured: false },
      }),
      sendBatch: vi.fn<PushSender['sendBatch']>(async (messages) =>
        messages.map((m) => ({ token: m.token, platform: m.platform, outcome: 'sent' as const })),
      ),
    };

    const app = createAdminPushRoutes({
      getDatabase: (() => fakeDb) as never,
      authMiddleware: authWith(makeSession()),
      hubAvailable: () => true,
      adminAuthorization: async (_c, next) => {
        await next();
      },
      sender,
    });

    const res = await app.request('/test-self', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      targetedDevices: 1,
      deliveredDevices: 1,
      failedDevices: 0,
      prunedDevices: 0,
    });
    expect(insertSpy).not.toHaveBeenCalled();
  });
});
