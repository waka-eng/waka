/** ONE INSPIRATION BESIDE ANOTHER (2026-12-29): `GET /api/inspirations/:id/beside`.
 *
 * The others WAKA has already written a line about together with this one.
 * Proved here: found from both ends, newest first, each with its own line and
 * what is lit in both; and what is never there: a line they put right, one
 * they refused elsewhere, one whose other half is deleted, left out of memory
 * or an agent's keep, one that no longer stands, and anybody else's.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the route's `authMiddleware` is a
 * fixture session. The stored lines are written straight into the table,
 * because the model that writes them is not what is under test. The read, the
 * gates on a line, the route and the SQL are real. All words are invented. */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { openingSubjectHash } from '../lib/chat-openings.js';
import type { AuthEnv } from '../lib/middleware.js';
import { createInspirationsRoutes } from './inspirations.js';

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const KILN = 'The potter sits alone by the kiln all night', OVEN = 'The baker lights the oven alone at three', HARBOR = 'A ferry captain waits alone in the harbor';
const POTTER_BAKER = 'The potter and the baker both keep a fire on alone.', POTTER_FERRY = 'The potter and the captain both sit alone at night.';
type Beside = { id: string; save: { id: string; words: string; lit?: { text: string }[]; ownLit?: { text: string }[] }; why: string; asks: string[] | null };

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`beside-${++seq}@example.test`}) RETURNING id`;
  const accountId = account!.id as string, [row] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${accountId},'human','지민') RETURNING id`, profileId = row!.id as string;
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: accountId, email: 'beside@example.test' }, profile: { id: profileId, accountId, type: 'human', name: '지민', preferredLocale: 'en-US' } } as never);
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const save = async (text: string, days: number, source: 'app' | 'agent' = 'app') => (await t.sql`INSERT INTO inspirations(profile_id,text,created_at,source) VALUES (${profileId},${text},${ago(days)}::timestamptz,${source}) RETURNING id`)[0]!.id as string;
  const join = (id: string, to: string[], line: string) => t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${profileId},${id},${line},${to})`;
  const beside = async (id: string) => { const res = await app.request(`/api/inspirations/${id}/beside`); expect(res.status).toBe(200); expect(res.headers.get('cache-control')).toBe('private, no-store'); return (await res.json() as { own: { words: string } | null; beside: Beside[] }); };
  /** The potter in the middle: written after the baker, and before the captain. */
  const three = async () => { const oven = await save(OVEN, 30), kiln = await save(KILN, 20), harbor = await save(HARBOR, 10); await join(kiln, [oven], POTTER_BAKER); await join(harbor, [kiln], POTTER_FERRY); return { oven, kiln, harbor }; };
  return { profileId, save, join, beside, three };
}

it('finds the others from both ends, the newest first, each under its own line and lit in both', async () => {
  const p = await person(), g = await p.three();
  await t.sql`INSERT INTO chat_openings(profile_id,subject_hash,line,asks,inspiration_id) VALUES (${p.profileId},${openingSubjectHash('inspiration', g.harbor, '')},${POTTER_FERRY},${JSON.stringify(['Who waits with me?'])}::jsonb,${g.harbor})`;
  const { own, beside } = await p.beside(g.kiln);
  expect(own).toEqual({ words: KILN });
  expect(beside.map(row => [row.id, row.save.id, row.why, row.asks])).toEqual([[g.harbor, g.harbor, POTTER_FERRY, ['Who waits with me?']], [g.kiln, g.oven, POTTER_BAKER, null]]);
  for (const row of beside) {
    expect(row.save.lit!.map(one => one.text)).toContain('alone');
    expect(row.save.ownLit!.map(one => one.text)).toContain('potter');
  }
  expect((await p.beside(g.oven)).beside.map(row => row.save.id), 'an end has one').toEqual([g.kiln]);
  expect((await t.sql`SELECT count(*)::int AS n FROM background_jobs`)[0]!.n, 'looking asked for something').toBe(0);
});

it('has none for one nothing is written about, and never writes or joins two by itself', async () => {
  const p = await person(); await p.three();
  expect(await p.beside(await p.save('The potter lights a kiln alone', 5))).toEqual({ own: null, beside: [] });
});

it.each<[string, (p: Awaited<ReturnType<typeof person>>, g: { kiln: string; harbor: string }) => Promise<unknown>]>([
  ['deleted', (_, g) => t.sql`DELETE FROM inspirations WHERE id=${g.harbor}`],
  ['left out of memory', (_, g) => t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${g.harbor}`],
  ['an agent\'s keep', (_, g) => t.sql`UPDATE inspirations SET source='agent' WHERE id=${g.harbor}`],
  ['a line they put right', (_, g) => t.sql`UPDATE save_reactions SET closer='No, they are not alone.', closer_to=line, closer_at=now() WHERE inspiration_id=${g.harbor}`],
  ['a line they refused elsewhere', p => t.sql`INSERT INTO signals(profile_id,statement,dismissed_at) VALUES (${p.profileId},${POTTER_FERRY},now())`],
  ['a line that no longer stands', (_, g) => t.sql`UPDATE save_reactions SET line='Both of these are about ladders.' WHERE inspiration_id=${g.harbor}`],
])('leaves out what is not theirs to be shown: %s', async (_name, make) => {
  const p = await person(), g = await p.three();
  expect((await p.beside(g.kiln)).beside).toHaveLength(2);
  await make(p, g);
  expect((await p.beside(g.kiln)).beside.map(row => row.save.words)).toEqual([OVEN]);
});

it('is nobody else\'s to ask', async () => {
  const p = await person(), g = await p.three(), other = await person();
  expect(await other.beside(g.kiln)).toEqual({ own: null, beside: [] });
});
