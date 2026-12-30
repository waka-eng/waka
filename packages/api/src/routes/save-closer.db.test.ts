/** "NOT QUITE", FOR A THOUGHT ABOUT A SAVE (first-week audit, 2026-12-28):
 * `POST /api/inspirations/:id/reaction/closer`.
 *
 * Every line of home could be called wrong, and the thought on a save's own
 * page could not. Proved here: whose thought may be answered, that it is the
 * sentence they were shown, what is served in its place, and that nothing
 * goes on saying the old one.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the route's `authMiddleware` is a
 * fixture session, and stored lines and a drawing are written straight into
 * their tables, because the models that write them are not under test. The
 * routes, the reads and the SQL are real, on a disposable schema. All words
 * here are invented.
 */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { loadHunchInput } from '../lib/hunches.js';
import type { AuthEnv } from '../lib/middleware.js';
import { readUnsaidReactions } from '../lib/save-reactions.js';
import { createHunchRoutes } from './hunches.js';
import { createInspirationsRoutes } from './inspirations.js';

const OWN = 'The potter sits alone by the kiln all night', OLD = 'The baker lights the oven alone at three', WHY = 'The potter and the baker both keep a fire on alone.';
const CLOSER = 'They are not alone, someone is always about to wake up.';
let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`closer-${++seq}@example.test`}) RETURNING id`;
  const accountId = account!.id as string;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${accountId},'human','지민') RETURNING id`;
  const profileId = profile!.id as string;
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: accountId, email: 'closer@example.test' },
      profile: { id: profileId, accountId, type: 'human', name: '지민', preferredLocale: 'en-US' } } as never);
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const save = async (text: string, days: number) => (await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},now()-${`${days} days`}::interval) RETURNING id`)[0]!.id as string;
  const old = await save(OLD, 30), own = await save(OWN, 0.1);
  /* Both have been read, and are nothing to leave alone (`tender.ts`): only then is one joined to the other. */
  await t.sql`UPDATE inspirations i SET tender=false, tender_revision=r.personal_revision FROM inspiration_revisions r WHERE r.inspiration_id=i.id AND i.profile_id=${profileId}`;
  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${profileId},${own},${WHY},${[old]})`;
  const send = (body: unknown, id = own) => app.request(`/api/inspirations/${id}/reaction/closer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  app.route('/api/hunches', createHunchRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const answer = (id: string, correction: string) => app.request(`/api/hunches/${id}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answer: 'not_quite', correction }) });
  const read = async () => await (await app.request(`/api/inspirations/${own}/reaction`)).json() as Record<string, any>;
  return { profileId, own, old, save, send, read, answer };
}

it('their words stand where the thought was, with the sentence they answered, and nothing they might ask of the old one', async () => {
  const p = await person();
  expect((await p.read()).link).toMatchObject({ why: WHY, save: { id: p.old } });
  expect((await p.send({ line: WHY, closer: `  ${CLOSER} ` })).status).toBe(200);
  const now = await p.read();
  expect(now).toMatchObject({ phase: 'ready', link: { why: CLOSER, save: { id: p.old } }, old: WHY });
  expect(now).not.toHaveProperty('asks');
  /* Said again, the newest stands; the line itself is kept. */
  await p.send({ line: WHY, closer: 'It is the waiting.' });
  expect((await p.read()).link.why).toBe('It is the waiting.');
  expect((await t.sql`SELECT line FROM save_reactions`).map(row => ({ ...row }))).toEqual([{ line: WHY }]);
});

it('nothing else goes on saying the old one, and the next guess is told', async () => {
  const p = await person();
  const unsaid = async () => (await readUnsaidReactions(t.db as never, p.profileId)).map(row => row.line);
  expect(await unsaid()).toEqual([WHY]);
  await p.send({ line: WHY, closer: CLOSER });
  expect(await unsaid()).toEqual([]);
  expect((await loadHunchInput(t.db as never, p.profileId))!.declined).toEqual([{ body: WHY, correction: CLOSER }]);
  expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='refresh_top_of_mind'`, 'an answer about a save asked for a writing of its own').toHaveLength(0);
});

it('the sentence under its drawing can be answered too; one they were never shown cannot', async () => {
  const p = await person(), drawn = 'A fire is a way of waiting.';
  expect((await p.send({ line: drawn, closer: CLOSER })).status).toBe(409);
  await t.sql`INSERT INTO save_drawings(profile_id,inspiration_id,outcome,spec,sentence,question,sources) VALUES (${p.profileId},${p.own},'drawn','{}'::jsonb,${drawn},'Who is it for?','[]'::jsonb)`;
  expect((await p.send({ line: drawn, closer: CLOSER })).status).toBe(200);
  expect(await p.read()).toMatchObject({ old: drawn, link: { why: CLOSER } });
  for (const body of [{ line: WHY }, { line: WHY, closer: '  ' }, { line: WHY, closer: 'x'.repeat(2_001) }, null]) expect((await p.send(body)).status).toBe(400);
});

it('only their own: another person can neither answer it nor read it, and it goes with the save', async () => {
  const p = await person(), other = await person();
  expect((await other.send({ line: WHY, closer: CLOSER }, p.own)).status).toBe(409);
  expect(await p.read()).not.toHaveProperty('old');
  await p.send({ line: WHY, closer: CLOSER });
  expect(await other.read()).not.toHaveProperty('old');
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${p.old}`;
  expect(await t.sql`SELECT 1 FROM save_reactions WHERE profile_id=${p.profileId}`).toHaveLength(0);
});

it('an early guess that is this very thought is answered with it, from either place', async () => {
  const p = await person();
  const guess = async () => (await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids) VALUES (${p.profileId},${WHY},${[p.own]}) RETURNING id`)[0]!.id as string;
  await guess();
  await p.send({ line: WHY, closer: CLOSER });
  expect((await t.sql`SELECT status, correction FROM hunches`).map(row => ({ ...row }))).toEqual([{ status: 'declined', correction: CLOSER }]);
  /* and the other way: the guess answered on home is the thought answered on the save */
  await t.sql`UPDATE save_reactions SET closer=NULL, closer_to=NULL, closer_at=NULL`;
  const id = await guess();
  expect((await p.answer(id, 'It is the waiting.')).status).toBe(200);
  expect(await p.read()).toMatchObject({ old: WHY, link: { why: 'It is the waiting.' } });
});
