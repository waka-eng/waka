/**
 *   GET /api/report/lines   the lines of theirs they may pick for the film of their season
 *                           (docs/goals/a-report-about-me.md). Keeps nothing, calls no model.
 *
 * OFF unless `WAKA_REPORT=1`: every address under it is then one that does not exist,
 * before anybody is asked who they are. Only the person, at the app, on their own profile.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import { readLinesToPick, reportAvailable } from '../lib/reports.js';

export function createReportRoutes(options: { getDatabase?: () => ReturnType<typeof getDb>; authMiddleware?: MiddlewareHandler<AuthEnv> } = {}) {
  const routes = new Hono<AuthEnv>();
  routes.use('*', async (c, next) => { if (!reportAvailable()) return c.notFound(); await next(); });
  routes.use('*', options.authMiddleware ?? requireAuth, humanSessionsOnly);
  routes.get('/lines', async c => {
    c.header('Cache-Control', 'private, no-store');
    return c.json(await readLinesToPick((options.getDatabase ?? getDb)(), c.get('session').profile.id));
  });
  return routes;
}
