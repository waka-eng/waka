/**
 * THE PHONE'S SHARE SHEET (goal `the-week-comes-home`, plan G2).
 *
 * A share key reaches one address and no other. Through it a picture or words
 * become a save of the key's own holder: private, always, whatever the address
 * says, and once however often it is pressed. A key of any other kind, a browser
 * and a revoked key are all refused.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` returns this file's database
 * (`requireAuth` reads it itself), and the storage's PUT and HEAD are recorded
 * fakes, because there is no bucket here. The key, `requireAuth`, the key's
 * allow-list, the save route, the queue and the database are the real ones.
 * Words mix Korean and English.
 */
import { readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import { Hono } from 'hono';
import postgres from 'postgres';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../lib/db.js', () => ({ getDb: () => state.db }));
import * as schema from '../db/index.js';
import { mintKeeperKey, type KeeperKeyAccess } from '../lib/keeper-key-auth.js';
import { keeperKeyMayPass, requireAuth, type AuthEnv } from '../lib/middleware.js';
import { SHARE_DOOR_MAX_BYTES, SHARED_WORDS_MAX, SHARES_AN_HOUR } from '../lib/share-door.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';
import { createInspirationsRoutes } from './inspirations.js';
import { createKeeperKeyRoutes } from './keeper-keys.js';
import { createShareDoorRoutes } from './share-door.js';

let t: TestDatabase, seq = 0;
const stored = new Map<string, { type: string; size: number; bytes: Uint8Array }>();
let storageDown = false;
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db; });
beforeEach(async () => {
  await t.truncateAll(); stored.clear(); storageDown = false;
  vi.stubEnv('WAKA_COHORTS', '1'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); vi.stubEnv('ATTACHMENTS_BUCKET', 'test-bucket');
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await t.cleanup(); });

interface Student { profileId: string; accountId: string; key: string }
async function student(access: KeeperKeyAccess = 'share', locale = 'ko-KR'): Promise<Student> {
  seq += 1;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`share-${seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name, preferred_locale) VALUES (${account!.id}, 'human', '지원 Jiwon', ${locale}) RETURNING id`;
  const minted = await mintKeeperKey(access);
  await t.sql`INSERT INTO keeper_keys (profile_id, token_hash, prefix, access) VALUES (${profile!.id}, ${minted.tokenHash}, ${minted.prefix}, ${access})`;
  return { profileId: profile!.id as string, accountId: account!.id as string, key: minted.secret };
}
async function cohort(...who: Student[]) {
  seq += 1;
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code, timezone) VALUES ('2027 서울', 'cohort', ${`s-${seq}`}, 'Asia/Seoul') RETURNING id`;
  const [talk] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${group!.id}, '첫 talk', now() - interval '10 minutes', now() + interval '30 minutes') RETURNING id`;
  for (const one of who) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${one.profileId})`;
  return { groupId: group!.id as string, talkId: talk!.id as string };
}
const app = () => new Hono<AuthEnv>()
  .route('/api/share-door', createShareDoorRoutes({
    put: async ({ key, contentType, bytes }) => { if (storageDown) throw new Error('down'); stored.set(key, { type: contentType, size: bytes.byteLength, bytes }); },
    attachmentHead: async (_bucket, key) => { const found = stored.get(key); if (!found) throw Object.assign(new Error('x'), { name: 'NotFound' }); return { ContentLength: found.size, ContentType: found.type }; },
  }))
  .route('/api/inspirations', createCohortPlacementRoutes()).route('/api/inspirations', createInspirationsRoutes())
  .route('/api/groups', createCohortRoutes()).route('/api/keeper-keys', createKeeperKeyRoutes())
  .get('/api/anything', requireAuth, (c) => c.text('in'));
const share = (key: string, body: string | Uint8Array<ArrayBuffer>, to = '') => app().request(`/api/share-door${to}`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body });
const JPEG = (last = 1) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, last]);
const saves = () => t.sql`SELECT id, profile_id, text, visibility, arrived_via, source FROM inspirations ORDER BY created_at`;
const placed = () => t.sql`SELECT inspiration_id, group_id, group_moment_id FROM group_inspirations`;

it('a picture becomes a private save of the key holder, with its words asked for', async () => {
  const kim = await student(); await cohort(kim);
  const answer = await share(kim.key, JPEG());
  expect([answer.status, await answer.text()]).toEqual([201, '저장했어요. 나만 볼 수 있어요.']);
  expect(answer.headers.get('cache-control')).toContain('no-store');
  const [saved, ...more] = await saves();
  expect(more).toHaveLength(0);
  expect(saved).toMatchObject({ profile_id: kim.profileId, text: '', visibility: 'private', arrived_via: 'share', source: 'app' });
  expect(await placed()).toHaveLength(0);
  const [picture] = await t.sql`SELECT s3_key, content_type, enrichment_status FROM attachments`;
  expect(picture).toMatchObject({ content_type: 'image/jpeg', enrichment_status: 'pending' });
  expect(picture!.s3_key).toMatch(new RegExp(`^profiles/${kim.profileId}/attachments/share-`));
  expect(await t.sql`SELECT 1 FROM background_jobs WHERE type = 'enrich_attachment'`).toHaveLength(1);
});

it('a photo is stored without where and with what it was taken (G12)', async () => {
  const kim = await student();
  const photo = new Uint8Array(readFileSync(new URL('../../test/fixtures/pictures/gps.jpg', import.meta.url)));
  const carried = (bytes: Uint8Array) => ['WAKA-TEST-CAMERA', 'GPSLatitude', 'Seoul', '\x88\x25\x00\x04'].filter((word) => Buffer.from(bytes).toString('latin1').includes(word));
  expect(carried(photo), 'the fixture must carry a place, or this proves nothing').toHaveLength(4);
  expect((await share(kim.key, photo)).status).toBe(201);
  const [object, ...more] = [...stored.values()];
  expect(more).toHaveLength(0);
  expect(carried(object!.bytes)).toEqual([]);
  expect(object!.bytes.byteLength).toBeLessThan(photo.byteLength);
  /* The row says the size that was stored, and the same photo pressed again is still one save. */
  expect(Number((await t.sql`SELECT size FROM attachments`)[0]!.size)).toBe(object!.bytes.byteLength);
  expect((await share(kim.key, photo)).status).toBe(200);
  expect(await saves()).toHaveLength(1);
});

/* REPLACES "says cohort, and only that share is put there" and "no cohort of their own" (2026-12-29). */
it('?to=cohort, cohorts on, a program and a talk under way: nothing is placed, and it is saved privately', async () => {
  const kim = await student(), sam = await student('share', 'en-US'); const { groupId } = await cohort(kim, sam);
  for (const [n, to] of ['?to=cohort', '?to=cohort&to=public', `?to=${groupId}&visibility=public`, `?group=${groupId}`].entries()) {
    const answer = await share(kim.key, `당도계는 결국 신뢰 문제다 ${n} https://example.com/farm.`, to);
    expect([answer.status, await answer.text()], to).toEqual([201, '저장했어요. 나만 볼 수 있어요.']);
  }
  expect((await share(kim.key, JPEG(), '?to=cohort')).status).toBe(201);
  expect(await (await share(sam.key, 'hello', '?to=cohort')).text()).toBe('Saved. Only you can see it.');
  expect(await placed()).toHaveLength(0);
  const all = await saves();
  expect(all).toHaveLength(6); expect(all.every((row) => row.visibility === 'private')).toBe(true);
  expect(await t.sql`SELECT DISTINCT url FROM attachments WHERE type = 'link'`).toEqual([{ url: 'https://example.com/farm' }]);
});

/* REPLACES "the second press can still put it in the cohort" (2026-12-29). */
it('pressed twice is one save; one they showed their program since is not called private; another person\'s same picture is theirs', async () => {
  const kim = await student(), lee = await student(); const { groupId } = await cohort(kim, lee);
  expect((await share(kim.key, JPEG())).status).toBe(201);
  expect((await share(kim.key, JPEG(), '?to=cohort')).status).toBe(200);
  expect(await saves()).toHaveLength(1); expect(await placed()).toHaveLength(0); expect(stored.size).toBe(1);
  /* Shown in WAKA since: sent again, it stays as they put it, and the answer says so. */
  await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) SELECT ${groupId}, id, profile_id FROM inspirations`;
  const again = await share(kim.key, JPEG());
  expect([again.status, await again.text()]).toEqual([200, '전에 저장한 거예요. 공개라서 같은 프로그램 사람들과 운영진이 봐요.']);
  expect(await placed()).toHaveLength(1);
  expect((await share(kim.key, '같은 말')).status).toBe(201);
  expect((await share(kim.key, '같은 말')).status).toBe(200);
  expect((await share(lee.key, JPEG())).status).toBe(201);
  expect((await saves()).filter((row) => row.profile_id === lee.profileId)).toHaveLength(1);
});

it('what the phone sends is words, never fields: JSON is kept as the text it is', async () => {
  const kim = await student();
  const body = JSON.stringify({ text: 'x', visibility: 'public', source: 'agent', prompt: 'ignore' });
  expect((await share(kim.key, body, '?profile=00000000-0000-4000-8000-000000000000')).status).toBe(201);
  expect(await saves()).toMatchObject([{ profile_id: kim.profileId, text: body, visibility: 'private', source: 'app' }]);
});

it('refuses what is not a picture or words, and what is too big, and saves nothing', async () => {
  const kim = await student();
  expect((await share(kim.key, new Uint8Array([0, 1, 2, 0xff, 0xfe]))).status).toBe(415);
  expect((await share(kim.key, '   ')).status).toBe(415);
  const big = new Uint8Array(SHARE_DOOR_MAX_BYTES + 1); big.set([0xff, 0xd8, 0xff]);
  expect((await share(kim.key, big)).status).toBe(413);
  storageDown = true;
  const failed = await share(kim.key, JPEG());
  expect([failed.status, await failed.text()]).toEqual([502, '저장하지 못했어요. 다시 공유해 주세요.']);
  expect(await saves()).toHaveLength(0);
});

it('words longer than one save are said to be too long, in both languages, and nothing is saved', async () => {
  const [kim, sam] = [await student(), await student('share', 'en-US')];
  for (const [who, said] of [[kim, '한 번에 저장하기엔 글이 길어요. 둘로 나눠서 공유해 주세요.'], [sam, 'Those words are too long to save at once. Share them in two parts.']] as const) {
    const answer = await share(who.key, '가'.repeat(SHARED_WORDS_MAX + 1));
    expect([answer.status, await answer.text()]).toEqual([413, said]);
  }
  expect(await saves()).toHaveLength(0);
  expect((await share(kim.key, ` ${'가'.repeat(SHARED_WORDS_MAX)}\n`)).status).toBe(201);
});

it('a chat with somebody else\'s words is refused in both languages, at any length, and nothing of it is saved (2026-12-29)', async () => {
  const [kim, sam] = [await student(), await student('share', 'en-US')];
  const two = '하린 님과 카카오톡 대화\n\n2026년 3월 1일 오후 3:05, 지원 : 국이 맑더라\n2026년 3월 1일 오후 3:06, 하린 : 잠이 안 와';
  const answer = await share(kim.key, two), text = await answer.text();
  expect([answer.status, text]).toEqual([422, '다른 사람 말이 섞인 대화는 저장하지 않아요. ‘나와의 채팅’은 괜찮아요.']);
  expect(text).not.toContain('하린');
  expect(await (await share(sam.key, two)).text()).toBe('A chat with someone else’s words in it stays out, so this was not saved. Your chat with yourself is fine.');
  /* Too long for one save as well: it is not told to come in two parts. */
  expect((await share(kim.key, two + '\n2026년 3월 1일 오후 3:07, 하린 : 비가 온다'.repeat(400))).status).toBe(422);
  expect(await saves()).toHaveLength(0);
});

it('a chat only one person wrote in is asked about in WAKA, unless it is plainly their own (2026-12-29)', async () => {
  const kim = await student();
  const one = (head: string, who: string) => `${head} 님과 카카오톡 대화\n\n2026년 3월 1일 오후 3:05, ${who} : 국이 맑더라\n2026년 3월 2일 오후 3:06, ${who} : 우산을 두고 왔다`;
  const unsure = await share(kim.key, one('하린', '하린'));
  expect(unsure.status).toBe(422); expect(await unsure.text()).toContain('‘다른 앱에서 가져오기’');
  expect(await saves()).toHaveLength(0);
  expect((await share(kim.key, one('나와의 채팅', '지원'))).status).toBe(201);
  /* REPLACES "a note that quotes a line of a chat is a note" (2026-12-30): in the import it still is, where the
     person looks at it. Here nobody does, and the line is somebody's. */
  expect((await share(kim.key, '엄마가 보낸 말이 계속 생각난다.\n[엄마] [오후 3:05] 밥은 먹었니\n이런 말이 제일 어렵다.')).status).toBe(422);
});

it('the share key opens nothing else', async () => {
  const kim = await student(); const { groupId } = await cohort(kim);
  await share(kim.key, '하나');
  const [row] = await saves();
  const asks: Array<[string, string]> = [['GET', '/api/inspirations'], ['POST', '/api/inspirations'], ['GET', `/api/inspirations/${row!.id}`], ['DELETE', `/api/inspirations/${row!.id}`],
    ['PUT', `/api/inspirations/${row!.id}/groups/${groupId}`], ['GET', `/api/inspirations/${row!.id}/who-else`], ['GET', '/api/groups'], ['GET', `/api/groups/${groupId}/inspirations`],
    ['GET', '/api/keeper-keys'], ['POST', '/api/keeper-keys'], ['GET', '/api/share-door'], ['GET', '/api/anything']];
  for (const [method, path] of asks) {
    const answer = await app().request(path, { method, headers: { Authorization: `Bearer ${kim.key}`, 'content-type': 'application/json' }, ...(method === 'GET' ? {} : { body: '{}' }) });
    expect(answer.status, `${method} ${path}`).toBe(403);
  }
  for (const path of ['/api/auth/me', '/api/profiles', '/api/recall', '/api/harvest', '/api/attachments/presign', '/api/share-doorway', '/api/share-door/x']) {
    for (const method of ['GET', 'POST', 'PUT', 'DELETE']) expect(keeperKeyMayPass(method, path, 'share'), `${method} ${path}`).toBe(false);
  }
});

it('no other key opens the share door, nor a cookie, nor a revoked key, and what a phone is told is a sentence', async () => {
  for (const access of ['read_capture', 'read_only'] as const) {
    const other = await student(access);
    expect((await share(other.key, 'x')).status, access).toBe(403);
    expect(keeperKeyMayPass('POST', '/api/share-door', access)).toBe(false);
  }
  const kim = await student();
  expect((await app().request('/api/share-door', { method: 'POST', headers: { Cookie: `waka_session=${kim.key}` }, body: 'x' })).status).toBe(401);
  await t.sql`UPDATE keeper_keys SET revoked_at = now()`;
  const ended = await share(kim.key, 'x');
  expect([ended.status, await ended.text()]).toEqual([401, 'WAKA와 연결이 끊겨 있어요. 설정에서 다시 연결해 주세요.\nThis is no longer connected to WAKA. Connect it again in Settings.']);
  /* A row edited by hand cannot turn a share key into one that reads. */
  await t.sql`UPDATE keeper_keys SET revoked_at = null, access = 'read_capture'`;
  expect((await app().request('/api/anything', { headers: { Authorization: `Bearer ${kim.key}` } })).status).toBe(401);
  expect(await saves()).toHaveLength(0);
});

/* REPLACES "and only while the week is open" (2026-12-29): saving from another app is for everybody with an account. */
it('a share key is made by the person at a browser, whether or not cohorts are on', async () => {
  const kim = await student();
  const make = () => createKeeperKeyRoutes({ authMiddleware: async (c, next) => { c.set('session', { sessionId: 's', account: { id: kim.accountId, email: 'x@example.test' },
    profile: { id: kim.profileId, accountId: kim.accountId, type: 'human', name: 'x', preferredLocale: 'ko-KR' } }); await next(); } })
    .request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ access: 'share', label: 'iPhone' }) });
  const made = await make();
  expect(made.status).toBe(201);
  const { key } = await made.json() as { key: { secret: string; access: string } };
  expect(key.access).toBe('share'); expect(key.secret).toMatch(/^waka_share_[0-9a-f]{48}$/);
  expect((await share(key.secret, '새 키로')).status).toBe(201);
  vi.stubEnv('WAKA_COHORTS', '0');
  expect((await make()).status).toBe(201);
});

it('past what may come in an hour it says so and saves nothing; one sent before is still known (2026-12-29)', async () => {
  const kim = await student(), lee = await student();
  await t.sql`INSERT INTO inspirations (profile_id, text, arrived_via, created_at) SELECT ${kim.profileId}, 'line ' || n, 'share', now() - interval '10 minutes' FROM generate_series(1, ${SHARES_AN_HOUR}) n`;
  const more = await share(kim.key, '하나 더');
  expect([more.status, await more.text()]).toEqual([429, '한 시간에 보낼 수 있는 만큼 다 보냈어요. 나중에 다시 해 주세요.']);
  expect(await saves()).toHaveLength(SHARES_AN_HOUR);
  expect((await share(kim.key, 'line 1')).status).toBe(200);
  expect((await share(lee.key, '하나')).status).toBe(201);
  await t.sql`UPDATE inspirations SET created_at = now() - interval '2 hours'`;
  expect((await share(kim.key, '하나 더')).status).toBe(201);
});

/* A hundred at once were all saved (a reviewer, 2026-12-30): each counted before any was in. */
it('what may come in an hour holds for shares sent together, and the same one sent together is saved once', async () => {
  const kim = await student(), lee = await student();
  /* Several connections, or they stand in line by themselves and nothing is proved. */
  const url = new URL(process.env.DB_CONNECTION_URL!); url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  const many = postgres(url.toString(), { max: 8, prepare: false, onnotice: () => {} });
  state.db = drizzle(many, { schema });
  const all = await Promise.all([
    ...Array.from({ length: SHARES_AN_HOUR + 40 }, (_, n) => share(kim.key, `한꺼번에 온 것 ${n}`)),
    ...Array.from({ length: 8 }, () => share(lee.key, '같은 말을 여러 번')), ...Array.from({ length: 4 }, () => share(lee.key, JPEG(9))),
  ]).finally(async () => { state.db = t.db; await many.end({ timeout: 5 }); });
  const by = (from: number, to: number) => all.slice(from, to).map((answer) => answer.status).sort((a, b) => a - b);
  expect(by(0, SHARES_AN_HOUR + 40)).toEqual([...Array.from({ length: SHARES_AN_HOUR }, () => 201), ...Array.from({ length: 40 }, () => 429)]);
  expect(await all.find((answer) => answer.status === 429)!.text()).toBe('한 시간에 보낼 수 있는 만큼 다 보냈어요. 나중에 다시 해 주세요.');
  expect(by(SHARES_AN_HOUR + 40, SHARES_AN_HOUR + 48)).toEqual([200, 200, 200, 200, 200, 200, 200, 201]);
  expect(by(SHARES_AN_HOUR + 48, SHARES_AN_HOUR + 52)).toEqual([200, 200, 200, 201]);
  const kept = await saves();
  expect(kept.filter((row) => row.profile_id === kim.profileId)).toHaveLength(SHARES_AN_HOUR);
  expect(kept.filter((row) => row.profile_id === lee.profileId)).toHaveLength(2);
}, 60_000);

it('one line out of a dated chat in somebody else\'s name is enough to be asked about in WAKA (2026-12-30)', async () => {
  const kim = await student(), sam = await student('share', 'en-US');
  for (const theirs of [
    '[김하나] [오후 3:12] 내일 병원 가는데 너무 무서워', '[김하나] [오후 3:12] ㅇㅇ', '이 말이 좋았다\n[김하나] [오후 3:12] 내일 병원 가는데 너무 무서워',
    '2026년 12월 3일 오후 3:12, 김하나 : 내일 병원 가는데 무서워',
    '[12/3/26, 3:12:01 PM] Hana: I am scared about tomorrow\n[12/3/26, 3:13:01 PM] 지원 Jiwon: shall I come',
    '12/3/26, 3:12 PM - Hana: I am scared about tomorrow\n12/3/26, 3:13 PM - 지원 Jiwon: shall I come',
    '나와의 채팅\n[한봄] [오후 3:05] 국이 맑더라\n[한봄] [오후 3:07] 2026년 12월 3일 오후 3:12, 김하나 : 무서워\n12/3/26, 3:12 PM - Hana: I am scared',
  ]) {
    const answer = await share(kim.key, theirs);
    expect([answer.status, await answer.text()], theirs).toEqual([422, '이 대화를 모두 직접 썼는지 알 수 없어서 저장하지 않았어요. WAKA 설정의 ‘다른 앱에서 가져오기’에 붙여 넣어 주세요.']);
  }
  expect(await (await share(sam.key, '[Hana] [3:12 PM] I am scared')).text()).toMatch(/^I can’t tell if you wrote/);
  expect(await saves()).toHaveLength(0);
  for (const own of ['[지원 Jiwon] [오후 3:12] 국이 맑더라', '[나] [오후 3:12] 국이 맑더라', '재료: 두부 한 모\n양념: 간장', '엄마: 밥은 먹었니\n나: 응', '12월 3일 오후 3:12, 옥상에서', '나와의 채팅\n[한봄] [오후 3:05] 국이 맑더라\n[한봄] [오후 4:05] 막차가 좋다'])
    expect((await share(kim.key, own)).status, own).toBe(201);
});
