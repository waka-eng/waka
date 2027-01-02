/**
 * `/api/lists` — reader doors for published cohort shared lists.
 *
 * Mounted behind `requireAuth` then `humanSessionsOnly`, with `Cache-Control:
 * private, no-store`. Only published lists for cohorts the caller sits in are
 * served when `WAKA_COHORTS=1`; draft, taken-down, global, or unseated cohort
 * lists always return 404.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { z } from 'zod';

import {
  dismissBroadcastItem,
  dismissListCue,
  markListOpened,
  readBroadcastFeedForProfile,
  readListDetailForProfile,
  readListsForProfile,
  readProgramLinesForProfile,
  undismissBroadcastItem,
} from '../lib/broadcast-lists.js';
import { noteWhoElseShown } from '../lib/cohort-sharing-record.js';
import { cohortsAvailable } from '../lib/cohorts.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import { LIST_READ_DOORS, readLedger } from '../lib/read-ledger.js';

const uuid = z.string().uuid();
const NOT_FOUND = { error: 'List not found' } as const;

export interface ListRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  cohortsOn?: () => boolean;
}

export function createListRoutes(deps: ListRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const auth = deps.authMiddleware ?? requireAuth;
  const cohortsOn = deps.cohortsOn ?? (() => cohortsAvailable());

  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  routes.use('*', auth);
  routes.use('*', humanSessionsOnly);
  routes.use('*', readLedger({
    getDatabase,
    readerOf: (c) => (c as Context<AuthEnv>).get('session')?.profile.id ?? null,
    doors: LIST_READ_DOORS,
  }));

  routes.get('/', async (c) => {
    const profileId = c.get('session').profile.id;
    const lists = await readListsForProfile(getDatabase(), { profileId, cohortsOn: cohortsOn() });
    return c.json({ lists });
  });

  routes.get('/items', async (c) => {
    const profileId = c.get('session').profile.id;
    const feed = await readBroadcastFeedForProfile(getDatabase(), { profileId, cohortsOn: cohortsOn() });
    return c.json(feed);
  });

  routes.get('/lines', async (c) => {
    const profileId = c.get('session').profile.id;
    return c.json({ lines: await readProgramLinesForProfile(getDatabase(), { profileId, cohortsOn: cohortsOn() }) });
  });

  routes.put('/items/:itemId/dismiss', async (c) => {
    const parsed = uuid.safeParse(c.req.param('itemId'));
    if (!parsed.success) return c.json(NOT_FOUND, 404);
    const ok = await dismissBroadcastItem(getDatabase(), {
      profileId: c.get('session').profile.id,
      itemId: parsed.data,
      cohortsOn: cohortsOn(),
    });
    return ok ? c.body(null, 204) : c.json(NOT_FOUND, 404);
  });

  routes.delete('/items/:itemId/dismiss', async (c) => {
    const parsed = uuid.safeParse(c.req.param('itemId'));
    if (!parsed.success) return c.json(NOT_FOUND, 404);
    const ok = await undismissBroadcastItem(getDatabase(), {
      profileId: c.get('session').profile.id,
      itemId: parsed.data,
      cohortsOn: cohortsOn(),
    });
    return ok ? c.body(null, 204) : c.json(NOT_FOUND, 404);
  });

  routes.get('/:id', async (c) => {
    const parsed = uuid.safeParse(c.req.param('id'));
    if (!parsed.success) return c.json(NOT_FOUND, 404);
    const profileId = c.get('session').profile.id;
    const db = getDatabase();
    const list = await readListDetailForProfile(db, {
      profileId,
      listId: parsed.data,
      cohortsOn: cohortsOn(),
    });
    if (!list) return c.json(NOT_FOUND, 404);
    const shownInspirationIds = list.items.flatMap((item) =>
      item.saved && item.saved.whoElse.length > 0 ? [item.saved.inspirationId] : [],
    );
    if (shownInspirationIds.length > 0 && list.groupId) {
      await noteWhoElseShown(db, { profileId, inspirationIds: shownInspirationIds, groupId: list.groupId });
    }
    return c.json({ list });
  });

  routes.put('/:id/opened', async (c) => {
    const parsed = uuid.safeParse(c.req.param('id'));
    if (!parsed.success) return c.json(NOT_FOUND, 404);
    const ok = await markListOpened(getDatabase(), {
      profileId: c.get('session').profile.id,
      listId: parsed.data,
      cohortsOn: cohortsOn(),
    });
    return ok ? c.body(null, 204) : c.json(NOT_FOUND, 404);
  });

  routes.put('/:id/cue-dismissed', async (c) => {
    const parsed = uuid.safeParse(c.req.param('id'));
    if (!parsed.success) return c.json(NOT_FOUND, 404);
    const ok = await dismissListCue(getDatabase(), {
      profileId: c.get('session').profile.id,
      listId: parsed.data,
      cohortsOn: cohortsOn(),
    });
    return ok ? c.body(null, 204) : c.json(NOT_FOUND, 404);
  });

  return routes;
}
