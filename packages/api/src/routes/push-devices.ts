/**
 * `/api/devices` — mobile device push-token registration for authenticated human sessions.
 *
 * Middleware order:
 *   1. `Cache-Control: private, no-store`
 *   2. `requireAuth` (401 without session)
 *   3. `humanSessionsOnly` (403 for agent profiles, keeper keys, and guests)
 *
 * Works independently of `WAKA_PEOPLE` so cohort members and general mobile app
 * users can receive notifications immediately after store launch.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { z } from 'zod';

import { pushPlatformValues } from '../db/schema-push.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import {
  getPushAvailability,
  registerPushDevice,
  registerPushDeviceSchema,
  unregisterPushDevice,
  unregisterPushDeviceSchema,
} from '../lib/push-notifications.js';
import type { PushSender } from '../lib/push-sender.js';

export interface PushDeviceRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  cohortsOn?: () => boolean;
  peopleOn?: () => boolean;
  sender?: Pick<PushSender, 'status'>;
}

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const parsed = schema.safeParse(await c.req.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function createPushDeviceRoutes(deps: PushDeviceRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const auth = deps.authMiddleware ?? requireAuth;

  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  routes.use('*', auth);
  routes.use('*', humanSessionsOnly);

  routes.get('/push', async (c) => {
    const session = c.get('session');
    /* Which phone is asking: one kind can have its key while the other has none. Without it, no. */
    const platform = pushPlatformValues.find((one) => one === c.req.query('platform'));
    const availability = await getPushAvailability(getDatabase(), session.profile.id, {
      ...(platform ? { platform } : {}),
      ...(deps.sender ? { sender: deps.sender } : {}),
      ...(deps.cohortsOn ? { cohortsOn: deps.cohortsOn() } : {}),
      ...(deps.peopleOn ? { peopleOn: deps.peopleOn() } : {}),
    });
    return c.json(availability);
  });

  routes.put('/push', bodyLimit({ maxSize: 8 * 1024 }), async (c) => {
    const input = await readBody(c, registerPushDeviceSchema);
    if (!input) return c.json({ error: 'Invalid device registration' }, 400);
    const session = c.get('session');
    const locale = input.locale ?? (session.profile.preferredLocale === 'ko-KR' ? 'ko-KR' : 'en-US');
    await registerPushDevice(getDatabase(), {
      profileId: session.profile.id,
      sessionId: session.sessionId,
      installationId: input.installation,
      platform: input.platform,
      token: input.token,
      nightFrom: input.night ?? null,
      locale,
    });
    return c.json({ ok: true });
  });

  routes.delete('/push', bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
    const input = await readBody(c, unregisterPushDeviceSchema);
    if (!input) return c.json({ error: 'Invalid device removal' }, 400);
    const session = c.get('session');
    await unregisterPushDevice(getDatabase(), session.profile.id, input.installation);
    return c.json({ ok: true });
  });

  return routes;
}
