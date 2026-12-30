/**
 * THE LINES OF A FILM, ON REAL TABLES.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the route's `requireAuth` (a fixture
 * session). Tables, the read, the rules and the route are real, on disposable
 * SQL, with a second person beside the first.
 */
import { randomUUID } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { FilmLines } from '../../../web/src/lib/report-parts.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createReportRoutes } from '../routes/reports.js';
import type { AuthEnv } from './middleware.js';
import { markNote } from './moment-notes.js';

let t: TestDatabase, made = 0;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { await t.truncateAll(); vi.stubEnv('WAKA_REPORT', '1'); });
afterAll(async () => { vi.unstubAllEnvs(); await t?.cleanup(); });

async function person({ type = 'human', zone = 'north' as string | null, session = {} as Record<string, unknown> } = {}) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`lines-${made += 1}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale,season_zone) VALUES (${account!.id},${type},'서이','ko-KR',${zone}) RETURNING id`, id = profile!.id as string;
  const save = async (text: string, more: { via?: string; source?: string; daysAgo?: number } = {}) => (await t.sql`INSERT INTO inspirations(profile_id,text,arrived_via,source,created_at) VALUES (${id},${text},${more.via ?? null},${more.source ?? 'app'},${new Date(Date.now() - (more.daysAgo ?? 1) * 86_400_000).toISOString()}) RETURNING id`)[0]!.id as string;
  const requireAuth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', { sessionId: randomUUID(), account: { id: account!.id, email: 'lines@example.test' }, profile: { id, accountId: account!.id, type, name: '서이', preferredLocale: 'ko-KR' }, ...session } as never); await next(); };
  const app = createReportRoutes({ getDatabase: () => t.db as never, authMiddleware: requireAuth });
  return { id, save, ask: () => app.request('/lines'), look: async () => await (await app.request('/lines')).json() as FilmLines };
}
const words = async (who: { look: () => Promise<FilmLines> }) => (await who.look()).lines.map(one => one.words);

it('gives each person their own, with the photo that may be shown, and keeps nothing', async () => {
  const seoi = await person(), other = await person(), id = await seoi.save('마감 십 분 전 수영장'); await other.save('눈이 많이 왔다'); await seoi.save('언젠가 책방 열고 싶다', { daysAgo: 3 });
  const [photo] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status,enrichment_kind,enrichment_text) VALUES (${seoi.id},${id},'image','https://example.test/p',${randomUUID()},'image/jpeg','ready','image_description',${'Words: none\nImage: A photograph of an empty swimming pool.'}) RETURNING id`;
  const rows = async () => (await t.sql`SELECT (SELECT count(*) FROM background_jobs)::int jobs, (SELECT max(updated_at) FROM inspirations) touched`)[0], before = await rows();
  const answer = await seoi.ask(); expect(answer.headers.get('cache-control')).toBe('private, no-store');
  const got = await answer.json() as FilmLines; expect(got.quiet).toBe(false); expect(['winter', 'spring', 'summer', 'autumn']).toContain(got.season);
  expect(got.lines).toEqual([expect.objectContaining({ words: '언젠가 책방 열고 싶다', want: true, photo: null, ask: null }), { from: id, words: '마감 십 분 전 수영장', kind: 'place', photo: photo!.id, ask: null, want: false }]);
  expect(await rows()).toEqual(before); expect(await words(other)).toEqual(['눈이 많이 왔다']);
});
it('is nothing for somebody with only links or nothing, and names no season where none may be named', async () => {
  const jia = await person({ zone: null }); await jia.save('https://example.com/kitchen-for-one');
  expect(await jia.look()).toEqual({ season: 'lately', quiet: false, lines: [] }); expect((await (await person({ zone: 'none' })).look()).season).toBe('lately');
});
it('reads nothing that came from somewhere else: an app, a list, an agent, memory it was left out of', async () => {
  const seoi = await person();
  for (const more of [{ via: 'share' }, { via: 'import' }, { via: 'list' }, { source: 'agent' }]) await seoi.save('누가 쓴 말이 여기 있다', more);
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${await seoi.save('빼 둔 말이 여기 있다')}`;
  expect(await words(seoi)).toEqual([]);
  await seoi.save('눈이 많이 왔다', { via: 'chat' }); expect(await words(seoi)).toEqual(['눈이 많이 왔다']);
});
it('nor anything out of a talk: a line marked in its note, one put under it, one taken from its list', async () => {
  const seoi = await person();
  const [group] = await t.sql`INSERT INTO groups(name,join_code,created_by_profile_id,kind,timezone) VALUES ('G','lines-g',${seoi.id},'cohort','Asia/Seoul') RETURNING id`; await t.sql`INSERT INTO group_members(group_id,profile_id,role) VALUES (${group!.id},${seoi.id},'member')`;
  const [talk] = await t.sql`INSERT INTO group_moments(group_id,title,speaker,starts_at,ends_at) VALUES (${group!.id},'Talk','Speaker',now()-interval '2 hours',now()-interval '1 hour') RETURNING id`;
  const [note] = await t.sql`INSERT INTO notes(profile_id,group_moment_id,text) VALUES (${seoi.id},${talk!.id},'첫 손님은 웃으면서 들어왔다') RETURNING id`;
  expect((await markNote(t.db as never, { profileId: seoi.id, noteId: note!.id, lineStart: 0, lineEnd: 0 })).ok).toBe(true);
  const under = await seoi.save('무대 불이 먼저 켜졌다'); await t.sql`INSERT INTO group_inspirations(group_id,profile_id,inspiration_id,group_moment_id) VALUES (${group!.id},${seoi.id},${under},${talk!.id})`;
  expect(await words(seoi)).toEqual([]);
  const mine = await seoi.save('눈이 많이 왔다'); await t.sql`INSERT INTO group_inspirations(group_id,profile_id,inspiration_id) VALUES (${group!.id},${seoi.id},${mine})`;
  expect(await words(seoi)).toEqual(['눈이 많이 왔다']);
});
it('an answer they pressed is WAKA’s, and one they typed is theirs', async () => {
  const seoi = await person(), id = await seoi.save('https://example.com/x'), answer = (words: string) => t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${seoi.id},${id},'혼자야, 밤이야? [사람 막 나간 데 / 불 켜진 창문]',${words})`;
  await answer('사람 막 나간 데'); expect(await words(seoi)).toEqual([]);
  await answer('물 끓는 소리가 좋다'); expect(await words(seoi)).toEqual(['물 끓는 소리가 좋다']);
});
it('says when it has been hard of late, and gives nothing of it', async () => {
  const eunsu = await person(); await eunsu.save('병원 복도 의자는 왜 다 초록색일까', { daysAgo: 9 }); await eunsu.save('할아버지 장례식 끝나고 먹은 국수', { daysAgo: 20 }); await eunsu.save('반죽은 재촉하면 티가 난다');
  expect(await eunsu.look()).toMatchObject({ quiet: true, lines: [{ words: '반죽은 재촉하면 티가 난다' }] });
});
it('gives nothing of one judged to be left alone, though no list knows it, and goes by the lists where nobody has judged', async () => {
  const seoi = await person(), wake = await seoi.save('그 사람 신발이 아직 현관에 있다'); await seoi.save('눈이 많이 왔다'); await seoi.save('할아버지 장례식 끝나고 먹은 국수');
  const judge = (tender: boolean | null) => t.sql`UPDATE inspirations SET tender=${tender} WHERE id=${wake}`;
  for (const [tender, offered] of [[null, true], [false, true], [true, false]] as const) { await judge(tender); expect((await words(seoi)).sort(), String(tender)).toEqual([...(offered ? ['그 사람 신발이 아직 현관에 있다'] : []), '눈이 많이 왔다'].sort()); }
  expect(JSON.stringify(await seoi.look())).not.toContain('tender');
});
it('an agent, a key and a guest get none', async () => {
  for (const who of [await person({ type: 'agent' }), await person({ session: { keyScoped: true } }), await person({ session: { guest: true } })]) expect((await who.ask()).status).toBe(403);
});
it('answers in a moment for the most it may read', async () => {
  const seoi = await person(), things = ['lamp', 'harbor', 'ladder', 'window', 'kettle', 'fence', 'stone', 'cloud', 'bread', 'paint', 'coin', 'glove'];
  const text = (i: number) => { let said = ''; for (let k = 0; said.length < 7_900; k += 1) said += `${things[(i + k) % 12]} near the ${things[(i * 5 + k * 7) % 12]} ${things[(i * 3 + k * 11) % 12]}. `; return said; };
  await t.sql`INSERT INTO inspirations(profile_id,text,created_at) SELECT ${seoi.id}, x, now()-interval '1 day' FROM unnest(${Array.from({ length: 400 }, (_, i) => text(i))}::text[]) x`;
  const from = performance.now(); expect((await seoi.look()).lines).toHaveLength(24); expect(performance.now() - from).toBeLessThan(5_000);
});
