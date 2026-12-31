/**
 * `/api/admin/push` — Admin push notification studio and delivery log.
 *
 * Middleware order is strict:
 *   1. `Cache-Control: private, no-store`
 *   2. `requireAuth` (401 before any flag check)
 *   3. `humanSessionsOnly` (403 for agent profiles, keeper keys, and guests)
 *   4. `WAKA_ADMIN_HUB=1` (404 when switched off; independent of `WAKA_COHORTS`)
 *   5. `requireAdminUser` (403 unless account email is verified & allowlisted)
 *
 * Privacy invariants:
 * - Never returns individual recipient names, emails, profile IDs, or raw tokens.
 * - Audit rows store aggregate counts only.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import type { z } from 'zod';

import { requireAdminUser } from '../lib/admin-auth.js';
import { adminHubAvailable } from '../lib/broadcast-lists.js';
import { cohortsAvailable } from '../lib/cohorts.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import {
  AdminPushError,
  adminPushPreviewSchema,
  adminPushSelfTestSchema,
  adminPushSendSchema,
  previewAdminPushAudience,
  readAdminPushOverview,
  sendAdminPush,
  sendAdminSelfTestPush,
} from '../lib/push-notifications.js';
import type { PushSender } from '../lib/push-sender.js';

export interface AdminPushRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  hubAvailable?: () => boolean;
  cohortsOn?: () => boolean;
  adminAuthorization?: MiddlewareHandler<AuthEnv>;
  sender?: PushSender;
  now?: () => Date;
}

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const parsed = schema.safeParse(await c.req.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function errorResponse(c: Context, error: unknown): Response {
  if (error instanceof AdminPushError) {
    if (error.code === 'cohorts_off') return c.json({ error: error.message, code: error.code }, 404);
    if (error.code === 'cohorts_required' || error.code === 'invalid_cohorts' || error.code === 'invalid_moment') {
      return c.json({ error: error.message, code: error.code }, 400);
    }
    if (error.code === 'no_devices' || error.code === 'too_few_people') {
      return c.json({ error: error.message, code: error.code }, 409);
    }
    if (error.code === 'platform_unconfigured') {
      return c.json(
        {
          error: error.message,
          code: error.code,
          unconfiguredPlatforms: error.unconfiguredPlatforms ?? [],
        },
        503,
      );
    }
  }
  throw error;
}

export function createAdminPushRoutes(deps: AdminPushRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const auth = deps.authMiddleware ?? requireAuth;
  const hubAvailable = deps.hubAvailable ?? (() => adminHubAvailable());
  const cohortsOn = deps.cohortsOn ?? (() => cohortsAvailable());
  const adminAuthorization = deps.adminAuthorization ?? requireAdminUser;
  const clock = deps.now ?? (() => new Date());

  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  routes.use('*', auth);
  routes.use('*', humanSessionsOnly);
  routes.use('*', async (c, next) => {
    if (!hubAvailable()) return c.json({ error: 'Not found' }, 404);
    await next();
  });
  routes.use('*', adminAuthorization);

  routes.get('/', async (c) => {
    const overview = await readAdminPushOverview(getDatabase(), c.get('session').profile.id, {
      cohortsOn: cohortsOn(),
      sender: deps.sender,
    });
    return c.json(overview);
  });

  routes.post('/preview', async (c) => {
    const input = await readBody(c, adminPushPreviewSchema);
    if (!input) return c.json({ error: 'Invalid audience selection' }, 400);
    try {
      const preview = await previewAdminPushAudience(getDatabase(), input, {
        cohortsOn: cohortsOn(),
        now: clock(),
      });
      return c.json(preview);
    } catch (error) {
      return errorResponse(c, error);
    }
  });

  routes.post('/send', async (c) => {
    const input = await readBody(c, adminPushSendSchema);
    if (!input) return c.json({ error: 'Invalid push notification' }, 400);
    try {
      const result = await sendAdminPush(
        getDatabase(),
        { ...input, sentByProfileId: c.get('session').profile.id },
        {
          cohortsOn: cohortsOn(),
          sender: deps.sender,
          now: clock(),
        },
      );
      return c.json(result, result.duplicate ? 200 : 201);
    } catch (error) {
      return errorResponse(c, error);
    }
  });

  routes.post('/test-self', async (c) => {
    const input = await readBody(c, adminPushSelfTestSchema);
    if (!input) return c.json({ error: 'Invalid test notification' }, 400);
    const session = c.get('session');
    try {
      const result = await sendAdminSelfTestPush(
        getDatabase(),
        {
          ...input,
          profileId: session.profile.id,
          locale: session.profile.preferredLocale === 'ko-KR' ? 'ko-KR' : 'en-US',
        },
        { sender: deps.sender, now: clock() },
      );
      return c.json(result);
    } catch (error) {
      return errorResponse(c, error);
    }
  });

  return routes;
}
