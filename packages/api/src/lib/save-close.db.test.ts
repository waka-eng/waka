/** WHAT A SAVE IS CLOSE TO, right after it is made (founder, 2026-12-26).
 *
 * On the fifth day of a busy week, a save from the first day is out of the
 * newest eight and too recent to be an echo: it is now among what the line may
 * notice, in the same eight excerpts. And the save itself names the earlier
 * ones it is close to: those its line cited first, then the nearest by
 * meaning, three at most, never one saved later, left out of memory, or
 * somebody else's.
 *
 * THE MOMENT AFTER A SAVE HAS THREE ENDINGS (founder, 2026-12-26: "Light
 * while it looks, but also if it found nothing, make clear what happened"):
 * the cheap check by stored vectors says at once whether there is anything
 * to look through; the looking ends in the earlier save with its line, in
 * the nearest earlier save alone, or in "nothing like this yet".
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the vectors are synthetic unit axes
 * put through the real indexer with a fixture client and policy (no live
 * embedding model), the search handed to the reaction names what is near for
 * the same reason, and the route's `authMiddleware` is a fixture owner. The
 * scan, the reads, the routes and the SQL are real. Words mix Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableFixtureEmbedding2 } from '../../test/helpers/embedding2.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { ensureInspirationEmbedding } from './inspiration-embeddings.js';
import type { AuthEnv } from './middleware.js';
import { enqueueSaveReaction } from './queue.js';
import { CLOSE_SAVES_SHOWN } from './save-close.js';
import { loadSaveReactionInput, SAVE_REACTION_RECENT } from './save-reactions.js';

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });

const axis = (n: number) => Array.from({ length: 768 }, (_, i) => (i === n ? 1 : 0));
async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`close-${++seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account!.id},'human','지민') RETURNING id`;
  const profileId = profile!.id as string;
  await enableFixtureEmbedding2(t, profileId);
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account!.id as string, email: 'close@example.test' },
      profile: { id: profileId, accountId: account!.id as string, type: 'human', name: '지민', preferredLocale: 'ko-KR' } });
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const save = async (text: string, at: string, about?: number) => {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${at}::timestamptz) RETURNING id`;
    if (about !== undefined) await ensureInspirationEmbedding({ db: t.db as never, profileId, inspirationId: row!.id as string, client: { model: EMBEDDING_2_SPACE.id, embed: async () => axis(about) } });
    return row!.id as string;
  };
  const close = async (id: string) => { const res = await app.request(`/api/inspirations/${id}/close`); return { status: res.status, saves: ((await res.json()) as { saves?: Array<{ id: string; words: string }> }).saves }; };
  const moment = async (id: string) => (await app.request(`/api/inspirations/${id}/reaction`)).json() as Promise<{ phase: string; candidates?: Array<{ id: string }>; outcome?: string | null; link?: { save: { id: string; words: string }; why: string | null } | null; ask?: unknown }>;
  const post = async (id: string, act: 'said' | 'opened') => (await app.request(`/api/inspirations/${id}/reaction/${act}`, { method: 'POST' })).json();
  return { profileId, save, close, moment, post };
}

it('on the fifth day, what was saved on the first is offered to the line, in the same eight', async () => {
  const p = await person();
  const first = await p.save('작은 팀이 더 빨리 배운다', '2027-01-23T02:00:00Z');
  const later: string[] = [];
  for (let i = 0; i < 12; i += 1) later.push(await p.save(`다른 얘기 other ${i}`, `2027-01-${24 + Math.floor(i / 4)}T0${1 + (i % 4)}:00:00Z`));
  const now = await p.save('Three people shipped this', '2027-01-27T02:00:00Z');
  const near = [{ id: later[11]!, createdAt: new Date('2027-01-26T04:00:00Z') }, { id: first, createdAt: new Date('2027-01-23T02:00:00Z') }];
  const read = async (found: typeof near) => (await loadSaveReactionInput(t.db as never, p.profileId, now, async () => ({ older: [], near: found })))!.input.recent.map((row) => row.id);
  expect(await read([])).not.toContain(first);
  const offered = await read(near);
  expect(offered).toHaveLength(SAVE_REACTION_RECENT);
  expect(offered).toEqual([...later.slice(5).reverse(), first]);
});

it('names what its line cited, then the nearest by meaning; three at most, earlier, in memory and mine', async () => {
  const p = await person(), other = await person();
  const cited = await p.save('할머니의 장보기 메모', '2027-01-20T00:00:00Z', 5);
  const near: string[] = [];
  for (let i = 0; i < 3; i += 1) near.push(await p.save(`small team ${i} 작은 팀`, `2027-01-2${1 + i}T00:00:00Z`, 0));
  await p.save('전혀 다른 얘기', '2027-01-24T00:00:00Z', 1);
  const now = await p.save('Three people shipped this', '2027-01-25T00:00:00Z', 0);
  const after = await p.save('later, 같은 얘기', '2027-01-26T00:00:00Z', 0);
  await other.save('someone else, 작은 팀', '2027-01-22T00:00:00Z', 0);

  const byMeaning = (await p.close(now)).saves!;
  expect(byMeaning.map((row) => row.id).sort()).toEqual([...near].sort());
  expect(byMeaning.map((row) => row.words)).toContain('small team 0 작은 팀');
  expect(byMeaning.map((row) => row.id)).not.toContain(after);

  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${now},'셋이서 만들었네요',${[cited]})`;
  const withLine = (await p.close(now)).saves!;
  expect(withLine).toHaveLength(CLOSE_SAVES_SHOWN);
  expect(withLine[0]!.id).toBe(cited);

  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${near[1]!}`;
  expect((await p.close(now)).saves!.map((row) => row.id)).not.toContain(near[1]);
  expect((await other.close(now)).saves, "another person's save names nothing").toEqual([]);
});

it('a save whose meaning is not read yet names nothing, and does not fail', async () => {
  const p = await person();
  await p.save('작은 팀', '2027-01-20T00:00:00Z', 0);
  expect(await p.close(await p.save('방금 저장', '2027-01-25T00:00:00Z'))).toEqual({ status: 200, saves: [] });
});

describe('the moment after a save: a cheap check first, and three endings', () => {
  const POTTER = 'A potter in Icheon who fires her kiln only at night, alone.';
  const BAKER = 'The baker on our street starts the ovens before anyone is awake.';
  const WHY = 'The potter at her kiln and the baker at the ovens both work while others sleep.';
  const waiting = (p: Awaited<ReturnType<typeof person>>, id: string) => enqueueSaveReaction(p.profileId, id, t.db as never);

  it('while the line is written: not known, nothing like it, or the saves it is looking through', async () => {
    const p = await person();
    const unread = await p.save(POTTER, '2027-01-25T12:00:00Z');
    await waiting(p, unread);
    expect(await p.moment(unread), 'its meaning is not read yet').toEqual({ phase: 'pending' });

    const alone = await p.save('전혀 다른 얘기', '2027-01-25T13:00:00Z', 7);
    await waiting(p, alone);
    expect(await p.moment(alone), 'nothing like it: no saves to look through').toEqual({ phase: 'pending', candidates: [] });

    const old = await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    const today = await p.save('The baker, ovens lit at three.', '2027-01-26T08:00:00Z', 0);
    const sitting = await p.save('A baker and the ovens, once more.', '2027-01-26T11:45:00Z', 0);
    const now = await p.save(POTTER, '2027-01-26T12:00:00Z', 0);
    await p.save('나중에 저장한 가마', '2027-01-27T12:00:00Z', 0);
    await waiting(p, now);
    const looking = await p.moment(now);
    expect(looking.phase).toBe('pending');
    expect(looking.candidates!.map((row) => row.id), 'the old one first, never the same sitting or a later save').toEqual([old, today]);
    expect(looking.candidates!.map((row) => row.id)).not.toContain(sitting);
  });

  it('ends in the earlier save with its line when the line is held to both saves', async () => {
    const p = await person();
    const baker = await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    const now = await p.save(POTTER, '2027-01-26T12:00:00Z', 0);
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to,question,options) VALUES (${p.profileId},${now},${WHY},${[baker]},'The potter alone, or the kiln at night?',${['Working alone', 'The night hours']})`;
    expect(await p.moment(now)).toEqual({ phase: 'ready', outcome: 'link_with_why', ask: null, link: { why: WHY, save: { id: baker, words: BAKER, photoId: null, savedAt: '2026-12-01T12:00:00.000Z' } } });
  });

  it('ends in the nearest earlier save alone when no line stood, or no line was ever written', async () => {
    const p = await person();
    const baker = await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    const refused = await p.save(POTTER, '2027-01-26T12:00:00Z', 0);
    /* The reaction's own line, with nothing of the baker in it: not a why. */
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,question,options) VALUES (${p.profileId},${refused},'A potter firing her kiln at night.','The potter alone, or the kiln at night?',${['Working alone', 'The night hours']})`;
    const sent = await p.moment(refused);
    expect(sent).toEqual({ phase: 'ready', outcome: 'link_only', ask: null, link: { why: null, save: { id: baker, words: BAKER, photoId: null, savedAt: '2026-12-01T12:00:00.000Z' } } });
    expect(JSON.stringify(sent), 'the unheld line is never sent').not.toContain('firing');
    /* The model failed or timed out: no row at all, and the job is over. */
    const failed = await p.save(POTTER, '2027-01-27T12:00:00Z', 0);
    expect(await p.moment(failed)).toMatchObject({ phase: 'none', outcome: 'link_only', link: { why: null, save: { id: baker } } });
  });

  it('says it is the first of its kind when nothing is near, and when the one candidate is gone or from this sitting', async () => {
    const p = await person();
    const first = await p.save(POTTER, '2027-01-26T12:00:00Z', 3);
    expect(await p.moment(first)).toEqual({ phase: 'none', outcome: 'first_of_kind', link: null });
    const ask = { question: 'The potter alone, or the kiln at night?', options: ['Working alone', 'The night hours'] };
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,question,options) VALUES (${p.profileId},${first},'A potter firing her kiln at night.',${ask.question},${ask.options})`;
    expect(await p.moment(first), 'with no earlier save, the question may stand').toEqual({ phase: 'ready', outcome: 'first_of_kind', link: null, ask });

    const sitting = await p.save('도예가의 가마', '2027-01-26T12:10:00Z', 3);
    expect((await p.moment(sitting)).outcome, 'only this sitting is near').toBe('first_of_kind');
    const later = await p.save('도예가 이야기 하나 더', '2027-01-28T12:00:00Z', 3);
    expect([first, sitting], 'two days on, either is an earlier save').toContain((await p.moment(later)).link?.save.id);
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id IN (${first},${sitting})`;
    expect(await p.moment(later), 'the candidates left memory meanwhile').toEqual({ phase: 'none', outcome: 'first_of_kind', link: null });
  });

  it('says nothing at all when the save itself was never read by meaning', async () => {
    const p = await person();
    await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    expect(await p.moment(await p.save(POTTER, '2027-01-26T12:00:00Z'))).toEqual({ phase: 'none' });
  });

  it('counts each ending as it is shown, and the press on the earlier save, with no id', async () => {
    const p = await person();
    const baker = await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    const only = await p.save(POTTER, '2027-01-26T12:00:00Z', 0), first = await p.save('전혀 다른 얘기', '2027-01-27T12:00:00Z', 5);
    const wrote = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      expect(await p.post(only, 'said')).toEqual({ said: false });
      expect(await p.post(only, 'opened')).toEqual({ opened: true });
      expect(await p.post(first, 'said')).toEqual({ said: false });
      expect(await p.post(first, 'opened')).toEqual({ opened: false });
      const lines = wrote.mock.calls.map((call) => String(call[0])).filter((text) => text.includes('"save_moment"'));
      expect(lines.map((text) => { const { act, outcome } = JSON.parse(text) as { act: string; outcome: string }; return `${act} ${outcome}`; }))
        .toEqual(['shown link_only', 'opened link_only', 'shown first_of_kind']);
      for (const id of [baker, only, first, p.profileId]) expect(lines.join('')).not.toContain(id);
    } finally { wrote.mockRestore(); }
  });
});
