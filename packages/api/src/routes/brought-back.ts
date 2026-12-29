/**
 * `/api/brought-back`: one of the person's own, brought back to them
 * (`lib/brought-back.ts`). GET says what stands now; POST `/shown` that it was in front
 * of them; PUT `/answer` is their press, and null takes it back.
 *
 * Their own session on their own profile only: for an agent, a key or a guest the door
 * is not there. Nobody else is ever told what they pressed, those who run a program
 * least of all (`brought-back.db.test.ts` reads every door they have).
 */
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { answerBrought, markBrought, markHere, readBroughtBack, type BroughtResult } from '../lib/brought-back.js';
import { cohortsAvailable } from '../lib/cohorts.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';

const about = { kind: z.enum(['evening', 'quiet', 'stayed', 'alone']), id: z.string().uuid(), today: z.string().datetime() };
const shownSchema = z.union([z.object(about).strict(), z.object({ kind: z.literal('week'), id: z.null(), today: about.today }).strict()]);
const answerSchema = z.object({ ...about, answer: z.enum(['picked', 'passed', 'sent', 'did', 'still', 'gone_quiet']).nullable() }).strict();
/** The start of a day of theirs is never further than this from now. */
const NEAR_MS = 48 * 3_600_000;

export function createBroughtBackRoutes(deps: { getDatabase?: typeof getDb; authMiddleware?: typeof requireAuth; now?: () => Date; programs?: () => boolean; anybody?: true } = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>(), database = deps.getDatabase ?? getDb, now = deps.now ?? (() => new Date()), programs = deps.programs ?? (() => cohortsAvailable());
  const asking = (today: Date) => ({ today, now: now(), programs: programs(), ...(deps.anybody ? { anybody: true } : {}) });
  routes.use('*', async (c, next) => { c.header('Cache-Control', 'private, no-store'); await next(); });
  routes.use('*', deps.authMiddleware ?? requireAuth, humanSessionsOnly);
  const me = (c: Context<AuthEnv>) => c.get('session').profile.id;
  const day = (value: string) => { const at = new Date(value); return Math.abs(at.getTime() - now().getTime()) <= NEAR_MS ? at : null; };
  const said = (c: Context<AuthEnv>, result: BroughtResult) => result === 'kept' ? c.json({ kept: true }, 200)
    : result === 'closed' ? c.json({ error: 'This is no longer asked', code: 'brought_back_closed' }, 409) : c.json({ error: 'Inspiration not found' }, 404);

  routes.get('/', async (c) => {
    const asked = z.string().datetime().safeParse(c.req.query('today')), today = asked.success ? day(asked.data) : null;
    if (!today) return c.json({ error: 'Invalid day' }, 400);
    const at = now();
    if (programs()) await markHere(database(), me(c), at);
    return c.json({ back: await readBroughtBack(database(), me(c), asking(today)) }, 200);
  });
  routes.post('/shown', async (c) => {
    const body = shownSchema.safeParse(await c.req.json().catch(() => null)), today = body.success ? day(body.data.today) : null;
    if (!body.success || !today) return c.json({ error: 'Invalid' }, 400);
    return said(c, await markBrought(database(), me(c), body.data, asking(today)));
  });
  routes.put('/answer', async (c) => {
    const body = answerSchema.safeParse(await c.req.json().catch(() => null)), today = body.success ? day(body.data.today) : null;
    if (!body.success || !today) return c.json({ error: 'Invalid answer' }, 400);
    return said(c, await answerBrought(database(), me(c), body.data, asking(today)));
  });
  return routes;
}
