/**
 * A REPORT ABOUT SOMEBODY, ON REAL TABLES.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider's `writeReport` (the
 * outside call: a recorded fake, never a live one) and the route's
 * `requireAuth` (a fixture session). Tables, triggers, keys, the queue and its
 * ledger, the rules, the route, the export and the erasure are real, on
 * disposable SQL, with a second person beside the first in every read.
 */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportShown } from '../../../web/src/lib/report-parts.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { REPORT_PEOPLE } from '../../test/fixtures/report-people.js';
import { createReportRoutes } from '../routes/reports.js';
import { eraseAccount } from './account-erasure.js';
import { getDb } from './db.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type ModelProvider, type ReportWriterInput } from './model-provider.js';
import { assembleProfileExport } from './profile-export.js';
import { drainBackgroundJobs } from './queue.js';
import type { ReportDraft } from './report-pages.js';
import { seasonStart } from './reports.js';

let t: TestDatabase, originalUrl: string, made = 0;
const write = vi.fn<(input: ReportWriterInput) => Promise<ReportDraft>>();
beforeAll(async () => {
  t = await createTestDatabase(); originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl); url.searchParams.set('options', `-c search_path=${t.schemaName}`); process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => {
  await t.truncateAll(); write.mockReset(); vi.unstubAllEnvs(); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); vi.stubEnv('WAKA_REPORT', '1');
  setDefaultModelProviderForTests({ name: 'synthetic', writeReport: write } as unknown as ModelProvider);
});
afterAll(async () => { setDefaultModelProviderForTests(null); await getDb().$client.end(); vi.unstubAllEnvs(); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

async function person(key: string | null, { type = 'human', name = '서이', session = {} as Record<string, unknown> } = {}) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`report-${made += 1}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale,season_zone) VALUES (${account!.id},${type},${name},'ko-KR','north') RETURNING id`;
  const profileId = profile!.id as string, ids = new Map<string, string>(), photos = new Map<string, string>();
  const save = async (text: string, more: { daysAgo?: number; via?: string; photo?: string | null; reading?: string } = {}) => {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,arrived_via,created_at) VALUES (${profileId},${text},${more.via ?? null},${new Date(Date.now() - (more.daysAgo ?? 1) * 86_400_000).toISOString()}) RETURNING id`;
    if (more.photo) {
      const [picture] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status,enrichment_kind,enrichment_text) VALUES (${profileId},${row!.id},'image','https://example.test/p',${randomUUID()},'image/jpeg',${more.reading ? 'ready' : 'pending'},${more.reading ? 'image_description' : null},${more.reading ?? null}) RETURNING id`;
      photos.set(more.photo, picture!.id as string);
    }
    return row!.id as string;
  };
  if (key) { const all = REPORT_PEOPLE.find(one => one.key === key)!.saves, last = all.at(-1)!.savedAt.getTime();
    for (const one of all) { const photo = one.photos?.[0]; ids.set(one.id, await save(one.text, { daysAgo: 1 + (last - one.savedAt.getTime()) / 86_400_000, ...(one.arrivedVia ? { via: one.arrivedVia } : {}), ...(photo ? { photo: photo.id, reading: photo.reading! } : {}) })); } }
  const requireAuth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', { sessionId: randomUUID(), account: { id: account!.id, email: 'report@example.test' }, profile: { id: profileId, accountId: account!.id, type, name, preferredLocale: 'ko-KR' }, ...session } as never); await next(); };
  const app = new Hono<AuthEnv>(); app.route('/api/report', createReportRoutes({ getDatabase: () => t.db as never, authMiddleware: requireAuth }));
  const ask = async (method: 'GET' | 'POST' | 'PATCH', path = '', body?: unknown) => { const answer = await app.request(`/api/report${path}`, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) });
    return { status: answer.status, body: await answer.json() as ReportShown & { photos?: Array<{ id: string; ask: string | null }> } }; };
  return { accountId: account!.id as string, profileId, ids, photos, save, ask, make: async () => (await ask('POST')).body, look: async () => (await ask('GET')).body };
}
const first = (report: ReportShown) => report.pages[0]!.page as { title: string };
const rows = async (profileId: string) => (await t.sql`SELECT place, slot, words, shown, inspiration_id, also_id FROM report_lines WHERE profile_id=${profileId} ORDER BY place, slot`) as unknown as Array<{ place: number; slot: string; words: string; shown: string | null; inspiration_id: string; also_id: string | null }>;
const jobs = () => t.sql`SELECT id FROM background_jobs WHERE type='write_report'`;

it('is nowhere in the file of somebody who has none, on or off', async () => {
  const seoi = await person('seoi');
  for (const value of [undefined, '0', '1']) {
    vi.stubEnv('WAKA_REPORT', value);
    expect(Object.keys(await assembleProfileExport(t.db as never, seoi.profileId)).filter(name => name.startsWith('report'))).toEqual([]);
  }
});
it('switched off, a call already waiting is not made', async () => {
  vi.stubEnv('WAKA_REPORT_WRITER', '1');
  const seoi = await person('seoi'); await seoi.make(); expect(await jobs()).toHaveLength(1);
  vi.stubEnv('WAKA_REPORT', '0'); await drainBackgroundJobs({ profileId: seoi.profileId } as never);
  expect(write).not.toHaveBeenCalled();
});

describe('made of their own words, with no model', () => {
  it('is there at once, each line from an inspiration of theirs, and asks nobody', async () => {
    const seoi = await person('seoi'), other = await person('woojin');
    expect((await seoi.look()).state).toBe('none');
    const report = await seoi.make();
    expect(report.state).toBe('ready'); expect(report.pages.length).toBeGreaterThan(3); expect(report.more).toBe(false);
    const own = await t.sql`SELECT id, text FROM inspirations WHERE profile_id=${seoi.profileId}`;
    for (const line of await rows(seoi.profileId)) expect(own.find(one => one.id === line.inspiration_id)!.text).toContain(line.words);
    expect((await other.look()).pages).toEqual([]);
    expect(write).not.toHaveBeenCalled(); expect(await jobs()).toHaveLength(0);
  });
  it('asked again with nothing new it is the same one, and says when there is more', async () => {
    const seoi = await person('seoi'); const before = await seoi.make(), [at] = await t.sql`SELECT made_at FROM reports`;
    expect(await seoi.make()).toEqual(before);
    expect((await t.sql`SELECT made_at FROM reports`)[0]).toEqual(at);
    await seoi.save('귤 껍질 말리는 냄새 난다');
    expect((await seoi.look()).more).toBe(true);
    expect((await seoi.make()).more).toBe(false);
    expect(await t.sql`SELECT season FROM reports`).toHaveLength(1);
  });
  it('says what is missing when there is little, and one page is a report', async () => {
    const nobody = await person(null); expect(await nobody.make()).toMatchObject({ state: 'none', missing: 'words' }); expect(await t.sql`SELECT 1 FROM reports`).toHaveLength(0);
    const jia = await person('jia'); expect(await jia.make()).toMatchObject({ pages: [], missing: 'words' });
    const minjae = await person('minjae'); const report = await minjae.make(); expect(report.missing).toBe('photo'); expect(first(report).title).not.toContain('일어버림');
    const doyun = await person('doyun'); expect((await doyun.make()).pages).toHaveLength(1);
  });
  it('takes no line from a list somebody else sent', async () => {
    const one = await person(null); await one.save('강연자가 고른 문장 하나', { via: 'list' });
    expect(await one.make()).toMatchObject({ state: 'none' });
  });
});

describe('the film', () => {
  it('is served as words, stays as it was until they ask again, and loses what they delete', async () => {
    const seoi = await person('seoi'); expect((await seoi.look()).film).toEqual({ season: expect.any(String), credits: [], scene: null });
    const { film } = await seoi.make();
    expect(film.scene).toBe('밤 열한 시에 여는 꽃집 있으면 좋겠다'); expect(film.credits.find(one => one.words === '마감 십 분 전 수영장')).toEqual({ words: '마감 십 분 전 수영장', kind: 'place', photo: seoi.photos.get('pool') });
    await t.sql`UPDATE reports SET made_at = made_at - interval '1 minute'`; await seoi.save('언젠가 책방 열고 싶다', { daysAgo: 0 }); expect((await seoi.look()).film).toEqual(film);
    await t.sql`DELETE FROM inspirations WHERE id IN (${seoi.ids.get('a7')!}, ${seoi.ids.get('a2')!})`;
    const left = (await seoi.look()).film; expect(left.scene).toBeNull(); expect(JSON.stringify(left)).not.toContain('수영장');
    expect((await seoi.make()).film.scene).toBe('언젠가 책방 열고 싶다');
  });
  it('is nobody else’s', async () => {
    const seoi = await person('seoi'), other = await person('woojin'); await seoi.make(); await other.make();
    const mine = JSON.stringify((await seoi.look()).film); for (const { words } of (await other.look()).film.credits) expect(mine).not.toContain(words);
  });
});

describe('what it rests on takes it', () => {
  it('deleted, changed or left out of memory, its line is gone from the page and the table', async () => {
    const seoi = await person('seoi'), report = await seoi.make(), stored = await rows(seoi.profileId);
    const works = stored.filter(line => line.slot === 'name');
    await t.sql`DELETE FROM inspirations WHERE id=${works[0]!.inspiration_id}`;
    await t.sql`UPDATE inspirations SET text='다르게 썼다' WHERE id=${works[1]!.inspiration_id}`;
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${works[2]!.inspiration_id}`;
    const after = await seoi.look();
    expect(after.pages).toHaveLength(report.pages.length - 3);
    expect(JSON.stringify([after.pages, await rows(seoi.profileId)])).not.toMatch(new RegExp(works.map(line => line.words).join('|'), 'u'));
  });
  it('its title gone, the next phrase of theirs is the title, and can be chosen, put right and taken out', async () => {
    const seoi = await person('seoi'), was = first(await seoi.make()).title, [title] = (await rows(seoi.profileId)).filter(line => line.slot === 'title');
    await t.sql`DELETE FROM inspirations WHERE id=${title!.inspiration_id}`;
    const now = first(await seoi.look()).title; expect(now).not.toBe(was);
    expect(first((await seoi.ask('PATCH', '/pages/0', { slot: 'title', words: `${now}!` })).body).title).toBe(`${now}!`);
  });
  it('a photo goes with its picture', async () => {
    const seoi = await person('seoi'), page = (await seoi.make()).pages.find(one => one.photo)!;
    await t.sql`DELETE FROM attachments WHERE id=${page.photo!}`;
    expect((await seoi.look()).pages.find(one => one.place === page.place)!.photo).toBeNull();
  });
  it('the database refuses a line, a photo or a refusal of somebody else’s', async () => {
    const seoi = await person('seoi'), other = await person('woojin'); await seoi.make();
    const theirs = other.ids.get('b1')!, season = seasonStart(new Date());
    await expect(t.sql`INSERT INTO report_lines(profile_id,season,place,kind,slot,words,inspiration_id) VALUES (${seoi.profileId},${season},9,'work','name','x',${theirs})`).rejects.toThrow(/report_lines_inspiration_fk/);
    await expect(t.sql`INSERT INTO report_photos(profile_id,season,place,attachment_id) VALUES (${seoi.profileId},${season},9,${other.photos.get('gym')!})`).rejects.toThrow(/report_photos_owner/);
    const [mine] = await t.sql`INSERT INTO report_photos(profile_id,season,place,attachment_id) VALUES (${seoi.profileId},${season},9,${seoi.photos.get('pool')!}) RETURNING place`; expect(mine).toBeTruthy();
    await expect(t.sql`UPDATE report_photos SET attachment_id=${other.photos.get('gym')!} WHERE profile_id=${seoi.profileId} AND place=9`, 'nor may one be put in its place').rejects.toThrow(/report_photos_owner/);
    await expect(t.sql`INSERT INTO report_refusals(profile_id,inspiration_id,words) VALUES (${seoi.profileId},${theirs},'x')`).rejects.toThrow(/report_refusals_inspiration_fk/);
  });
});

describe('what the person does to it', () => {
  it('puts a word right on the page only, and it is still right on the next one', async () => {
    const minjae = await person('minjae'), report = await minjae.make(), title = first(report).title;
    const put = (await minjae.ask('PATCH', '/pages/0', { slot: 'title', words: '국밥은 혼자 먹어야 됨' })).body;
    expect(first(put).title).toBe('국밥은 혼자 먹어야 됨'); expect(put.pages[0]!.asSaved).toEqual({ title });
    expect((await t.sql`SELECT 1 FROM inspirations WHERE profile_id=${minjae.profileId} AND text LIKE ${`%${title}%`}`)).toHaveLength(1);
    await minjae.save('붕어빵 꼬리부터 먹는다');
    const next = (await minjae.make()).pages.filter(one => JSON.stringify(one.page).includes('먹어야 됨'));
    expect(next.length).toBeGreaterThan(0);
    /* Wherever it is printed now, it goes back to how it was saved from there. */
    for (const one of next) for (const slot of Object.keys(one.asSaved)) await minjae.ask('PATCH', `/pages/${one.place}`, { slot, words: null });
    expect(JSON.stringify((await minjae.look()).pages)).not.toContain('먹어야 됨');
  });
  it('turns the title to another of theirs, only one that is offered, and it stays', async () => {
    const seoi = await person('seoi'), report = await seoi.make(), next = report.titles[0]!.words;
    expect(first((await seoi.ask('PATCH', '/pages/0', { title: next })).body).title).toBe(next);
    expect((await seoi.ask('PATCH', '/pages/0', { title: '아무도 안 쓴 말' })).status).toBe(404);
    await seoi.save('귤 껍질 말리는 냄새 난다');
    expect(first(await seoi.make()).title).toBe(next);
  });
  it('takes a page out, puts it back, and never meets those words again', async () => {
    const seoi = await person('seoi'), report = await seoi.make(), page = report.pages[1]!, words = (page.page as { name: string }).name;
    expect((await seoi.ask('PATCH', `/pages/${page.place}`, { out: true })).body.pages.find(one => one.place === page.place)!.out).toBe(true);
    expect((await seoi.ask('PATCH', `/pages/${page.place}`, { out: false })).body.pages.find(one => one.place === page.place)!.out).toBe(false);
    await seoi.ask('PATCH', `/pages/${page.place}`, { out: true });
    await seoi.save('귤 껍질 말리는 냄새 난다');
    const again = await seoi.make(); expect(JSON.stringify([again.pages, again.titles])).not.toContain(words);
  });
  it('chooses any photo of theirs or none, and each says whose it may be', async () => {
    const yuna = await person('yuna'), other = await person('seoi'); await yuna.make();
    const { photos } = (await yuna.ask('GET', '/photos')).body, asked = new Map(photos!.map(one => [one.id, one.ask]));
    expect([asked.get(yuna.photos.get('chat')!), asked.get(yuna.photos.get('post')!), asked.get(yuna.photos.get('friend')!), asked.get(yuna.photos.get('desk')!)]).toEqual(['post', 'post', 'someone', null]);
    expect((await yuna.ask('PATCH', '/pages/0', { photo: yuna.photos.get('chat') })).body.pages[0]).toMatchObject({ photo: yuna.photos.get('chat'), ask: 'post' });
    expect((await yuna.ask('PATCH', '/pages/0', { photo: null })).body.pages[0]).toMatchObject({ photo: null, ask: null });
    expect((await yuna.ask('PATCH', '/pages/0', { photo: other.photos.get('pool') })).status).toBe(404);
  });
  it('a line that names somebody is only offered, marked, and the page then asks', async () => {
    const yuna = await person('yuna'), report = await yuna.make();
    expect(JSON.stringify(report.pages)).not.toContain('서연');
    const named = report.titles.find(one => one.words.includes('서연'))!; expect(named.ask).toBe('someone');
    expect(report.titles.find(one => one.words.includes('빵집'))?.ask).toBe('post');
    expect((await yuna.ask('PATCH', '/pages/0', { title: named.words })).body.pages[0]!.ask).toBe('someone');
    expect((await yuna.ask('PATCH', '/pages/0', { slot: 'title', words: '친구가 만든 목도리' })).body.pages[0]!.ask).toBeNull();
  });
});

describe('the writer', () => {
  const draftFor = (key: string, ids: Map<string, string>): ReportDraft => JSON.parse(JSON.stringify(REPORT_PEOPLE.find(one => one.key === key)!.draft), (field, value) => (field === 'from' || field !== 'title' && typeof value === 'string') && ids.has(value) ? ids.get(value) : value) as ReportDraft;
  it('off, it is never asked, whatever is on the queue', async () => {
    const seoi = await person('seoi'); await seoi.make();
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,idempotency_key) SELECT profile_id,'write_report',jsonb_build_object('madeFrom',made_from),'old' FROM reports`;
    await drainBackgroundJobs({ limit: 3, now: new Date(Date.now() + 1000) });
    expect(write).not.toHaveBeenCalled(); expect((await seoi.look()).state).toBe('ready');
  });
  it('on, one call gives the report its title and pages, once; what stands meanwhile is theirs', async () => {
    vi.stubEnv('WAKA_REPORT_WRITER', '1');
    const seoi = await person('seoi'); write.mockResolvedValue(draftFor('seoi', seoi.ids));
    const report = await seoi.make(); expect(report.state).toBe('making'); expect(report.pages.length).toBeGreaterThan(2);
    await seoi.make(); expect(await jobs()).toHaveLength(1);
    await drainBackgroundJobs({ limit: 3, now: new Date(Date.now() + 1000) });
    const written = await seoi.look();
    expect(written.state).toBe('ready'); expect(first(written).title).toBe('폐장 후'); expect(written.pages.map(one => one.page.kind)).toEqual(expect.arrayContaining(['turn', 'want', 'pair']));
    expect(written.pages.find(one => one.page.kind === 'pair')!.ask).toBeNull();
    expect(written.titles[0]!.words).toBe('마감 손님');
    await seoi.make(); expect(write).toHaveBeenCalledTimes(1);
    /* Its other title and back. */
    const turned = (await seoi.ask('PATCH', '/pages/0', { title: '마감 손님' })).body; expect(turned.titles[0]!.words).toBe('폐장 후');
    /* A title of WAKA's goes with either inspiration it rests on. */
    const [title] = (await rows(seoi.profileId)).filter(line => line.slot === 'title'); expect(title!.also_id).not.toBeNull();
    await t.sql`DELETE FROM inspirations WHERE id=${title!.also_id}`;
    expect(first(await seoi.look()).title).not.toBe('마감 손님');
  });
  it('is sent nothing a page may not hold, and when it does not answer their own words stand', async () => {
    vi.stubEnv('WAKA_REPORT_WRITER', '1');
    const eunsu = await person('eunsu'); write.mockRejectedValue(new Error('down'));
    const before = await eunsu.make(); await drainBackgroundJobs({ limit: 3, now: new Date(Date.now() + 1000) });
    expect(JSON.stringify(write.mock.calls)).not.toMatch(/장례|병원|잠이/u);
    expect(await eunsu.look()).toEqual({ ...before, state: 'ready' });
  });
});

describe('whose it is', () => {
  it('an agent, a key and a guest have none', async () => {
    for (const who of [await person('seoi', { type: 'agent' }), await person('seoi', { session: { keyScoped: true } }), await person('seoi', { session: { guest: true } })]) for (const [method, path] of [['GET', ''], ['POST', ''], ['GET', '/photos']] as const) expect((await who.ask(method, path)).status).toBe(403);
  });
  it('is in their export and in nobody else’s, and goes with the account', async () => {
    const seoi = await person('seoi'), other = await person('woojin'); const page = (await seoi.make()).pages[1]!; await other.make();
    await seoi.ask('PATCH', `/pages/${page.place}`, { out: true });
    const mine = await assembleProfileExport(t.db as never, seoi.profileId) as unknown as Record<string, Array<{ profileId?: string }>>;
    for (const part of ['reports', 'reportLines', 'reportPhotos', 'reportRefusals']) { expect(mine[part]!.length, part).toBeGreaterThan(0); expect(mine[part]!.every(row => !row.profileId || row.profileId === seoi.profileId), part).toBe(true); }
    await eraseAccount(seoi.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });
    for (const table of ['reports', 'report_lines', 'report_photos', 'report_refusals']) expect((await t.sql.unsafe(`SELECT 1 FROM ${table} WHERE profile_id='${seoi.profileId}'`)).length, table).toBe(0);
    expect((await other.look()).pages.length).toBeGreaterThan(0);
  });
});

it('a season begins on the first of a December, March, June or September', () => {
  for (const [at, start] of [['2026-12-01', '2026-12-01'], ['2027-02-28', '2026-12-01'], ['2027-01-05', '2026-12-01'], ['2027-03-01', '2027-03-01'], ['2027-08-31', '2027-06-01'], ['2027-11-30', '2027-09-01']]) expect(seasonStart(new Date(`${at}T12:00:00Z`)), at).toBe(start);
});
