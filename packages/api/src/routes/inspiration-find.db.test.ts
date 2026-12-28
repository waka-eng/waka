/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies a fixture
 * principal. The search, its order, its pages and its ownership run on
 * disposable Postgres; no model or embedder is given, so none is asked. */
import { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createInspirationsRoutes } from './inspirations.js';
import type { AuthEnv } from '../lib/middleware.js';

let t: TestDatabase, sequence = 0;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });
type Row = { id: string; textPreview: string; foundBy?: string; heard?: string };
type Page = { inspirations: Row[]; total?: number; nextCursor?: string };
async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`find-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account!.id},'human','Reader') RETURNING id`;
  const app = new Hono<AuthEnv>(); app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never,
    authMiddleware: async (c, next) => { c.set('session', { sessionId: randomUUID(), account: { id: account!.id, email: 'reader@example.test' },
      profile: { id: profile!.id, accountId: account!.id, type: 'human', name: 'Reader', preferredLocale: 'ko-KR' } }); await next(); } }));
  const ask = async (params: Record<string, string>) => app.request(`/api/inspirations?${new URLSearchParams(params)}`);
  return { profileId: profile!.id as string, ask,
    save: async (text: string, at = '2026-10-01T03:00:00Z') => (await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profile!.id},${text},${at}) RETURNING id`)[0]!.id as string,
    find: async (q: string, more: Record<string, string> = {}) => { const response = await ask({ q, ...more }); expect(response.status, await response.clone().text()).toBe(200); return response.json() as Promise<Page>; } };
}
const said = (page: Page) => page.inspirations.map(row => row.textPreview);
const AUGUST = '2026-07-31T15:00:00.000Z/2026-08-31T15:00:00.000Z';

it('finds the words in any order and with any particle, the phrase as typed first, and nobody else’s', async () => {
  const me = await person(), other = await person();
  await other.save('실이 살짝 삐뚤어진 책이 제일 먼저 팔렸다');
  await me.save('실이 살짝 삐뚤어진 책이 제일 먼저 팔렸다', '2026-12-01T03:00:00Z');
  await me.save('어제 본 실이 삐뚤어진 책', '2026-06-01T03:00:00Z');
  await me.save('책은 있는데 실이 없다', '2026-12-02T03:00:00Z');
  const page = await me.find('실이 삐뚤어진 책');
  expect(said(page)).toEqual(['어제 본 실이 삐뚤어진 책', '실이 살짝 삐뚤어진 책이 제일 먼저 팔렸다']);
  expect(page.inspirations.map(row => row.foundBy)).toEqual([undefined, 'words']); expect(page.total).toBe(2);
  await me.save('가게를 언제 열까'); expect(said(await me.find('언제 가게가'))).toEqual(['가게를 언제 열까']);
});

it('every word may stand in a different part of one inspiration, and no word is let go', async () => {
  const me = await person(), id = await me.save('느린 아침');
  await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,title,enrichment_status,enrichment_kind,enrichment_text) VALUES (${me.profileId},${id},'link','https://letters.example/a','The bench by the river','ready','page_body','An empty hour')`;
  await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${me.profileId},${id},'?','버스를 보냈다')`;
  expect((await me.find('아침 river 버스를 empty')).inspirations).toHaveLength(1);
  expect((await me.find('아침 river 지하철')).inspirations).toHaveLength(0);
});

it('reads "%" and "_" as themselves in every word', async () => {
  const me = await person(); await me.save('할인 50% 붙은 간판'); await me.save('할인 50 붙은 간판'); await me.save('a_b 간판'); await me.save('axb 간판');
  expect(said(await me.find('간판 50%'))).toEqual(['할인 50% 붙은 간판']);
  expect(said(await me.find('간판 a_b'))).toEqual(['a_b 간판']);
});

it('a time is a time: what was made in it, then what only says the word, page after page', async () => {
  const me = await person(), other = await person();
  await other.save('남의 것', '2026-08-10T03:00:00Z');
  await me.save('8월의 첫 밤', '2026-07-31T15:00:00Z'); /* midnight in Seoul */
  await me.save('마지막 저녁', '2026-08-31T14:59:59Z'); await me.save('구월 새벽', '2026-08-31T15:00:00Z');
  await me.save('8월에 본 간판 얘기', '2026-12-05T03:00:00Z'); await me.save('8월 달력을 뜯었다', '2026-12-06T03:00:00Z');
  const whole = await me.find('8월', { when: AUGUST });
  expect(said(whole)).toEqual(['마지막 저녁', '8월의 첫 밤', '8월 달력을 뜯었다', '8월에 본 간판 얘기']);
  expect(whole.inspirations.map(row => row.foundBy)).toEqual(['time', 'time', undefined, undefined]);
  const rows: string[] = []; let cursor: string | undefined;
  for (let turn = 0; turn < 6; turn++) { const page = await me.find('8월', { when: AUGUST, limit: '1', ...(cursor ? { cursor } : {}) }); rows.push(...said(page)); cursor = page.nextCursor; if (!cursor) break; }
  expect(rows).toEqual(said(whole));
});

it('a time with a word is the word in that time', async () => {
  const me = await person();
  await me.save('떨어진 간판 글씨', '2026-08-10T03:00:00Z'); await me.save('느린 저녁', '2026-08-11T03:00:00Z'); await me.save('새 간판', '2026-10-11T03:00:00Z');
  expect(said(await me.find('8월 간판', { when: AUGUST, beside: '간판' }))).toEqual(['떨어진 간판 글씨']);
  expect((await me.find('8월 달력', { when: AUGUST, beside: '달력' })).inspirations).toEqual([]);
});

it('refuses what is not a stretch of time', async () => {
  const me = await person();
  for (const when of ['august', '2026-08-31T15:00:00Z/2026-07-31T15:00:00Z', `${AUGUST}/x`, "2026-08-01T00:00:00Z/2026-13-01T00:00:00Z", Array(9).fill('2026-08-01T00:00:00Z/2026-08-02T00:00:00Z').join(',')])
    expect((await me.ask({ q: 'x', when })).status, when).toBe(400);
});

it('a recording says the words it was found by, and only when it was found by them', async () => {
  const me = await person(), id = await me.save(''), plain = await me.save('빗소리 메모');
  await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,enrichment_status,enrichment_kind,enrichment_text) VALUES (${me.profileId},${id},'audio','https://storage.test/a','ready','audio_transcription','녹음해 둔 빗소리에 라디오가 같이 들어갔다')`;
  const rows = (await me.find('빗소리')).inspirations;
  expect(rows.find(row => row.id === id)?.heard).toBe('녹음해 둔 빗소리에 라디오가 같이 들어갔다');
  expect(rows.find(row => row.id === plain)?.heard).toBeUndefined();
  const all = await (await me.ask({})).json() as Page;
  expect(JSON.stringify(all), 'what was said in it rides on the plain list').not.toContain('라디오');
  await t.sql`UPDATE attachments SET transcript_correction='창밖 빗소리' WHERE inspiration_id=${id}`;
  expect((await me.find('빗소리')).inspirations.find(row => row.id === id)?.heard).toBe('창밖 빗소리');
});
