/**
 * `/api/lists` — reader doors for published cohort shared lists.
 *
 * Mounted behind `requireAuth` then `humanSessionsOnly`, with `Cache-Control:
 * private, no-store`. Only published lists for cohorts the caller sits in are
 * served when `WAKA_COHORTS=1`; draft, taken-down, global, or unseated cohort
 * lists always return 404.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';

import {
  dismissBroadcastItem,
  dismissListCue,
  markListOpened,
  readBroadcastFeedForProfile,
  readListDetailForProfile,
  readListsForProfile,
  readEmptiedSessions,
  readProgramLinesForProfile,
  undismissBroadcastItem,
} from '../lib/broadcast-lists.js';
import { pressPhrase } from '../lib/pressed-phrase.js';
import { markProgramEvening, readProgramEvening } from '../lib/program-evening.js';
import { cohortsAvailable } from '../lib/cohorts.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';

const uuid = z.string().uuid();
const eveningShown = z.object({ night: z.string().date() }).strict();
const pressedPhrase = z.object({ phrase: z.string().trim().min(1).max(2000).nullable() }).strict();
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
    const lines = await readProgramLinesForProfile(getDatabase(), { profileId, cohortsOn: cohortsOn() });
    return c.json({ lines, emptied: await readEmptiedSessions(getDatabase(), { profileId, cohortsOn: cohortsOn() }, lines) });
  });

  /* The evening's two or three lines, or null: what was said today in their own sessions (`lib/program-evening.ts`). */
  routes.get('/evening', async (c) => {
    return c.json({ evening: await readProgramEvening(getDatabase(), { profileId: c.get('session').profile.id, cohortsOn: cohortsOn() }) });
  });

  routes.post('/evening/shown', async (c) => {
    const body = eveningShown.safeParse(await c.req.json().catch(() => null));
    if (!cohortsOn()) return c.json(NOT_FOUND, 404);
    if (!body.success || Math.abs(Date.parse(body.data.night) - Date.now()) > 3 * 86_400_000) return c.json({ error: 'Invalid night' }, 400);
    await markProgramEvening(getDatabase(), { profileId: c.get('session').profile.id, night: body.data.night });
    return c.body(null, 204);
  });

  /* The light moves to another phrase of a line they hold. Answers nobody but them, and with nothing. */
  routes.put('/items/:itemId/pressed', async (c) => {
    const item = uuid.safeParse(c.req.param('itemId')), body = pressedPhrase.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'Invalid phrase' }, 400);
    const ok = item.success && cohortsOn() && await pressPhrase(getDatabase(), { profileId: c.get('session').profile.id, itemId: item.data, phrase: body.data.phrase });
    return ok ? c.body(null, 204) : c.json(NOT_FOUND, 404);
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
    const list = await readListDetailForProfile(getDatabase(), {
      profileId,
      listId: parsed.data,
      cohortsOn: cohortsOn(),
    });
    return list ? c.json({ list }) : c.json(NOT_FOUND, 404);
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
