/** WHAT THE MOMENT AFTER A SAVE CAME TO, KEPT FOR THE SAVE, AND THE PROMISE
 * KEPT (founder, 2026-12-26: "i dont want to kill those expectations and
 * anticipation with nothing found every time").
 *
 * A first-of-its-kind save is told it will be kept close. Its outcome is
 * stored for the save (`save_moments`, migration 0130), so the later save
 * that links back to it is served `keptPromise`, once. Here: what is stored
 * and when, that no words are stored, that a shown moment is never
 * rewritten, and the scope rules: only the person's own saves, a deleted or
 * left-out save drops the link, the payoff and the stored id, and erasing
 * the account removes all of it.
 *
 * WITHOUT A LINE (the second half): the moment does not need the model's
 * line. A first of its kind the screen reports before the job has written
 * anything is kept then; it stays one when a question attaches afterwards;
 * and when the call fails or its line is refused twice, the promise is
 * still made and a later save still keeps it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the vectors are synthetic unit axes
 * put through the real indexer with a fixture client and policy (no live
 * embedding model), the route's `authMiddleware` is a fixture owner, and
 * for the cases that run the real job the model provider's `reactToSave` is
 * a recorded fake (no live model) that fails or answers a line the checks
 * refuse. The reads, the writes, the routes, the queue drain, the triggers,
 * the foreign keys, the 0130 copy and the erasure are real. Words mix
 * Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { enableFixtureEmbedding2 } from '../../test/helpers/embedding2.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { eraseAccount } from './account-erasure.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { ensureInspirationEmbedding } from './inspiration-embeddings.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type ModelProvider, type SaveReactionInput, type SaveReactionResult } from './model-provider.js';
import { drainBackgroundJobs, enqueueSaveReaction } from './queue.js';
import { readStoredMoment, recordSaveMoment } from './save-moment.js';

let t: TestDatabase, seq = 0, originalUrl: string;
/* The recorded model: each case says what it does. Never a live call. */
const react = vi.fn<(input: SaveReactionInput) => Promise<SaveReactionResult>>();
beforeAll(async () => {
  t = await createTestDatabase();
  /* The job reads through `getDb()`: pointed at this suite's own schema. */
  originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => {
  await t.truncateAll(); react.mockReset();
  setDefaultModelProviderForTests({ reactToSave: react } as unknown as ModelProvider);
});
afterAll(async () => { setDefaultModelProviderForTests(null); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });
/** Every stored moment, as text: what no word and no stranger's id may be in. */
const everyMoment = async () => JSON.stringify(await t.sql`SELECT * FROM save_moments`);
/** Run only the reaction jobs, as the worker would right after the save. */
async function runReactions() {
  await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day' WHERE type <> 'react_to_save'`;
  return drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 1000) });
}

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
    /* Judged by a reader as nothing to leave alone, as one is once its line is written. */
    await t.sql`UPDATE inspirations SET tender=false, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${id}) WHERE id=${id}`;
    await ensureInspirationEmbedding({ db: t.db as never, profileId, inspirationId: id, client: { model: EMBEDDING_2_SPACE.id, embed: async () => axis(about) } });
    if (opts.row !== false) {
      await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,question,options) VALUES (${profileId},${id},${LINE},${opts.ask ? 'Alone, or at night?' : null},${opts.ask ? ['Working alone', 'The night hours'] : []})`;
      await recordSaveMoment(t.db as never, profileId, id);
    }
    return id;
  };
  const link = async (id: string) => ((await (await app.request(`/api/inspirations/${id}/reaction`)).json()) as { link?: Link }).link ?? null;
  const post = async (id: string, act: 'said' | 'opened') => (await app.request(`/api/inspirations/${id}/reaction/${act}`, { method: 'POST' })).json();
  const served = async (id: string) => (await app.request(`/api/inspirations/${id}/reaction`)).json() as Promise<{ phase: string; outcome?: string | null; candidates?: unknown[]; link?: Link; ask?: unknown }>;
  const stored = async (id: string) => readStoredMoment(t.db as never, profileId, id) as Promise<Record<string, unknown> | null>;
  /** The job the save itself asks for, as the capture route enqueues it. */
  const ask = async (id: string) => { await enqueueSaveReaction(profileId, id, t.db as never); };
  /** The line lands, as the job writes it and then keeps the moment. */
  const lineLands = async (id: string, opts: { ask?: boolean } = {}) => {
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,question,options) VALUES (${profileId},${id},${LINE},${opts.ask ? 'Alone, or at night?' : null},${opts.ask ? ['Working alone', 'The night hours'] : []})`;
    await recordSaveMoment(t.db as never, profileId, id);
  };
  return { accountId: account!.id as string, profileId, save, link, post, stored, served, ask, lineLands };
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
  const all = await everyMoment();
  for (const words of ['potter', 'kiln', '가마', 'night']) expect(all).not.toContain(words);
  /* And there is nowhere to put any: the one text column is the closed word. */
  expect((await t.sql`SELECT column_name FROM information_schema.columns WHERE table_schema=${t.schemaName} AND table_name='save_moments' AND data_type NOT IN ('uuid','boolean','timestamp with time zone')`)
    .map((row) => row.column_name)).toEqual(['outcome']);
  await expect(t.sql`UPDATE save_moments SET outcome=${POTTER} WHERE inspiration_id=${first}`).rejects.toThrow(/save_moments_outcome_check/);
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
  /* The database itself refuses it: an earlier save is held to the row's
     own profile, so a stranger's id cannot be stored by any writer. */
  await expect(t.sql`UPDATE save_moments SET outcome='link_only', linked_id=${first}, kept=true WHERE inspiration_id=${theirs}`).rejects.toThrow(/save_moments_linked_fk/);
  await expect(t.sql`UPDATE save_moments SET linked_id=${theirs} WHERE inspiration_id=${first}`).rejects.toThrow(/save_moments_linked_fk/);
  expect(await other.stored(theirs), 'untouched').toEqual({ outcome: 'first_of_kind' });
  expect(await everyMoment()).not.toContain(`"linked_id":"`);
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
    expect(await everyMoment(), how).not.toContain(first);
  }
});

it('erasing the account removes every stored moment', async () => {
  const p = await person(), stays = await person();
  const first = await p.save(POTTER, '2027-01-10T12:00:00Z', 3);
  const back = await p.save(KILN, '2027-01-20T12:00:00Z', 3);
  await p.post(back, 'said');
  const kept = await stays.save(POTTER, '2027-01-10T12:00:00Z', 3);
  await eraseAccount(p.accountId, { db: t.db as never });
  expect((await t.sql`SELECT inspiration_id FROM save_reactions`).map((row) => row.inspiration_id)).toEqual([kept]);
  const left = await t.sql`SELECT * FROM save_moments`;
  expect(left.map((row) => row.inspiration_id)).toEqual([kept]);
  expect(JSON.stringify(left)).not.toContain(first);
  expect(JSON.stringify(left)).not.toContain(back);
  expect(JSON.stringify(left)).not.toContain(p.profileId);
});

/* ═══ WITHOUT A LINE (2026-12-26) ═══════════════════════════════════════
   "Nothing like this yet. I'll keep it close." is said from the cheap check,
   with no model, so it is said whether or not a line ever lands. */

it('a first of its kind the screen reports before the job has written anything is kept then, with its time', async () => {
  const p = await person();
  const first = await p.save(POTTER, '2027-01-10T12:00:00Z', 3, { row: false });
  await p.ask(first);
  expect(await p.served(first), 'still being written: the cheap check already says nothing is like it').toEqual({ phase: 'pending', candidates: [] });
  expect(await p.stored(first)).toBeNull();
  await p.post(first, 'said');
  const shown = await p.stored(first);
  expect(shown).toEqual({ outcome: 'first_of_kind', shownAt: expect.stringMatching(/^20\d\d-/) });
  expect(await t.sql`SELECT 1 FROM save_reactions`, 'no line exists yet').toHaveLength(0);
  /* The line lands afterwards: what was shown stays as it was. */
  await p.lineLands(first);
  expect(await p.stored(first)).toEqual(shown);
});

it('what the person saw wins: shown as the first of its kind, it stays one when a question attaches after', async () => {
  const p = await person();
  const first = await p.save(POTTER, '2027-01-10T12:00:00Z', 3, { row: false });
  await p.post(first, 'said');
  const shown = await p.stored(first);
  expect(shown).toMatchObject({ outcome: 'first_of_kind', shownAt: expect.any(String) });
  await p.lineLands(first, { ask: true });
  expect((await p.served(first)).ask, 'the question is really open').toMatchObject({ question: 'Alone, or at night?' });
  expect(await p.stored(first), 'not rewritten to none').toEqual(shown);
  await p.post(first, 'said');
  expect(await p.stored(first)).toEqual(shown);
  /* And the promise it was told is kept by the save that comes back. */
  const back = await p.save(KILN, '2027-01-20T12:00:00Z', 3);
  expect(await p.link(back)).toMatchObject({ save: { id: first }, keptPromise: true });
  /* The other order is unchanged: a question already standing when the
     screen reports is what was seen, and makes no promise. */
  const asked = await p.save('전혀 다른 얘기, a river walk', '2027-01-11T12:00:00Z', 5, { ask: true });
  await p.post(asked, 'said');
  expect(await p.stored(asked)).toEqual({ outcome: 'none', shownAt: expect.any(String) });
});

it('the call fails: the promise is still made, and a later save still keeps it, once', async () => {
  const p = await person();
  react.mockRejectedValue(new Error('synthetic provider failure'));
  const first = await p.save(POTTER, '2027-01-10T12:00:00Z', 3, { row: false });
  await p.ask(first);
  await p.post(first, 'said');
  expect((await runReactions()).failed).toBe(0);
  expect(react).toHaveBeenCalledTimes(1);
  expect(await t.sql`SELECT 1 FROM save_reactions`, 'no line was written').toHaveLength(0);
  expect(await p.served(first)).toEqual({ phase: 'none', outcome: 'first_of_kind', link: null });
  expect(await p.stored(first)).toEqual({ outcome: 'first_of_kind', shownAt: expect.any(String) });

  const back = await p.save(KILN, '2027-01-20T12:00:00Z', 3);
  expect(await p.link(back)).toMatchObject({ save: { id: first }, keptPromise: true });
  await p.post(back, 'said');
  expect(await p.stored(back)).toEqual({ outcome: 'link_only', linkedId: first, kept: true, shownAt: expect.any(String) });
  const third = await p.save('도자기 가마 pottery kiln', '2027-02-01T12:00:00Z', 3);
  expect(await p.link(third), 'said once').not.toHaveProperty('keptPromise');
  expect(await p.link(third)).toMatchObject({ save: { id: first } });
});

it('the call fails with the screen closed: the job itself keeps the outcome, so the promise can still be kept', async () => {
  const p = await person();
  react.mockRejectedValue(new Error('synthetic provider failure'));
  const first = await p.save(POTTER, '2027-01-10T12:00:00Z', 3, { row: false });
  await p.ask(first);
  await runReactions();
  expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(0);
  expect(await p.stored(first), 'known, and not reported shown').toEqual({ outcome: 'first_of_kind' });
  /* The same when its line is refused twice (a line that cites the save
     itself is refused, asked for once more, and refused again). */
  react.mockReset();
  react.mockImplementation(async (input) => ({ line: 'Another river walk?', connectsTo: [input.save.id], anchor: 'river' }));
  const walk = await p.save('전혀 다른 얘기, a river walk', '2027-01-11T12:00:00Z', 5, { row: false });
  await p.ask(walk);
  await runReactions();
  expect(react).toHaveBeenCalledTimes(2);
  expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(0);
  expect(await p.stored(walk)).toEqual({ outcome: 'first_of_kind' });
  for (const [earlier, words, about] of [[first, KILN, 3], [walk, '강가 산책 river walk', 5]] as const) {
    const back = await p.save(words, '2027-01-20T12:00:00Z', about);
    expect(await p.link(back)).toMatchObject({ save: { id: earlier }, keptPromise: true });
  }
});

it('a report with nothing to show freezes nothing, and a save out of memory or not theirs is never written', async () => {
  const p = await person(), other = await person();
  /* Its meaning is not read yet: nothing is known, so nothing was shown. */
  const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${p.profileId},${POTTER},'2027-01-10T12:00:00Z') RETURNING id`;
  const early = row!.id as string;
  await p.post(early, 'said');
  expect(await p.stored(early)).toEqual({ outcome: 'none' });
  await ensureInspirationEmbedding({ db: t.db as never, profileId: p.profileId, inspirationId: early, client: { model: EMBEDDING_2_SPACE.id, embed: async () => axis(3) } });
  await p.post(early, 'said');
  expect(await p.stored(early), 'now it is known, and shown').toEqual({ outcome: 'first_of_kind', shownAt: expect.any(String) });
  /* Left out of memory: its own moment goes, and none is written again. */
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${early}`;
  expect(await p.stored(early)).toBeNull();
  await p.post(early, 'said');
  await p.post(early, 'opened');
  await recordSaveMoment(t.db as never, p.profileId, early, 'shown');
  expect(await p.stored(early)).toBeNull();
  /* Another person's save, asked for under my profile: nothing. */
  const theirs = await other.save(KILN, '2027-01-12T12:00:00Z', 3, { row: false });
  await recordSaveMoment(t.db as never, p.profileId, theirs, 'shown');
  await p.post(theirs, 'opened');
  expect(await t.sql`SELECT 1 FROM save_moments`).toHaveLength(0);
  /* Deleted: the moment goes with its save. */
  const gone = await p.save('강가 산책 river walk', '2027-01-13T12:00:00Z', 5, { row: false });
  await p.post(gone, 'said');
  expect(await p.stored(gone)).not.toBeNull();
  await t.sql`DELETE FROM inspirations WHERE id=${gone}`;
  expect(await t.sql`SELECT 1 FROM save_moments`).toHaveLength(0);
});

it('what 0128 had stored on the line is copied across by 0130, its own scope rules held', async () => {
  const p = await person(), other = await person();
  const mk = async (profileId: string, text: string, at: string, moment: Record<string, unknown> | null) => {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${at}::timestamptz) RETURNING id`;
    await t.sql`UPDATE inspirations SET tender=false, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${row!.id}) WHERE id=${row!.id}`;
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,moment) VALUES (${profileId},${row!.id},${LINE},${moment === null ? null : JSON.stringify(moment)}::text::jsonb)`;
    return row!.id as string;
  };
  const theirs = await mk(other.profileId, KILN, '2027-01-09T12:00:00Z', { outcome: 'first_of_kind' });
  const first = await mk(p.profileId, POTTER, '2027-01-10T12:00:00Z', { outcome: 'first_of_kind', shownAt: '2027-01-10T12:00:05.000Z' });
  const back = await mk(p.profileId, KILN, '2027-01-20T12:00:00Z', { outcome: 'link_only', linkedId: first, kept: true, shownAt: '2027-01-20T12:00:05.000Z', openedAt: '2027-01-20T12:00:09.000Z' });
  const forged = await mk(p.profileId, '강가 산책 river walk', '2027-01-21T12:00:00Z', { outcome: 'link_only', linkedId: theirs, kept: true });
  const before = await mk(p.profileId, '도자기 pottery', '2027-01-22T12:00:00Z', null);
  const odd = await mk(p.profileId, '가마 another kiln', '2027-01-23T12:00:00Z', { outcome: POTTER, linkedId: 'not an id' });
  const copy = readFileSync(fileURLToPath(new URL('../../../../drizzle/migrations/0130_save_moments.sql', import.meta.url)), 'utf8').split('--> statement-breakpoint').at(-1)!;
  expect(copy).toContain('INSERT INTO "save_moments"');
  for (let run = 0; run < 2; run += 1) await t.sql.unsafe(copy);
  expect(await p.stored(first)).toEqual({ outcome: 'first_of_kind', shownAt: '2027-01-10T12:00:05.000Z' });
  expect(await p.stored(back)).toEqual({ outcome: 'link_only', linkedId: first, kept: true, shownAt: '2027-01-20T12:00:05.000Z', openedAt: '2027-01-20T12:00:09.000Z' });
  expect(await p.stored(forged), 'a stranger’s id is not carried over').toEqual({ outcome: 'link_only' });
  expect(await p.stored(before)).toBeNull();
  expect(await p.stored(odd), 'not one of the closed words: left behind').toBeNull();
  expect(await other.stored(theirs)).toEqual({ outcome: 'first_of_kind' });
  expect(await everyMoment()).not.toContain('potter');
});

it('editing a save takes its line and leaves its moment: the promise it was told still stands', async () => {
  const p = await person();
  const first = await p.save(POTTER, '2027-01-10T12:00:00Z', 3);
  await p.post(first, 'said');
  const shown = await p.stored(first);
  await t.sql`UPDATE inspirations SET text=${`${POTTER} Every week.`} WHERE id=${first}`;
  expect(await t.sql`SELECT 1 FROM save_reactions`, 'the line quoted the old words').toHaveLength(0);
  expect(await p.stored(first)).toEqual(shown);
  /* Its new words are judged and read by meaning again, as they are after an edit. */
  await t.sql`UPDATE inspirations SET tender=false, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${first}) WHERE id=${first}`;
  await ensureInspirationEmbedding({ db: t.db as never, profileId: p.profileId, inspirationId: first, client: { model: EMBEDDING_2_SPACE.id, embed: async () => axis(3) } });
  const back = await p.save(KILN, '2027-01-20T12:00:00Z', 3);
  expect(await p.link(back)).toMatchObject({ save: { id: first }, keptPromise: true });
});
