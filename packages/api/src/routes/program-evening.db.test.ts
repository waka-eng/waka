/**
 * THE EVENING'S LINES, AND THE WORDS PRESSED IN THEM (goal `broadcast-lists`,
 * "Lines from a talk"). After a student's last session of the day two or three
 * lines said in their own sessions are brought, once; a press adds the line
 * with the words that reached them, and which words those are is theirs alone.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` returns this file's database,
 * because the save's own route reads it itself. The routes and the database are
 * real; the sentence the speaker is asked is treated as settled, but for the
 * test of what happens while it is not. Speech is invented.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const fake = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../lib/db.js', () => ({ getDb: () => fake.db }));
import { readBroughtBack } from '../lib/brought-back.js';
import { listSaveRequestId } from '../lib/broadcast-lists.js';
import type { AuthEnv } from '../lib/middleware.js';
import { readProgramEvening, type ProgramEvening } from '../lib/program-evening.js';
import { loadSaveMaterials, renderSaveMaterial } from '../lib/save-material.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { SPEAKER_YES_VERSION, speakerSentence } from '../lib/speaker-yes.js';
import { createAdminCohortRoutes } from './admin-cohorts.js';
import { createCohortRoutes } from './cohorts.js';
import { createInspirationsRoutes } from './inspirations.js';
import { createListRoutes } from './lists.js';

let t: TestDatabase, seq = 0;
const asItStands = speakerSentence.settled;
beforeAll(async () => { t = await createTestDatabase(); fake.db = t.db; });
beforeEach(async () => { speakerSentence.settled = true; await t.truncateAll(); vi.stubEnv('WAKA_COHORTS', '1'); vi.stubEnv('WAKA_ADMIN_EMAILS', 'admin@example.test'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); });
afterEach(() => { speakerSentence.settled = asItStands; vi.unstubAllEnvs(); });
afterAll(async () => { await t.cleanup(); });

type Who = AuthenticatedSession;
async function person(email = `eve-${++seq}@example.test`): Promise<Who> {
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, now()) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${`사람 ${++seq}`}) RETURNING id`;
  const [session] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at) VALUES (${profile!.id}, ${`eve-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return { sessionId: session!.id, account: { id: account!.id, email, emailVerified: true }, profile: { id: profile!.id, accountId: account!.id, type: 'human', name: 'x', preferredLocale: 'ko-KR' } } as never;
}
const send = (who: Who, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', who); await next(); };
  const getDatabase = () => t.db as never;
  return new Hono<AuthEnv>().route('/groups', createCohortRoutes({ authMiddleware })).route('/lists', createListRoutes({ getDatabase, authMiddleware }))
    .route('/inspirations', createInspirationsRoutes({ getDatabase, authMiddleware })).route('/admin', createAdminCohortRoutes({ getDatabase, authMiddleware, hubAvailable: () => true }))
    .request(path, { method, headers: { 'Content-Type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
};
/** A day of three sessions, at nine, eleven and two, and the evening after it. */
const DAY = '2027-01-12', at = (hour: number, day = DAY) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00+09:00`), EVENING = at(20);
interface Program { groupId: string; owner: Who; sessions: string[] }
async function program(owner: Who, ...students: Who[]): Promise<Program> {
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code, timezone) VALUES ('겨울학교', 'cohort', ${`e-${++seq}`}, 'Asia/Seoul') RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group!.id}, ${owner.profile.id}, 'owner')`;
  for (const one of students) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${one.profile.id})`;
  const sessions: string[] = [];
  for (const [title, hour] of [['첫 강연', 9], ['둘째 강연', 11], ['셋째 강연', 14]] as const) {
    const [row] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${group!.id}, ${title}, ${at(hour).toISOString()}, ${at(hour + 1).toISOString()}) RETURNING id`;
    sessions.push(row!.id as string);
  }
  return { groupId: group!.id as string, owner, sessions };
}
interface List { id: string; revision: number; items: Array<{ id: string; body: string; revision: number; phrases: string[] | null }> }
const listOf = async (answer: Response) => { expect(answer.status).toBeLessThan(300); return (await answer.json() as { list: List }).list; };
/** The session's transcript, in which these were said, by its speaker. */
async function heard(of: Program, session: number, words: string[]) {
  await t.sql`INSERT INTO talk_recordings (group_moment_id, group_id, source, key, started_at, seconds, speaker_said_yes_at, expires_at)
    VALUES (${of.sessions[session]!}, ${of.groupId}, 'transcript', ${`t-${++seq}`}, now(), 60, now(), now() + interval '7 days') ON CONFLICT DO NOTHING`;
  for (const text of words) await t.sql`INSERT INTO talk_transcript_lines (group_moment_id, position, from_second, to_second, text, by_speaker) VALUES (${of.sessions[session]!}, ${++seq}, 0, 1, ${text}, true)`;
}
async function said(of: Program, session: number, items: Array<string | object>, publish = true): Promise<List> {
  await heard(of, session, items.flatMap((item) => (typeof item === 'string' ? [item] : 'fromTalk' in item ? [] : [(item as { body: string }).body, (item as { secondaryText?: string }).secondaryText ?? []].flat())));
  const list = await listOf(await send(of.owner, 'POST', `/groups/${of.groupId}/lists`, { title: '오늘 들은 말', groupMomentId: of.sessions[session], items: items.map((item) => ({ kind: 'text', fromTalk: true, ...(typeof item === 'string' ? { body: item } : item) })) }));
  return publish ? listOf(await send(of.owner, 'POST', `/groups/${of.groupId}/lists/${list.id}/publish`, { expectedRevision: list.revision, speakerYes: SPEAKER_YES_VERSION })) : list;
}
const evening = (who: Who, now = EVENING, cohortsOn = true) => readProgramEvening(t.db as never, { profileId: who.profile.id, cohortsOn, now });
const words = (of: ProgramEvening | null) => of?.lines.map((line) => line.body) ?? null;
const BOAT = '물이 새는 배는 노를 더 세게 젓는다고 빨라지지 않아요', LAMP = '등대는 배를 쫓아가지 않아요', ROPE = '밧줄은 묶을 때보다 풀 때 배워요';
const PHRASES = ['물이 새는 배는', '노를 더 세게 젓는다고', '빨라지지 않아요'];
const add = (who: Who, item: List['items'][number], pressed?: string, times = 1) => send(who, 'POST', '/inspirations', { text: item.body, kind: 'note', source: 'app', arrivedVia: 'list', fromList: { itemId: item.id, revision: item.revision, times, ...(pressed ? { pressed } : {}) } }, { 'Idempotency-Key': listSaveRequestId(item.id, item.revision, times) });
const pressedOf = async (who: Who) => (await t.sql`SELECT pressed_phrase AS p FROM broadcast_item_saves WHERE profile_id = ${who.profile.id}`).map((row) => row.p as string | null);

it('comes after the last session of the day, until five the next morning, one line a session in the day\'s order', async () => {
  const [owner, kim, stranger] = [await person(), await person(), await person()]; const of = await program(owner, kim);
  await said(of, 2, [LAMP]); await said(of, 0, [{ body: BOAT, phrases: PHRASES, secondaryText: 'A leaking boat is not made faster by rowing harder.' }, ROPE]);
  expect(await evening(kim, at(14))).toBeNull(); expect(await evening(kim, at(8, '2027-01-13'))).toBeNull();
  const tonight = (await evening(kim, at(4, '2027-01-13')))!;
  expect(tonight.night).toBe(DAY);
  expect(tonight.lines).toMatchObject([
    { body: BOAT, original: 'A leaking boat is not made faster by rowing harder.', phrases: PHRASES, attribution: null, session: { title: '첫 강연', startsAt: at(9).toISOString() } },
    { body: LAMP, original: null, phrases: [LAMP], session: { title: '셋째 강연' } }]);
  expect(JSON.stringify(tonight)).not.toMatch(/speakerYes|saidIn|savers/u);
  for (const who of [owner, stranger]) expect(await evening(who)).toBeNull();
  expect(await evening(kim, EVENING, false)).toBeNull();
  /* and home hands none of them over one at a time */
  expect(await (await send(kim, 'GET', '/lists/items')).json()).toEqual({ shared: [], archived: [] });
});

it('nothing while the speaker\'s sentence is open, without their yes, from a draft, from what the organizer wrote, or from one session alone', async () => {
  const [owner, kim] = [await person(), await person()]; const of = await program(owner, kim);
  await said(of, 0, [BOAT]); expect(await evening(kim)).toBeNull();
  await said(of, 1, [LAMP], false); await said(of, 1, [{ body: '내가 적은 줄', fromTalk: false }]); expect(await evening(kim)).toBeNull();
  const second = await said(of, 1, [LAMP]); expect(words(await evening(kim))).toEqual([BOAT, LAMP]);
  speakerSentence.settled = false; expect(await evening(kim)).toBeNull(); speakerSentence.settled = true;
  await listOf(await send(owner, 'POST', `/groups/${of.groupId}/lists/${second.id}/archive`, { expectedRevision: second.revision }));
  expect(await evening(kim)).toBeNull();
});

it('a session of another team, or of one they have not named, is not theirs', async () => {
  const [owner, kim] = [await person(), await person()]; const of = await program(owner, kim);
  await said(of, 0, [BOAT]); await said(of, 1, [LAMP]); await said(of, 2, [ROPE]);
  const [team] = await t.sql`INSERT INTO cohort_groupings (group_id, kind, label) VALUES (${of.groupId}, 'team', '1조') RETURNING id`;
  await t.sql`UPDATE group_moments SET grouping_id = ${team!.id} WHERE id = ${of.sessions[1]!}`;
  expect(words(await evening(kim))).toEqual([BOAT, ROPE]);
  await t.sql`INSERT INTO cohort_grouping_members (group_id, profile_id, grouping_id, kind) VALUES (${of.groupId}, ${kim.profile.id}, ${team!.id}, 'team')`;
  expect(words(await evening(kim))).toEqual([BOAT, LAMP, ROPE]);
});

it('the line nearest their own writing is the one brought from its session, and no other student\'s writing counts', async () => {
  const [owner, kim, lee] = [await person(), await person(), await person()]; const of = await program(owner, kim, lee);
  /* not the last evening: on that one what they wrote themselves comes instead */
  await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) SELECT id, '내일 강연', ${at(9, '2027-01-13').toISOString()}, ${at(10, '2027-01-13').toISOString()} FROM groups`;
  await said(of, 0, ['돛은 바람을 고르지 않아요', LAMP]); await said(of, 1, [ROPE]);
  await t.sql`INSERT INTO inspirations (profile_id, text, source, created_at) VALUES (${kim.profile.id}, '등대 같은 사람이 되고 싶다', 'app', ${at(10).toISOString()})`;
  expect(words(await evening(kim))).toEqual([LAMP, ROPE]);
  expect(words(await evening(lee))).toEqual(['돛은 바람을 고르지 않아요', ROPE]);
});

it('brought once: shown is kept, and a line they added or passed is not brought', async () => {
  const [owner, kim, lee] = [await person(), await person(), await person()]; const of = await program(owner, kim, lee);
  const first = await said(of, 0, [BOAT]); await said(of, 1, [LAMP]); const third = await said(of, 2, [ROPE]);
  expect((await add(kim, first.items[0]!)).status).toBe(201);
  expect(words(await evening(kim))).toEqual([LAMP, ROPE]);
  expect((await send(kim, 'PUT', `/lists/items/${third.items[0]!.id}/dismiss`)).status).toBe(204);
  expect(await evening(kim)).toBeNull();
  const night = new Date().toISOString().slice(0, 10);
  for (const body of [{ night: 'soon' }, { night: '2019-01-01' }, {}]) expect((await send(lee, 'POST', '/lists/evening/shown', body)).status).toBe(400);
  for (const _ of [1, 2]) expect((await send(lee, 'POST', '/lists/evening/shown', { night })).status).toBe(204);
  expect(await t.sql`SELECT profile_id, night::text AS night FROM program_evenings`).toEqual([{ profile_id: lee.profile.id, night }]);
  expect(words(await evening(lee))).toHaveLength(3);
  await t.sql`UPDATE program_evenings SET night = ${DAY}`;
  expect(await evening(lee)).toBeNull();
  vi.stubEnv('WAKA_COHORTS', '0'); expect((await send(lee, 'POST', '/lists/evening/shown', { night })).status).toBe(404);
});

it('what is their own comes first: on the last evening no line is brought beside it, nor after it was answered', async () => {
  const [owner, kim, lee, park] = [await person(), await person(), await person(), await person()], of = await program(owner, kim, lee, park);
  await said(of, 0, [BOAT]); await said(of, 1, [LAMP]);
  const [bus] = await t.sql`INSERT INTO cohort_groupings (group_id, kind, label) VALUES (${of.groupId}, 'team', '파란 조') RETURNING id`;
  /* the program's last talk is somebody else's, at seven: until it ends nobody knows what of theirs will stand */
  const [late] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at, grouping_id) VALUES (${of.groupId}, '파란 조 모임', ${at(18).toISOString()}, ${at(19).toISOString()}, ${bus!.id}) RETURNING id`;
  for (const one of [kim, lee]) await t.sql`INSERT INTO inspirations (profile_id, text, source, created_at) VALUES (${one.profile.id}, '동네에 작은 책방을 하나 열고 싶다', 'app', ${at(13).toISOString()})`;
  expect(words(await evening(park, at(16)))).toBeNull(); expect(words(await evening(park))).toHaveLength(2);
  expect(await readBroughtBack(t.db as never, kim.profile.id, { today: at(0), now: EVENING, programs: true })).toMatchObject({ kind: 'evening' });
  expect(await evening(kim)).toBeNull();
  /* picked, or passed: that was the evening's one thing */
  for (const [one, answer] of [[kim, 'picked'], [lee, 'passed']] as const) {
    const [own] = await t.sql`SELECT id FROM inspirations WHERE profile_id = ${one.profile.id}`;
    await t.sql`INSERT INTO brought_back (profile_id, group_id, inspiration_id, kind, answer, shown_at, answered_at) VALUES (${one.profile.id}, ${of.groupId}, ${own!.id}, 'evening', ${answer}, ${EVENING.toISOString()}, ${EVENING.toISOString()})`;
    expect(await readBroughtBack(t.db as never, one.profile.id, { today: at(0), now: at(21), programs: true })).toBeNull();
    expect(await evening(one, at(21))).toBeNull();
  }
  /* an evening that is not the last is the lines' own */
  await t.sql`DELETE FROM brought_back`; await t.sql`UPDATE group_moments SET starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day' WHERE id = ${late!.id}`;
  expect(words(await evening(kim, at(16)))).toHaveLength(2);
});
it('none for two days after words like these', async () => {
  const [owner, kim] = [await person(), await person()]; const of = await program(owner, kim);
  await said(of, 0, [BOAT]); await said(of, 1, [LAMP]);
  await t.sql`INSERT INTO inspirations (profile_id, text, source, created_at) VALUES (${kim.profile.id}, '죽고 싶어', 'app', ${at(10).toISOString()})`;
  expect(await evening(kim)).toBeNull();
});
it('none while the newest thing they saved is hard, and the lines again once an ordinary one came after it', async () => {
  const [owner, kim] = [await person(), await person()]; const of = await program(owner, kim);
  await said(of, 0, [BOAT]); await said(of, 1, [LAMP]);
  await t.sql`INSERT INTO inspirations (profile_id, text, source, tender, created_at) VALUES (${kim.profile.id}, '할머니가 지난밤에 돌아가셨다', 'app', true, ${at(10).toISOString()})`;
  expect(await evening(kim)).toBeNull();
  await t.sql`INSERT INTO inspirations (profile_id, text, source, tender, created_at) VALUES (${kim.profile.id}, '빵을 샀다.', 'app', false, ${at(11).toISOString()})`;
  expect(words(await evening(kim))).toHaveLength(2);
});

it('a press adds one save with the words that reached them, moves to others, and is read first when a thought is made', async () => {
  const [owner, kim, lee] = [await person(), await person(), await person()]; const of = await program(owner, kim, lee);
  const item = (await said(of, 0, [{ body: BOAT, phrases: PHRASES }])).items[0]!, door = `/lists/items/${item.id}/pressed`;
  expect((await send(kim, 'PUT', door, { phrase: PHRASES[0] })).status, 'pressed before it is theirs').toBe(404);
  const saved = (await (await add(kim, item, PHRASES[1])).json() as { inspiration: { id: string } }).inspiration;
  expect(await pressedOf(kim)).toEqual([PHRASES[1]]);
  /* the same key again, late: the same save, and what they pressed since stands, or stays out */
  for (const since of [PHRASES[0]!, null]) {
    expect((await send(kim, 'PUT', door, { phrase: since })).status).toBe(204);
    expect((await add(kim, item, PHRASES[1])).status).toBe(200); expect(await pressedOf(kim)).toEqual([since]);
  }
  /* a second phone, told the save stood, sends its press by itself */
  expect((await add(kim, item, PHRASES[2])).status).toBe(200); expect((await send(kim, 'PUT', door, { phrase: PHRASES[2] })).status).toBe(204);
  expect(await pressedOf(kim)).toEqual([PHRASES[2]]);
  expect((await t.sql`SELECT count(*)::int AS n FROM inspirations`)[0]!.n).toBe(1);
  expect((await send(kim, 'PUT', door, { phrase: '하지 않은 말' })).status).toBe(404);
  expect((await send(lee, 'PUT', door, { phrase: PHRASES[0] })).status).toBe(404);
  const material = (await loadSaveMaterials(t.db as never, kim.profile.id, [saved.id])).get(saved.id)!;
  const rendered = renderSaveMaterial(material, 600).split('\n');
  expect(rendered[1]).toContain(PHRASES[2]); expect(rendered[1]).not.toContain(PHRASES[0]); expect(rendered[2]).toContain(BOAT);
  const mine = await (await send(kim, 'GET', '/inspirations')).json() as { inspirations: Array<{ fromProgram: object }> };
  expect(mine.inspirations[0]!.fromProgram).toEqual({ key: of.sessions[0], title: '첫 강연', pressed: PHRASES[2] });
  expect((await send(kim, 'PUT', door, { phrase: null })).status).toBe(204); expect(await pressedOf(kim)).toEqual([null]);
  /* words that are not in the line come with the save: it is saved, and they are not kept */
  await add(lee, item, '하지 않은 말'); expect(await pressedOf(lee)).toEqual([null]);
});

it('goes when the save goes, or no longer says it; comes back with it from Trash', async () => {
  const [owner, kim] = [await person(), await person()]; const of = await program(owner, kim);
  const item = (await said(of, 0, [{ body: BOAT, phrases: PHRASES }])).items[0]!;
  const { id } = (await (await add(kim, item, PHRASES[1])).json() as { inspiration: { id: string } }).inspiration;
  expect((await send(kim, 'DELETE', `/inspirations/${id}`)).status).toBeLessThan(300);
  expect(await t.sql`SELECT inspiration_id, pressed_phrase FROM broadcast_item_saves`).toEqual([{ inspiration_id: null, pressed_phrase: null }]);
  const back = await send(kim, 'POST', `/inspirations/deleted/${id}/restore`); expect(back.status, await back.clone().text()).toBeLessThan(300);
  expect(await pressedOf(kim)).toEqual([PHRASES[1]]);
  expect((await send(kim, 'PATCH', `/inspirations/${id}`, { text: `${PHRASES[1]}, 나도 그랬다` })).status).toBe(200); expect(await pressedOf(kim)).toEqual([PHRASES[1]]);
  expect((await send(kim, 'PATCH', `/inspirations/${id}`, { text: '다른 이야기' })).status).toBe(200); expect(await pressedOf(kim)).toEqual([null]);
  /* any other way a save goes, too */
  await send(kim, 'PATCH', `/inspirations/${id}`, { text: BOAT }); await send(kim, 'PUT', `/lists/items/${item.id}/pressed`, { phrase: PHRASES[0] }); expect(await pressedOf(kim)).toEqual([PHRASES[0]]);
  await t.sql`DELETE FROM inspirations WHERE id = ${id}`; expect(await pressedOf(kim)).toEqual([null]);
});

it('no answer an organizer, an admin or a classmate gets changes by one letter when somebody presses', async () => {
  const [owner, admin, ...students] = [await person(), await person('admin@example.test'), await person(), await person(), await person(), await person(), await person(), await person()]; const of = await program(owner, ...students);
  const list = await said(of, 0, [{ body: BOAT, phrases: PHRASES }]), item = list.items[0]!;
  for (const one of students.slice(0, 5)) await add(one, item);
  const others = students[5]!;
  const doors: Array<[Who, string]> = [[owner, `/groups/${of.groupId}/lists`], [owner, `/groups/${of.groupId}/roster`], [owner, `/groups/${of.groupId}/outcomes`], [owner, `/groups/${of.groupId}/reading-totals`], [owner, `/groups/${of.groupId}/meeting-totals`],
    [owner, `/groups/${of.groupId}/moments/${of.sessions[0]}/after`], [admin, `/admin/${of.groupId}/lists`], [admin, `/admin/${of.groupId}`], [admin, '/admin'],
    [others, '/lists'], [others, '/lists/lines'], [others, '/lists/items'], [others, `/lists/${list.id}`], [others, `/groups/${of.groupId}/moments/${of.sessions[0]}/after`]];
  const all = () => Promise.all(doors.map(async ([who, door]) => { const answer = await send(who, 'GET', door); return [door, answer.status, await answer.text()]; }));
  const before = await all();
  expect(before.filter(([, status]) => status === 200).length, JSON.stringify(before.map(([door, status]) => [door, status]))).toBeGreaterThanOrEqual(9);
  for (const [index, one] of students.slice(0, 5).entries()) expect((await send(one, 'PUT', `/lists/items/${item.id}/pressed`, { phrase: PHRASES[index % 3] })).status).toBe(204);
  expect(await all()).toEqual(before);
});

it('where a line breaks is the organizer\'s to put right, asks the speaker nothing, and leaves a save of it the one save', async () => {
  const [owner, kim] = [await person(), await person()]; const of = await program(owner, kim);
  const list = await said(of, 0, [{ body: BOAT, phrases: PHRASES }]), item = list.items[0]!, door = `/groups/${of.groupId}/lists/${list.id}`;
  await add(kim, item, PHRASES[1]);
  const put = (more: object, revision = list.revision) => send(owner, 'PUT', door, { expectedRevision: revision, title: 'x', items: [{ id: item.id, kind: 'text', body: BOAT, ...more }] });
  for (const phrases of [['물이 새는 배는'], [...PHRASES].reverse(), [...PHRASES, '더'], [' ', BOAT]]) expect((await put({ phrases })).status).toBe(400);
  await t.sql`UPDATE broadcast_lists SET speaker_yes_wording = 'older'`;
  const moved = await listOf(await put({ phrases: ['물이 새는 배는 노를', '더 세게 젓는다고 빨라지지 않아요'] }));
  expect(moved.items[0]).toMatchObject({ revision: 1, phrases: ['물이 새는 배는 노를', '더 세게 젓는다고 빨라지지 않아요'] });
  expect((await listOf(await put({}, moved.revision))).items[0]!.phrases).toHaveLength(2);
  expect((await listOf(await put({ phrases: [BOAT] }, moved.revision + 1))).items[0]!.phrases).toBeNull();
  /* the words beside it are the speaker's too */
  expect((await put({ secondaryText: BOAT }, moved.revision + 2)).status).toBe(409);
  expect((await put({ secondaryText: 'New words nobody said' }, moved.revision + 2)).status).toBe(400);
  expect(await pressedOf(kim)).toEqual([PHRASES[1]]);
});

it('added on one phone, then again on another that had read the line as the organizer rewrote it: one save', async () => {
  const [owner, kim] = [await person(), await person()]; const of = await program(owner, kim);
  const item = (await said(of, 0, [{ body: BOAT, phrases: PHRASES }])).items[0]!;
  const first = await (await add(kim, item, PHRASES[0])).json() as { inspiration: { id: string } };
  await t.sql`UPDATE broadcast_items SET revision = 2, body = ${`${BOAT}.`}`;
  const again = await add(kim, { ...item, body: `${BOAT}.`, revision: 2 }, PHRASES[1]);
  expect(again.status).toBeLessThan(300); expect(((await again.json()) as typeof first).inspiration.id).toBe(first.inspiration.id);
  expect((await t.sql`SELECT count(*)::int AS n FROM inspirations`)[0]!.n).toBe(1);
  expect((await send(kim, 'DELETE', `/inspirations/${first.inspiration.id}`)).status).toBeLessThan(300);
  expect((await add(kim, { ...item, revision: 2 }, undefined, 2)).status).toBe(201);
});

it('pressed on a second phone, on a line held already: a new key moves the light, and the same key moves nothing until that phone sends its press', async () => {
  const [owner, kim, lee] = [await person(), await person(), await person()]; const of = await program(owner, kim, lee);
  const item = (await said(of, 0, [{ body: BOAT, phrases: PHRASES }])).items[0]!;
  await add(kim, item, PHRASES[0]); await add(lee, item, PHRASES[0]);
  /* it had not heard of the save: the same key, answered 200 since the save stood, and then its press by itself */
  expect((await add(kim, item, PHRASES[1])).status).toBe(200); expect(await pressedOf(kim)).toEqual([PHRASES[0]]);
  expect((await send(kim, 'PUT', `/lists/items/${item.id}/pressed`, { phrase: PHRASES[1] })).status).toBe(204); expect(await pressedOf(kim)).toEqual([PHRASES[1]]);
  /* it had read the line as rewritten: a new key */
  await t.sql`UPDATE broadcast_items SET revision = 2`;
  expect((await add(kim, { ...item, revision: 2 }, PHRASES[2])).status).toBeLessThan(300); expect(await pressedOf(kim)).toEqual([PHRASES[2]]);
  /* added from there with no phrase at all, nothing goes out; and nobody else's moves */
  await add(kim, { ...item, revision: 2 }); expect(await pressedOf(kim)).toEqual([PHRASES[2]]); expect(await pressedOf(lee)).toEqual([PHRASES[0]]);
  expect((await t.sql`SELECT count(*)::int AS n FROM inspirations WHERE profile_id = ${kim.profile.id}`)[0]!.n).toBe(1);
});
