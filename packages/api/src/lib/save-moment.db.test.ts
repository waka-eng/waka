/** WHAT THE MOMENT AFTER A SAVE CAME TO, KEPT ON THE SAVE, AND THE PROMISE
 * KEPT (founder, 2026-12-26: "i dont want to kill those expectations and
 * anticipation with nothing found every time").
 *
 * A first-of-its-kind save is told it will be kept close. Its outcome is
 * stored on its reaction row, so the later save that links back to it is
 * served `keptPromise`, once. Here: what is stored and when, that no words
 * are stored, that a shown moment is never rewritten, and the scope rules:
 * only the person's own saves, a deleted or left-out save drops the link, the
 * payoff and the stored id, and erasing the account removes all of it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the vectors are synthetic unit axes
 * put through the real indexer with a fixture client and policy (no live
 * embedding model), and the route's `authMiddleware` is a fixture owner. The
 * reads, the writes, the routes, the trigger and the erasure are real. Words
 * mix Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { enableFixtureEmbedding2 } from '../../test/helpers/embedding2.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { eraseAccount } from './account-erasure.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { ensureInspirationEmbedding } from './inspiration-embeddings.js';
import type { AuthEnv } from './middleware.js';
import { recordSaveMoment } from './save-moment.js';

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });

const POTTER = 'A potter in Icheon who fires her kiln only at night, alone.';
const KILN = '이천 도예가의 가마, the kiln opened at dawn.';
const LINE = 'A potter firing her kiln at night.';
const axis = (n: number) => Array.from({ length: 768 }, (_, i) => (i === n ? 1 : 0));
type Link = { save: { id: string }; why: string | null; keptPromise?: true } | null;

async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`moment-${++seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account!.id},'human','지민') RETURNING id`;
  const profileId = profile!.id as string;
  await enableFixtureEmbedding2(t, profileId);
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account!.id as string, email: 'moment@example.test' },
      profile: { id: profileId, accountId: account!.id as string, type: 'human', name: '지민', preferredLocale: 'ko-KR' } });
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  /** A save read by meaning, and (unless told not to) its reaction written,
      with the moment kept as the job keeps it. */
  const save = async (text: string, at: string, about: number, opts: { row?: boolean; ask?: boolean } = {}) => {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${at}::timestamptz) RETURNING id`;
    const id = row!.id as string;
    await ensureInspirationEmbedding({ db: t.db as never, profileId, inspirationId: id, client: { model: EMBEDDING_2_SPACE.id, embed: async () => axis(about) } });
    if (opts.row !== false) {
      await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,question,options) VALUES (${profileId},${id},${LINE},${opts.ask ? 'Alone, or at night?' : null},${opts.ask ? ['Working alone', 'The night hours'] : []})`;
      await recordSaveMoment(t.db as never, profileId, id);
    }
    return id;
  };
  const link = async (id: string) => ((await (await app.request(`/api/inspirations/${id}/reaction`)).json()) as { link?: Link }).link ?? null;
  const post = async (id: string, act: 'said' | 'opened') => (await app.request(`/api/inspirations/${id}/reaction/${act}`, { method: 'POST' })).json();
  const stored = async (id: string) => (await t.sql`SELECT moment FROM save_reactions WHERE profile_id=${profileId} AND inspiration_id=${id}`)[0]?.moment as Record<string, unknown> | null | undefined;
  return { accountId: account!.id as string, profileId, save, link, post, stored };
}

it('keeps the outcome as the reaction is written, and the times as the screen reports them; never words', async () => {
  const p = await person();
  const first = await p.save(POTTER, '2027-01-10T12:00:00Z', 3);
  expect(await p.stored(first), 'known before any screen reports').toEqual({ outcome: 'first_of_kind' });
  await p.post(first, 'said');
  const shown = await p.stored(first);
  expect(shown).toEqual({ outcome: 'first_of_kind', shownAt: expect.stringMatching(/^20\d\d-/) });
  await p.post(first, 'opened');
  expect(await p.stored(first), 'nothing to press: no time is kept').toEqual(shown);

  const later = await p.save(KILN, '2027-01-20T12:00:00Z', 3);
  expect(await p.stored(later)).toEqual({ outcome: 'link_only', linkedId: first });
  await p.post(later, 'said');
  await p.post(later, 'opened');
  expect(await p.stored(later)).toEqual({ outcome: 'link_only', linkedId: first, kept: true, shownAt: expect.any(String), openedAt: expect.any(String) });
  const all = JSON.stringify((await t.sql`SELECT moment FROM save_reactions`).map((row) => row.moment));
  for (const words of ['potter', 'kiln', '가마', 'night']) expect(all).not.toContain(words);
});

it('a question that stood in the moment is stored as none, and makes no promise', async () => {
  const p = await person();
  const asked = await p.save(POTTER, '2027-01-10T12:00:00Z', 3, { ask: true });
  expect(await p.stored(asked)).toEqual({ outcome: 'none' });
  await p.save(KILN, '2027-01-20T12:00:00Z', 3);
  const later = await p.save('가마 이야기 하나 더, another kiln', '2027-01-25T12:00:00Z', 3, { row: false });
  expect((await p.link(later))?.keptPromise).toBeUndefined();
});

it('the later save that links back to a first-of-its-kind save is served the promise kept, once', async () => {
  const p = await person();
  const first = await p.save(POTTER, '2027-01-10T12:00:00Z', 3);
  const back = await p.save(KILN, '2027-01-20T12:00:00Z', 3);
  expect(await p.link(back)).toMatchObject({ save: { id: first }, keptPromise: true });
  /* Not yet shown: it is still to be kept, by this save or another. */
  const other = await p.save('가마 이야기 하나 더, another kiln', '2027-01-25T12:00:00Z', 3, { row: false });
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${back}`;
  expect(await p.link(other)).toMatchObject({ save: { id: first }, keptPromise: true });
  await t.sql`UPDATE inspirations SET memory_excluded_at=NULL WHERE id=${back}`;
  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line) VALUES (${p.profileId},${back},${LINE}) ON CONFLICT DO NOTHING`;
  await p.post(back, 'said');
  expect((await p.stored(back))?.kept).toBe(true);
  expect(await p.link(back), 'read again, it is still the one that kept it').toMatchObject({ keptPromise: true });
  const third = await p.save('도자기 가마 pottery kiln', '2027-02-01T12:00:00Z', 3);
  for (const id of [other, third]) {
    const served = await p.link(id);
    expect(served, 'a link all the same').not.toBeNull();
    expect(served, 'said once: no other save is the promise kept').not.toHaveProperty('keptPromise');
  }
});

it('what was shown is never rewritten by a later read', async () => {
  const p = await person();
  const alone = await p.save(POTTER, '2027-01-20T12:00:00Z', 3);
  await p.post(alone, 'said');
  const shown = await p.stored(alone);
  /* An older save is brought in afterwards (an import): the read now links. */
  const imported = await p.save(KILN, '2027-01-01T12:00:00Z', 3, { row: false });
  expect((await p.link(alone))?.save.id).toBe(imported);
  await p.post(alone, 'said');
  await p.post(alone, 'opened');
  expect(await p.stored(alone), 'still first of its kind, and no press on a save it never showed').toEqual(shown);
});

it('never stores or serves another person’s save, whatever their rows say', async () => {
  const p = await person(), other = await person();
  const theirs = await other.save(POTTER, '2027-01-10T12:00:00Z', 3);
  expect(await other.stored(theirs)).toEqual({ outcome: 'first_of_kind' });
  const mine = await p.save(KILN, '2027-01-20T12:00:00Z', 3);
  expect(await p.link(mine), 'nothing of mine is near').toBeNull();
  expect(await p.stored(mine)).toEqual({ outcome: 'first_of_kind' });
  await p.post(mine, 'said');
  expect(JSON.stringify(await p.stored(mine))).not.toContain(theirs);
  /* Their save cannot be reported on from my session either. */
  expect(await p.post(theirs, 'said')).toEqual({ said: false });
  expect(await other.stored(theirs), 'untouched').toEqual({ outcome: 'first_of_kind' });
  /* And a row of theirs marked as having kept MY promise takes nothing from me. */
  const first = await p.save('전혀 다른 얘기, a river walk', '2027-01-11T12:00:00Z', 5);
  await t.sql`UPDATE save_reactions SET moment=jsonb_build_object('outcome','link_only','linkedId',${first}::text,'kept',true) WHERE inspiration_id=${theirs}`;
  expect((await other.stored(theirs))?.linkedId, 'the forged row really names my save').toBe(first);
  const back = await p.save('강가 산책 river walk', '2027-01-22T12:00:00Z', 5);
  expect(await p.link(back)).toMatchObject({ save: { id: first }, keptPromise: true });
});

it('a deleted or left-out earlier save drops the link, the payoff and the stored id', async () => {
  for (const how of ['delete', 'exclude'] as const) {
    await t.truncateAll();
    const p = await person();
    const first = await p.save(POTTER, '2027-01-10T12:00:00Z', 3);
    const back = await p.save(KILN, '2027-01-20T12:00:00Z', 3);
    await p.post(back, 'said');
    expect(await p.stored(back)).toMatchObject({ linkedId: first, kept: true });
    if (how === 'delete') await t.sql`DELETE FROM inspirations WHERE id=${first}`;
    else await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${first}`;
    expect(await p.link(back), how).toBeNull();
    const after = await p.stored(back);
    expect(after, how).toEqual({ outcome: 'link_only', shownAt: expect.any(String) });
    expect(JSON.stringify((await t.sql`SELECT moment FROM save_reactions`).map((row) => row.moment)), how).not.toContain(first);
  }
});

it('erasing the account removes every stored moment', async () => {
  const p = await person(), stays = await person();
  const first = await p.save(POTTER, '2027-01-10T12:00:00Z', 3);
  const back = await p.save(KILN, '2027-01-20T12:00:00Z', 3);
  await p.post(back, 'said');
  const kept = await stays.save(POTTER, '2027-01-10T12:00:00Z', 3);
  await eraseAccount(p.accountId, { db: t.db as never });
  const left = await t.sql`SELECT profile_id, inspiration_id, moment FROM save_reactions`;
  expect(left.map((row) => row.inspiration_id)).toEqual([kept]);
  expect(JSON.stringify(left)).not.toContain(first);
  expect(JSON.stringify(left)).not.toContain(back);
  expect(JSON.stringify(left)).not.toContain(p.profileId);
});
