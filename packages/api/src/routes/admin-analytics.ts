/**
 * `/api/admin/analytics` — privacy-safe operational and product metrics
 * for verified WAKA admins (goal `admin-console`).
 *
 * Middleware order is strict:
 *   1. `Cache-Control: private, no-store`
 *   2. `requireAuth` (401 before any flag check)
 *   3. `humanSessionsOnly` (403 for agent profiles, keeper keys, and guests)
 *   4. `WAKA_ADMIN_HUB=1` (404 when switched off; independent of `WAKA_COHORTS`)
 *   5. `requireAdminUser` (403 unless account email is verified and allowlisted)
 *
 * Parameterless by design: filters and date pickers are absent so callers
 * cannot difference narrow windows to identify individuals.
 */
import { Hono, type MiddlewareHandler } from 'hono';

import {
  readAdminAnalytics,
  readAdminAnalyticsStatus,
  type AdminAnalyticsReaders,
} from '../lib/admin-analytics.js';
import { requireAdminUser } from '../lib/admin-auth.js';
import { adminHubAvailable } from '../lib/broadcast-lists.js';
import { cohortsAvailable } from '../lib/cohorts.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import type { SignupConfig } from '../lib/signup-admission.js';

export interface AdminAnalyticsRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  hubAvailable?: () => boolean;
  cohortsOn?: () => boolean;
  adminAuthorization?: MiddlewareHandler<AuthEnv>;
  now?: () => Date;
  signupConfig?: () => SignupConfig;
  readers?: AdminAnalyticsReaders;
}

export function createAdminAnalyticsRoutes(deps: AdminAnalyticsRouteDependencies = {}): Hono<AuthEnv> {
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

  routes.get('/status', async (c) => {
    const status = await readAdminAnalyticsStatus(getDatabase(), {
      now: clock(),
      cohortsOn: cohortsOn(),
      signupConfig: deps.signupConfig?.(),
      runningReader: deps.readers?.running,
    });
    return c.json(status);
  });

  routes.get('/', async (c) => {
    const analytics = await readAdminAnalytics(getDatabase(), {
      now: clock(),
      cohortsOn: cohortsOn(),
      adminProfileId: c.get('session').profile.id,
      signupConfig: deps.signupConfig?.(),
      readers: deps.readers,
    });
    return c.json(analytics);
  });

  return routes;
}
