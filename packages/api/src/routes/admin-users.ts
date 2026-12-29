/**
 * `/api/admin/users` — paginated, searchable directory of existing non-guest
 * human WAKA accounts for desktop cohort placement (`/admin/people`).
 *
 * Middleware order is strict:
 *   1. `Cache-Control: private, no-store`
 *   2. `requireAuth` (401 before any flag check)
 *   3. `humanSessionsOnly` (refuses agent profiles, keeper keys, and guests)
 *   4. `WAKA_ADMIN_HUB=1` and `cohortsAvailable()` (404 when switched off)
 *   5. `requireAdminUser` (403 unless account email is verified & allowlisted)
 *
 * Kept intentionally separate from `/api/admin/cohorts/:groupId/members` and
 * cohort read tracking so browsing WAKA accounts never records misleading
 * cohort-read lines in unrelated accounts' personal data exports. Returns
 * identity and cohort badges only — never inspirations, signals, readings,
 * chats, or private content.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';

import { adminDirectoryReads } from '../db/index.js';
import { requireAdminUser } from '../lib/admin-auth.js';
import { adminHubAvailable } from '../lib/broadcast-lists.js';
import {
  cohortsAvailable,
  decodeAdminDirectoryCursor,
  listExistingUsersForAdmin,
  type AdminDirectoryFilter,
} from '../lib/cohorts.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';

const uuid = z.string().uuid();
const directoryFilterSchema = z.enum(['not_in_cohort', 'unassigned', 'all', 'recent', 'unverified']);

export interface AdminUsersRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  hubAvailable?: () => boolean;
  cohortsOn?: () => boolean;
  adminAuthorization?: MiddlewareHandler<AuthEnv>;
}

export function createAdminUsersRoutes(deps: AdminUsersRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const auth = deps.authMiddleware ?? requireAuth;
  const hubAvailable = deps.hubAvailable ?? (() => adminHubAvailable());
  const cohortsOn = deps.cohortsOn ?? (() => cohortsAvailable());
  const adminAuthorization = deps.adminAuthorization ?? requireAdminUser;

  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  routes.use('*', auth);
  routes.use('*', humanSessionsOnly);
  routes.use('*', async (c, next) => {
    if (!hubAvailable() || !cohortsOn()) return c.json({ error: 'Not found' }, 404);
    await next();
  });
  routes.use('*', adminAuthorization);

  routes.get('/', async (c) => {
    const rawQ = c.req.query('q') ?? '';
    if (rawQ.length > 120) return c.json({ error: 'Search query too long', code: 'invalid' }, 400);

    const rawFilter = c.req.query('filter');
    let filter: AdminDirectoryFilter = 'all';
    if (rawFilter) {
      const parsedFilter = directoryFilterSchema.safeParse(rawFilter);
      if (!parsedFilter.success) return c.json({ error: 'Invalid filter', code: 'invalid' }, 400);
      filter = parsedFilter.data;
    }

    const rawCohortId = c.req.query('cohortId');
    let cohortId: string | null = null;
    if (rawCohortId) {
      const parsedCohortId = uuid.safeParse(rawCohortId);
      if (!parsedCohortId.success) return c.json({ error: 'Invalid cohort id', code: 'invalid' }, 400);
      cohortId = parsedCohortId.data;
    }

    const rawLimit = c.req.query('limit');
    let limit = 50;
    if (rawLimit !== undefined && rawLimit !== '') {
      const num = Number(rawLimit);
      if (!Number.isInteger(num) || num < 1 || num > 100) {
        return c.json({ error: 'Invalid limit', code: 'invalid' }, 400);
      }
      limit = num;
    }

    const rawCursor = c.req.query('cursor');
    let cursor: { createdAt: string; profileId: string } | null = null;
    if (rawCursor) {
      cursor = decodeAdminDirectoryCursor(rawCursor);
      if (!cursor) return c.json({ error: 'Invalid cursor', code: 'invalid' }, 400);
    }

    const db = getDatabase();
    const session = c.get('session');
    const page = await listExistingUsersForAdmin(db, {
      q: rawQ,
      filter,
      cohortId,
      limit,
      cursor,
    });
    await db.insert(adminDirectoryReads).values({
      actorProfileId: session.profile.id,
      filter,
      cohortId,
      hadQuery: rawQ.trim().length > 0,
      resultCount: page.users.length,
    });
    return c.json(page);
  });

  return routes;
}
