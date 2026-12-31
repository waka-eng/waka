/** MANY NOTES BROUGHT IN AT ONCE (2026-12-29, `brought-together.ts`): the last
 * speaks for all, the rest are read in their turn, and two of them may meet.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the reaction's provider returns one
 * scripted line (no live model), and `authMiddleware` is a fixture owner. The
 * whole-way case also gives the queue a scripted provider and one fixed vector.
 * The routes, the save's transaction, the queue and every read are real. */
import { Hono, type MiddlewareHandler } from 'hono';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { enableFixtureEmbedding2 } from '../../test/helpers/embedding2.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { BROUGHT_AT_ONCE, BROUGHT_EVERY_MINUTES, broughtWaits } from './brought-together.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type ModelProvider, type SaveReactionInput, type SignalCandidateExtractionInput } from './model-provider.js';
import { OpenRouterEmbedding2Candidate } from './openrouter-media.js';
import { drainBackgroundJobs } from './queue.js';
import { loadSaveReactionInput, writeSaveReaction } from './save-reactions.js';
import { personalHalfLifeDays } from './signal-trajectory.js';
import { savedHere } from './top-of-mind-synthesis.js';

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`brought-${++seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},'human','지민','ko-KR') RETURNING id`;
  const profileId = profile!.id as string;
  await enableFixtureEmbedding2(t, profileId);
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account!.id as string, email: 'brought@example.test' },
      profile: { id: profileId, accountId: account!.id as string, type: 'human', name: '지민', preferredLocale: 'ko-KR' } });
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const post = (body: object, key: string = randomUUID()) => app.request('/api/inspirations', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(body) });
  const save = async (text: string, more: object = {}) => { const res = await post({ text, kind: 'note', source: 'app', ...more }); expect(res.status).toBe(201); return ((await res.json()) as { inspiration: { id: string } }).inspiration.id; };
  const jobs = async () => await t.sql`SELECT type::text, coalesce(payload->>'inspirationId', payload->>'sourceId') AS about, round(extract(epoch FROM run_after - now()) / 60)::int AS minutes
    FROM background_jobs WHERE profile_id=${profileId} ORDER BY created_at` as unknown as Array<{ type: string; about: string | null; minutes: number }>;
  const reaction = async (id: string) => (await app.request(`/api/inspirations/${id}/reaction`)).json() as Promise<{ phase: string; comparing?: true; link?: { save: { id: string }; why: string } }>;
  return { profileId, post, save, jobs, reaction };
}
const MANY = { arrivedVia: 'import', oneOfMany: true };

describe('many brought in at once', () => {
  it('ask for one thought and one guess between them, whatever they are', async () => {
    const me = await person();
    for (let n = 1; n < 30; n += 1) await me.save(`오래된 메모 ${'가나다라마바사아자차'[n % 10]} ${n}`, MANY);
    const last = await me.save('마지막으로 가져온 메모', { arrivedVia: 'import' });
    const jobs = await me.jobs();
    expect(jobs.filter(job => job.type === 'react_to_save').map(job => job.about)).toEqual([last]);
    expect(jobs.filter(job => job.type === 'generate_hunch')).toHaveLength(1);
    expect(jobs.filter(job => job.type === 'derive_signals'), 'each is still read').toHaveLength(30);
  });

  it('the rest are read in their turn, with all each asks for, and what is written next is read now', async () => {
    const me = await person(), them = await person();
    const ids: string[] = [];
    for (let n = 1; n <= 9; n += 1) ids.push(await me.save(`가져온 메모 ${n}번째 이야기`, MANY));
    const waits = async (id: string) => [...new Set((await me.jobs()).filter(job => job.about === id && ['derive_signals', 'index_embedding'].includes(job.type)).map(job => job.minutes))];
    /* (The fixture's own index rows are put a year off by its helper only when made; these are new.) */
    for (const [at, id] of ids.entries()) expect(await waits(id), `the ${at + 1}th`).toEqual([broughtWaits(at + 1)]);
    expect(broughtWaits(BROUGHT_AT_ONCE)).toBe(0);
    expect(broughtWaits(BROUGHT_AT_ONCE + 2)).toBe(2 * BROUGHT_EVERY_MINUTES);
    expect(await waits(await me.save('방금 새로 쓴 생각')), 'their own words wait for nothing').toEqual([0]);
    /* Somebody else's import is not in this one's line. */
    const theirs = await them.save('다른 사람의 메모', MANY);
    expect((await them.jobs()).filter(job => job.about === theirs).every(job => job.minutes === 0)).toBe(true);
  });

  it('two of them may meet, and it is said that they are being looked at together', async () => {
    const me = await person();
    for (const text of ['우체국 앞 벚나무', '새로 산 양말', '버스 창가 자리']) await me.save(text, MANY);
    const soup = await me.save('국은 눈을 감고 간을 봐야 맛을 안다', MANY);
    const guitar = await me.save('기타는 불을 끄고 조율하면 더 잘 들린다', { arrivedVia: 'import' });
    /* Nobody has read any of the four yet (`beingRead`): none is handed to its line, and nothing says that they are compared. */
    expect(await me.reaction(guitar)).not.toHaveProperty('comparing');
    expect((await loadSaveReactionInput(t.db as never, me.profileId, guitar))!.input.recent).toEqual([]);
    await t.sql`UPDATE inspirations SET tender=false, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${soup}) WHERE id=${soup}`;
    expect(await me.reaction(guitar)).toMatchObject({ phase: 'pending', comparing: true });
    const line = '국도 기타도, 눈을 쉬게 하면 더 잘 느껴져요.';
    expect(await writeSaveReaction(t.db as never, { reactToSave: async input => {
      expect(input.recent.map(row => row.id)).toContain(soup);
      return { line, anchor: '기타', connectsTo: [soup], links: [{ to: soup, line }], readings: [], why: null, stance: null, ask: null, tender: false } as never;
    } }, { profileId: me.profileId, inspirationId: guitar })).toBe('written');
    await t.sql`UPDATE background_jobs SET status='succeeded' WHERE profile_id=${me.profileId}`;
    expect(await me.reaction(guitar)).toMatchObject({ phase: 'ready', link: { save: { id: soup }, why: line } });
  });

  /* Nothing here is set by hand (2026-12-30): each is judged by its own reading, in its turn. No line is written from one before that,
     so the last of an import has none with the ones still waiting, and what they save after can. */
  it('no pair is written with one whose turn to be read has not come, and one is with the next save after it has', async () => {
    const url = new URL(process.env.DB_CONNECTION_URL!), before = process.env.DB_CONNECTION_URL!;
    url.searchParams.set('options', `-c search_path=${t.schemaName}`);
    process.env.DB_CONNECTION_URL = url.toString();
    vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
    const embed = vi.spyOn(OpenRouterEmbedding2Candidate.prototype, 'embed').mockResolvedValue([1, ...Array<number>(767).fill(0)]);
    const line = '국도 기타도, 눈을 쉬게 하면 더 잘 느껴져요.';
    let soup = '';
    const read: string[] = [], handed: boolean[] = [];
    setDefaultModelProviderForTests({
      reactToSave: async (input: SaveReactionInput) => {
        const known = input.recent.some(row => row.id === soup);
        handed.push(known);
        if (!known) return { line: '저장했네요, 좋아요.', anchor: '기타', connectsTo: [], links: [], readings: [], why: null, stance: null, ask: null, tender: false };
        return { line, anchor: '기타', connectsTo: [soup], links: [{ to: soup, line }], readings: [], why: null, stance: null, ask: null, tender: false };
      },
      extractSignalCandidates: async (input: SignalCandidateExtractionInput) => { read.push(input.inspiration.text); return { statements: [], category: null, tender: false }; },
    } as unknown as ModelProvider);
    try {
      const me = await person();
      for (let n = 1; n <= BROUGHT_AT_ONCE; n += 1) await me.save(`가져온 메모 ${n}번째 이야기`, MANY);
      soup = await me.save('국은 눈을 감고 간을 봐야 맛을 안다', MANY);
      const guitar = await me.save('기타는 불을 끄고 조율하면 더 잘 들린다', { arrivedVia: 'import' });
      const drain = async (minutes: number) => { for (let n = 0; n < 6; n += 1) await drainBackgroundJobs({ limit: 20, now: new Date(Date.now() + minutes * 60_000 + 1000) }); };
      await drain(0);
      expect(read.some(text => text.includes('기타는'))).toBe(true);
      expect(read.some(text => text.includes('국은')), 'its turn has not come').toBe(false);
      expect((await me.reaction(guitar)).link ?? null).toBeNull(); expect(handed).not.toContain(true);
      await drain(BROUGHT_EVERY_MINUTES);
      expect(read.some(text => text.includes('국은'))).toBe(true);
      expect((await me.reaction(guitar)).link ?? null).toBeNull();
      const again = await me.save('기타는 불을 끄고 조율하면 정말 더 잘 들린다', { arrivedVia: 'import' });
      await drain(0);
      expect(handed.at(-1)).toBe(true);
      expect(await me.reaction(again)).toMatchObject({ phase: 'ready', link: { save: { id: soup }, why: line } });
    } finally {
      setDefaultModelProviderForTests(null); embed.mockRestore(); vi.unstubAllEnvs(); process.env.DB_CONNECTION_URL = before;
    }
  });

  it('does not make everything they saved here fade faster', async () => {
    const me = await person();
    for (let n = 0; n < 6; n += 1) await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${me.profileId},${`한 주에 하나 ${n}`},now()-${n * 7}*interval '1 day')`;
    const usual = personalHalfLifeDays(await savedHere(t.db as never, me.profileId));
    for (let n = 0; n < 12; n += 1) await me.save(`가져온 것 ${n}`, MANY);
    expect(personalHalfLifeDays(await savedHere(t.db as never, me.profileId))).toBe(usual);
    expect(usual).toBe(30);
  });

  it('is only ever said of what is brought in', async () => {
    const me = await person();
    expect((await me.post({ text: '그냥 쓴 메모', oneOfMany: true })).status).toBe(400);
    expect((await me.post({ text: '그냥 쓴 메모', arrivedVia: 'chat', oneOfMany: true })).status).toBe(400);
  });
});
