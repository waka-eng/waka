/**
 * `/api/admin/lists` — global shared-list authoring for verified admins.
 *
 * Middleware order is strict:
 *   1. `requireAuth` (401 before any flag check)
 *   2. `humanSessionsOnly` (refuses agent profiles, keeper keys, and guests)
 *   3. `WAKA_ADMIN_HUB=1` gate (404 when switched off)
 *   4. `requireAdminUser` (403 unless account email is verified & allowlisted)
 *
 * Audience is always fixed to `'everyone'` by the server; never read from body.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { z } from 'zod';

import { requireAdminUser } from '../lib/admin-auth.js';
import {
  adminHubAvailable,
  archiveBroadcastList,
  createBroadcastList,
  createBroadcastListSchema,
  listAuthoredLists,
  publishBroadcastList,
  revisionActionSchema,
  updateBroadcastList,
  updateBroadcastListSchema,
} from '../lib/broadcast-lists.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';

const uuid = z.string().uuid();
const GLOBAL = { audience: 'everyone' } as const;

export interface AdminListRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  hubAvailable?: () => boolean;
  adminAuthorization?: MiddlewareHandler<AuthEnv>;
}

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const parsed = schema.safeParse(await c.req.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function createAdminListRoutes(deps: AdminListRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const auth = deps.authMiddleware ?? requireAuth;
  const hubAvailable = deps.hubAvailable ?? (() => adminHubAvailable());
  const adminAuthorization = deps.adminAuthorization ?? requireAdminUser;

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
    const lists = await listAuthoredLists(getDatabase(), GLOBAL);
    return c.json({ lists });
  });

  routes.post('/', async (c) => {
    const body = await readBody(c, createBroadcastListSchema);
    if (!body) return c.json({ error: 'Invalid list' }, 400);
    const created = await createBroadcastList(getDatabase(), {
      target: GLOBAL,
      authorProfileId: c.get('session').profile.id,
      title: body.title,
      intro: body.intro ?? null,
      groupMomentId: body.groupMomentId ?? null,
      sourceKind: body.sourceKind,
      items: body.items,
    });
    if (!created.ok) return c.json({ error: 'Invalid list target' }, 400);
    return c.json({ list: created.list }, 201);
  });

  routes.put('/:listId', async (c) => {
    const listId = uuid.safeParse(c.req.param('listId'));
    if (!listId.success) return c.json({ error: 'List not found' }, 404);
    const body = await readBody(c, updateBroadcastListSchema);
    if (!body) return c.json({ error: 'Invalid list update' }, 400);
    const updated = await updateBroadcastList(getDatabase(), {
      target: GLOBAL,
      listId: listId.data,
      expectedRevision: body.expectedRevision,
      title: body.title,
      intro: body.intro,
      groupMomentId: body.groupMomentId,
      items: body.items,
    });
    if (!updated.ok) {
      if (updated.reason === 'not_found') return c.json({ error: 'List not found' }, 404);
      if (updated.reason === 'conflict' || updated.reason === 'archived') {
        return c.json({ error: updated.reason === 'archived' ? 'List has been taken down' : 'List has changed', code: updated.reason }, 409);
      }
      return c.json({ error: 'Invalid list update', code: updated.reason }, 400);
    }
    return c.json({ list: updated.list });
  });

  routes.post('/:listId/publish', async (c) => {
    const listId = uuid.safeParse(c.req.param('listId'));
    if (!listId.success) return c.json({ error: 'List not found' }, 404);
    const body = await readBody(c, revisionActionSchema);
    if (!body) return c.json({ error: 'Invalid publish request' }, 400);
    const result = await publishBroadcastList(getDatabase(), {
      target: GLOBAL,
      listId: listId.data,
      expectedRevision: body.expectedRevision,
    });
    if (!result.ok) {
      if (result.reason === 'not_found') return c.json({ error: 'List not found' }, 404);
      if (result.reason === 'empty_list') return c.json({ error: 'Add at least one item before publishing', code: 'empty_list' }, 400);
      return c.json({ error: 'List cannot be published in its current state', code: result.reason }, 409);
    }
    return c.json({ list: result.list });
  });

  routes.post('/:listId/archive', async (c) => {
    const listId = uuid.safeParse(c.req.param('listId'));
    if (!listId.success) return c.json({ error: 'List not found' }, 404);
    const body = await readBody(c, revisionActionSchema);
    if (!body) return c.json({ error: 'Invalid take-down request' }, 400);
    const result = await archiveBroadcastList(getDatabase(), {
      target: GLOBAL,
      listId: listId.data,
      expectedRevision: body.expectedRevision,
    });
    if (!result.ok) {
      if (result.reason === 'not_found') return c.json({ error: 'List not found' }, 404);
      return c.json({ error: 'List cannot be taken down in its current state', code: result.reason }, 409);
    }
    return c.json({ list: result.list });
  });

  return routes;
}
