/**
 * `/api/top-of-mind/entries/:entryId/reaction`: what the person felt at a line
 * (`lib/line-reactions.ts`). PUT gives it or changes it, DELETE takes it back, and
 * `/day` says that a line a reaction keeps stood first today. `/left`: a principle they said
 * no to is no longer in front of them, so the no is acted on. The id is of whatever WAKA said.
 *
 * Their own session on their own line only. For an agent, a key or a guest the door is
 * not there: nobody feels something in a person's place.
 */
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { ANSWERED, HELD_OUT_FOR, type Answered } from '../../../web/src/lib/line-does.js';
import { LINE_REACTIONS, type LineReactionKind } from '../../../web/src/lib/line-reactions.js';
import { ChatRateLimitError } from '../lib/chat-rate-limit.js';
import type { getDb } from '../lib/db.js';
import { keepReactionDay, leavePrinciple, setLineReaction } from '../lib/line-reactions.js';
import type { AuthEnv } from '../lib/middleware.js';
import { validationDetails } from '../lib/validation.js';

const id = z.string().uuid(), day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => !Number.isNaN(Date.parse(value)));
const line = z.string().min(1).max(4_000);
const giveSchema = z.object({ kind: z.enum(LINE_REACTIONS), line, days: z.array(day).max(6).optional(), to: z.enum(ANSWERED).optional() }).strict()
  /* Only what is held out for such a sentence: a yes about the person is never given to an idea. */
  .refine(({ kind, to }) => !to || HELD_OUT_FOR[to].includes(kind));
/** One pressed before WAKA was closed, and sent when it was opened again (`felt-unsent.ts`). */
const agoSchema = z.object({ ago: z.coerce.number().int().min(0).max(8 * 86_400_000), over: z.enum(LINE_REACTIONS).or(z.literal('none')).optional() });
const takeSchema = z.object({ line }).strict();
const daySchema = z.object({ day }).strict();
/** A day of theirs is never further than this from the server's. */
const NEAR_MS = 2 * 86_400_000;

export function createLineReactionRoutes(getDatabase: typeof getDb): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.use('/*', async (c, next) => {
    const session = c.get('session');
    if (session.profile.type !== 'human' || session.keyScoped || session.guest || !id.safeParse(c.req.param('entryId')).success) return c.json({ error: 'Entry not found' }, 404);
    return next();
  });
  const answer = async (c: Context<AuthEnv>, input: { kind: LineReactionKind | null; line: string; days?: string[]; to?: Answered }) => {
    const session = c.get('session'), late = agoSchema.safeParse(c.req.query());
    try {
      const result = await setLineReaction(getDatabase(), { ...input, ...(late.success ? { late: late.data } : {}), accountId: session.account.id, profileId: session.profile.id, entryId: c.req.param('entryId')! });
      if (result.status === 'missing') return c.json({ error: 'Entry not found' }, 404);
      if (!('reaction' in result)) return c.json({ error: 'This wording changed. Read it again before responding.', code: 'line_changed' }, 409);
      return c.json({ reaction: result.reaction }, 200);
    } catch (error) {
      if (error instanceof ChatRateLimitError) { c.header('Retry-After', String(error.retryAfterSeconds)); return c.json({ error: 'Too many presses. Try again shortly.', code: 'reaction_rate_limited' }, 429); }
      /* The line is being written at this moment: nothing was kept, and the same press works again. */
      if (((error as { code?: string }).code ?? (error as { cause?: { code?: string } }).cause?.code) === '55P03') return c.json({ error: 'This line is being updated. Try again.', code: 'line_busy' }, 409);
      throw error;
    }
  };
  routes.put('/', async (c) => {
    const body = giveSchema.safeParse(await c.req.json().catch(() => null));
    return body.success ? answer(c, body.data) : c.json({ error: 'Invalid reaction', details: validationDetails(body.error) }, 400);
  });
  routes.delete('/', async (c) => {
    const body = takeSchema.safeParse(await c.req.json().catch(() => null));
    return body.success ? answer(c, { ...body.data, kind: null }) : c.json({ error: 'Invalid reaction', details: validationDetails(body.error) }, 400);
  });
  routes.post('/day', async (c) => {
    const body = daySchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success || Math.abs(Date.parse(body.data.day) - Date.now()) > NEAR_MS) return c.json({ error: 'Invalid day' }, 400);
    return c.json({ kept: await keepReactionDay(getDatabase(), c.get('session').profile.id, c.req.param('entryId')!, body.data.day) }, 200);
  });
  routes.post('/left', async (c) => c.json({ left: await leavePrinciple(getDatabase(), c.get('session').profile.id, c.req.param('entryId')!) }, 200));
  return routes;
}
