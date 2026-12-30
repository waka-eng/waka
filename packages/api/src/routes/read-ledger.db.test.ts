/**
 * THE LEDGER OF EVERY READ OF A PERSON'S DATA BY SOMEONE ELSE, AND THE
 * PROGRAM'S OUTCOMES REPORT, on real Postgres and through the real doors
 * (goal `the-week-comes-home`, "What has to be true", 4: WAKA can be paid
 * for without selling the people in it).
 *
 * THE RULES THIS HOLDS:
 *   - EVERY READ IS WRITTEN AT THE DOOR. Every cohort route is called, as
 *     the organizer and as a student. For every answer, each person in it
 *     other than the asker has a line: whose data, who read, in which seat,
 *     which door, today. A route in `READ_DOORS` that this file does not
 *     call fails here, so a new door is driven before it ships;
 *   - NO NAME WITHOUT AN ID. The door finds a person by `profileId`; no
 *     answer carries a person's name without theirs beside it;
 *   - A READ THAT CANNOT BE WRITTEN DOWN IS NOT SERVED, and a door that
 *     names a person without being listed is refused;
 *   - APPEND-ONLY, ERASED WITH THE PERSON, IN THEIR OWN EXPORT, SERVED TO
 *     NOBODY ELSE;
 *   - THE OUTCOMES REPORT IS COUNTS ONLY: no person, no name, no id of a
 *     person or a save, no word anyone wrote, and no figure about fewer
 *     than five people, not even by taking one figure from another.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `requireAuth` only, by injecting the
 * session, as in `cohorts.db.test.ts`. The database is real (every
 * migration, the real keys, checks and trigger). Names and saves mix Korean
 * and English.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import { Hono, type MiddlewareHandler } from 'hono';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import * as schema from '../db/index.js';
import { eraseAccount } from '../lib/account-erasure.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import type { AuthEnv } from '../lib/middleware.js';
import { heldBack, OUTCOME_FIGURES, OUTCOMES_FLOOR, readOutcomesReport, renderOutcomesReport, type OutcomesReport } from '../lib/outcomes-report.js';
import { assembleProfileExport } from '../lib/profile-export.js';
import { noteReads, peopleIn, READ_DOORS, readLedger } from '../lib/read-ledger.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';

let t: TestDatabase;
let seq = 0;
let flagOn = true;
const ORGANIZER = 'organizer@example.test';
const NAMES = ['지민 Jimin', 'Ben 벤', 'Chloe 클로이', '도윤 Doyun', 'Eve 이브', '하늘 Haneul', '서연 Seoyeon', 'Mina 미나', '준 Jun', 'Noah 노아'];
const WORDS = ['작은 팀이 big company보다 빨리 배운다 🌱', '한강 자전거 Han river', 'quarterly 예산 spreadsheet', '당도계 sweetness meter', '첫 고객 first customer', '느린 여행 slow travel', '새벽 수영 dawn swim', '손글씨 handwriting', '동네 빵집 bakery', '오래된 지도 old maps'];

interface Person { profileId: string; accountId: string; name: string; session: AuthenticatedSession }

async function seedPerson(name: string, opts: { email?: string; verified?: boolean } = {}): Promise<Person> {
  seq += 1;
  const email = opts.email ?? `ledger-${seq}@example.test`;
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, ${opts.verified ? new Date().toISOString() : null}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`ledger-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string, accountId: account!.id as string, name,
    session: { sessionId: sessionRow!.id as string, account: { id: account!.id as string, email },
      profile: { id: profile!.id as string, accountId: account!.id as string, type: 'human', name, preferredLocale: 'ko-KR' } },
  };
}

function appFor(person: Person | null, getDatabase: () => unknown = () => t.db): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => {
    if (!person) return c.json({ error: 'Authentication required' }, 401);
    c.set('session', person.session);
    await next();
  };
  const deps = { getDatabase: getDatabase as never, authMiddleware: auth, available: () => flagOn, sharedPrinciples: () => flagOn, mayOrganize: (email: string) => email === ORGANIZER,
    askWeekReading: async () => undefined, askPodSteps: async () => undefined, askMarkQuotes: async () => undefined };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createCohortPlacementRoutes(deps as never));
  app.route('/api/groups', createCohortRoutes(deps as never));
  return app;
}

const json = (body: unknown, method = 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const ledger = () => t.sql`SELECT * FROM group_read_ledger ORDER BY at, door, read_profile_id`;

/**
 * A cohort after its week: ten students under one talk that has ended, each
 * with a save in the cohort, two of them with the same rare link; two
 * meetings; nine said yes to a pod, four are seated in one and a second
 * proposal waits.
 */
async function week() {
  const organizer = await seedPerson('Organizer 진행자', { email: ORGANIZER, verified: true });
  const made = await appFor(organizer).request('/api/groups', json({ name: 'SNUTI 2027 서울', timezone: 'Asia/Seoul' }));
  expect(made.status).toBe(201);
  const { cohort } = await made.json() as { cohort: { id: string; joinCode: string } };
  const scheduled = await appFor(organizer).request(`/api/groups/${cohort.id}/moments`, json({ moments: [
    { title: '첫 talk: Founders', speaker: 'Host', startsAt: '2026-01-24T10:00:00+09:00', endsAt: '2026-01-24T11:00:00+09:00' },
  ] }, 'PUT'));
  const momentId = ((await scheduled.json()) as { moments: { id: string }[] }).moments[0]!.id;
  const students: Person[] = [];
  for (const name of NAMES) {
    const student = await seedPerson(name);
    expect((await appFor(student).request('/api/groups/join', json({ code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION }))).status).toBe(200);
    students.push(student);
  }
  const saves: string[] = [];
  for (const [index, student] of students.entries()) {
    const [row] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${student.profileId}, ${WORDS[index]!}) RETURNING id`;
    saves.push(row!.id as string);
    if (index < 2) await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url) VALUES (${student.profileId}, ${row!.id}, 'link', 'https://example.com/talks/founders')`;
    expect((await appFor(student).request(`/api/inspirations/${row!.id}/groups/${cohort.id}`, json({ momentId }, 'PUT'))).status).toBe(200);
  }
  /* a private save each: in nothing that follows */
  for (const student of students) await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${student.profileId}, '비공개 private: 아무도 보면 안 돼요')`;
  const pair = async (a: Person, b: Person) => {
    const [first, second] = [a.profileId, b.profileId].sort();
    const [row] = await t.sql`INSERT INTO cohort_meetings (group_id, first_profile_id, second_profile_id) VALUES (${cohort.id}, ${first!}, ${second!}) RETURNING id`;
    return row!.id as string;
  };
  const meetingId = await pair(students[0]!, students[1]!);
  await pair(students[2]!, students[3]!);
  for (const student of students.slice(0, 9)) expect((await appFor(student).request(`/api/groups/${cohort.id}/pod-yes`, json({ city: 'Seoul' }, 'PUT'))).status).toBe(200);
  const proposed = await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, { method: 'POST' });
  expect(proposed.status).toBe(201);
  const { proposals } = await proposed.json() as { proposals: { id: string; members: { profileId: string }[] }[] };
  /* Groups come from random ids. The four are seated in the group that already
     holds most of them: were they the whole of another one, it would be left
     empty and nothing would wait. */
  const four = new Set(students.slice(0, 4).map((s) => s.profileId));
  const holds = (p: { members: { profileId: string }[] }) => p.members.filter((m) => four.has(m.profileId)).length;
  const home = [...proposals].sort((a, b) => holds(b) - holds(a))[0]!;
  const approved = await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals/${home.id}/decision`,
    json({ approve: true, line: '작은 팀 small teams', members: students.slice(0, 4).map((s) => s.profileId) }));
  expect(approved.status).toBe(200);
  const waiting = ((await approved.json()) as { proposals: { id: string; status: string; members: unknown[] }[] }).proposals.find((p) => p.status === 'proposed' && p.members.length);
  expect(waiting).toBeTruthy();
  await t.sql`DELETE FROM group_read_ledger`;
  return { organizer, cohort, momentId, students, saves, meetingId, proposalId: waiting!.id };
}
type Week = Awaited<ReturnType<typeof week>>;

/** Every request this file makes of a cohort door, by the route it is declared as. */
function doors(w: Week) {
  const g = `/api/groups/${w.cohort.id}`, [jimin] = w.students;
  const as = (who: Person, route: string, path: string, init?: RequestInit) => ({ who, route, path, init });
  return [
    as(w.organizer, 'GET /:groupId/roster', `${g}/roster`),
    as(w.organizer, 'GET /:groupId/pod-proposals', `${g}/pod-proposals`),
    as(w.organizer, 'POST /:groupId/pod-proposals/:proposalId/decision', `${g}/pod-proposals/${w.proposalId}/decision`, json({ approve: false })),
    as(w.organizer, 'POST /:groupId/pod-proposals', `${g}/pod-proposals`, { method: 'POST' }),
    as(w.organizer, 'GET /:groupId/reading-totals', `${g}/reading-totals`),
    as(w.organizer, 'GET /:groupId/meeting-totals', `${g}/meeting-totals`),
    as(w.organizer, 'GET /:groupId/outcomes', `${g}/outcomes`),
    as(w.organizer, 'POST /:groupId/meetings', `${g}/meetings`, { method: 'POST' }),
    as(w.organizer, 'POST /:groupId/pod-steps', `${g}/pod-steps`, { method: 'POST' }),
    as(w.organizer, 'GET /:groupId/people', `${g}/people`),
    as(jimin!, 'GET /', '/api/groups'),
    as(jimin!, 'GET /:groupId/moments', `${g}/moments`),
    as(jimin!, 'GET /:groupId/people', `${g}/people`),
    as(jimin!, 'GET /:groupId/field', `${g}/field`),
    /* the shared-principles door (principles-find-people, phase 5), with its second flag on here */
    as(jimin!, 'GET /:groupId/principles', `${g}/principles`),
    as(jimin!, 'GET /:groupId/moments/:momentId/after', `${g}/moments/${w.momentId}/after`),
    as(jimin!, 'GET /:groupId/pod', `${g}/pod`),
    as(jimin!, 'PUT /:groupId/pod-yes', `${g}/pod-yes`, json({ city: '서울' }, 'PUT')),
    as(jimin!, 'PUT /:groupId/pod-step/answer', `${g}/pod-step/answer`, json({ answer: 'done' }, 'PUT')),
    as(jimin!, 'PUT /:groupId/pod-met', `${g}/pod-met`, json({ met: true, how: 'online' }, 'PUT')),
    as(jimin!, 'GET /:groupId/meetings', `${g}/meetings`),
    as(jimin!, 'PUT /:groupId/meetings/:meetingId/answer', `${g}/meetings/${w.meetingId}/answer`, json({ answer: 'keep_talking' }, 'PUT')),
    as(jimin!, 'GET /:groupId/week-reading', `${g}/week-reading`),
    as(jimin!, 'GET /:groupId/week-reading/offer', `${g}/week-reading/offer`),
    as(jimin!, 'GET /:groupId/tonight', `${g}/tonight`),
    as(jimin!, 'GET /:id/groups/:groupId', `/api/inspirations/${w.saves[0]}/groups/${w.cohort.id}`),
    as(jimin!, 'GET /:id/who-else', `/api/inspirations/${w.saves[0]}/who-else`),
    as(w.students[1]!, 'DELETE /:groupId/pod-yes', `${g}/pod-yes`, { method: 'DELETE' }),
  ];
}

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); flagOn = true; });

it('EVERY READ IS WRITTEN AT THE DOOR: each person in an answer, other than the asker, has a line for that door before the answer is served', async () => {
  const w = await week();
  const everyone = [w.organizer, ...w.students];
  await t.sql`INSERT INTO pod_steps (pod_group_id, body, inspiration_ids, from_shown) SELECT g.id, '같이 해볼 것 one thing', ARRAY[]::uuid[], true FROM groups g WHERE g.kind = 'pod'`;
  const driven = new Set<string>();
  let named = 0;
  for (const door of doors(w)) {
    const res = await appFor(door.who).request(door.path, door.init);
    expect(res.status, door.route).toBeLessThan(300);
    driven.add(door.route);
    const text = await res.text();
    const read = text ? peopleIn(JSON.parse(text), door.who.profileId) : [];
    /* NO NAME WITHOUT AN ID: whoever's name is in the answer, their id is too */
    for (const person of everyone) if (person !== door.who && text.includes(JSON.stringify(person.name).slice(1, -1))) expect(read, `${door.route} names ${person.name}`).toContain(person.profileId);
    if (!read.length) continue;
    named += 1;
    const name = READ_DOORS[door.route];
    expect(name, `${door.route} names a person and is not a listed door`).toBeTruthy();
    const lines = await t.sql`SELECT read_profile_id, reader_seat, day::text AS day FROM group_read_ledger
      WHERE reader_profile_id = ${door.who.profileId} AND door = ${name!} AND group_id = ${w.cohort.id}`;
    expect(lines.map((line) => line.read_profile_id).sort(), door.route).toEqual(expect.arrayContaining(read));
    for (const line of lines) {
      expect(line.reader_seat).toBe(door.who === w.organizer ? 'organizer' : 'member');
      expect(line.day).toBe(new Date().toISOString().slice(0, 10));
    }
  }
  /* every listed door was driven, and the ones that matter did name somebody */
  expect(Object.keys(READ_DOORS).filter((route) => !driven.has(route))).toEqual([]);
  expect(named).toBeGreaterThanOrEqual(10);
  /* nobody is written as reading themself, and a line holds no word and no name */
  const all = await ledger();
  expect(all.filter((line) => line.read_profile_id === line.reader_profile_id)).toEqual([]);
  expect(Object.keys(all[0]!).sort()).toEqual(['at', 'day', 'door', 'group_id', 'id', 'read_profile_id', 'reader_profile_id', 'reader_seat']);
  expect(JSON.stringify(all)).not.toMatch(/Jimin|지민|Seoul|서울|자전거|비공개|small teams/);
  /* the organizer's two held doors are both on it, for every student they name */
  const roster = all.filter((line) => line.door === 'roster');
  expect(roster.map((line) => line.read_profile_id).sort()).toEqual(w.students.map((s) => s.profileId).sort());
  expect(all.some((line) => line.door === 'pod_proposals' && line.reader_seat === 'organizer')).toBe(true);
});

it('one line per person, reader, door and day; reading your own is no line; an answer with nobody in it writes nothing', async () => {
  const w = await week();
  const [jimin, ben] = w.students;
  const roster = () => appFor(w.organizer).request(`/api/groups/${w.cohort.id}/roster`);
  expect((await roster()).status).toBe(200);
  const first = await ledger();
  expect(first).toHaveLength(10);
  expect((await roster()).status).toBe(200);
  const again = await ledger();
  expect(again.map((line) => [line.id, String(line.at)])).toEqual(first.map((line) => [line.id, String(line.at)]));
  /* yesterday's line does not stand for today */
  await t.sql`ALTER TABLE group_read_ledger DISABLE TRIGGER group_read_ledger_append_only`;
  await t.sql`UPDATE group_read_ledger SET day = day - 1`;
  await t.sql`ALTER TABLE group_read_ledger ENABLE TRIGGER group_read_ledger_append_only`;
  expect((await roster()).status).toBe(200);
  expect(await ledger()).toHaveLength(20);

  await t.sql`DELETE FROM group_read_ledger`;
  /* my own cohorts, the schedule, my own reading: nobody else is in them */
  for (const path of ['/api/groups', `/api/groups/${w.cohort.id}/moments`, `/api/groups/${w.cohort.id}/week-reading`, `/api/groups/${w.cohort.id}/tonight`]) {
    expect((await appFor(jimin!).request(path)).status).toBe(200);
  }
  /* counts, to the organizer: no person, so no line */
  for (const path of ['reading-totals', 'meeting-totals', 'outcomes']) expect((await appFor(w.organizer).request(`/api/groups/${w.cohort.id}/${path}`)).status).toBe(200);
  expect(await ledger()).toHaveLength(0);
  /* Jimin's meeting names Ben, and only Ben */
  expect((await appFor(jimin!).request(`/api/groups/${w.cohort.id}/meetings`)).status).toBe(200);
  expect((await ledger()).map((line) => [line.read_profile_id, line.reader_profile_id, line.door, line.reader_seat])).toEqual([[ben!.profileId, jimin!.profileId, 'meetings', 'member']]);
  /* who else, under a save and not under a cohort: the line finds the cohort they share */
  await t.sql`DELETE FROM group_read_ledger`;
  const who = await (await appFor(jimin!).request(`/api/inspirations/${w.saves[0]}/who-else`)).json() as { people: { profileId: string }[] };
  expect(who.people.map((p) => p.profileId)).toEqual([ben!.profileId]);
  expect((await ledger()).map((line) => [line.group_id, line.read_profile_id, line.door])).toEqual([[w.cohort.id, ben!.profileId, 'who_else']]);
});

it('two windows opened together on the first read of a day are both served, with one line a person', async () => {
  const w = await week();
  /* the harness has one connection, on which nothing can overlap; a server answering two windows has several */
  const pool = postgres(process.env.DB_CONNECTION_URL!, { max: 4, prepare: false, connection: { search_path: `${t.schemaName},public` }, onnotice: () => {} });
  try {
    const app = appFor(w.organizer, () => drizzle(pool, { schema }));
    for (let round = 0; round < 5; round += 1) {
      await t.sql`TRUNCATE group_read_ledger`;
      const answers = await Promise.all(Array.from({ length: 4 }, () => app.request(`/api/groups/${w.cohort.id}/roster`)));
      expect(answers.map((one) => one.status)).toEqual([200, 200, 200, 200]);
      expect(await ledger()).toHaveLength(NAMES.length);
    }
  } finally { await pool.end({ timeout: 5 }); }
});

it('A READ THAT CANNOT BE WRITTEN DOWN IS NOT SERVED, and a door that names a person without being listed is refused', async () => {
  const w = await week();
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    /* the ledger refuses the write: the roster is not served */
    const real = t.db as unknown as { execute: (query: unknown) => unknown };
    const down = new Proxy(t.db as object, { get: (target, key) => (key === 'execute'
      ? (query: unknown) => (JSON.stringify(query).includes('group_read_ledger') ? Promise.reject(new Error('down')) : real.execute(query))
      : Reflect.get(target, key, target)) });
    const refused = await appFor(w.organizer, () => down).request(`/api/groups/${w.cohort.id}/roster`);
    expect(refused.status).toBe(500);
    const body = await refused.text();
    for (const student of w.students) { expect(body).not.toContain(student.profileId); expect(body).not.toContain(student.name); }
    expect(await ledger()).toHaveLength(0);
    /* the same door with the ledger working is served */
    expect((await appFor(w.organizer).request(`/api/groups/${w.cohort.id}/roster`)).status).toBe(200);

    /* a door nobody listed, naming a student */
    const stray = new Hono();
    stray.use('*', readLedger({ getDatabase: () => t.db as never, readerOf: () => w.organizer.profileId }));
    stray.get('/:groupId/new-thing', (c) => c.json({ someone: { profileId: w.students[0]!.profileId, name: w.students[0]!.name } }));
    stray.get('/:groupId/counts', (c) => c.json({ students: 10 }));
    const app = new Hono(); app.route('/api/groups', stray);
    const leak = await app.request(`/api/groups/${w.cohort.id}/new-thing`);
    expect(leak.status).toBe(500);
    expect(await leak.text()).not.toContain(w.students[0]!.profileId);
    expect((await app.request(`/api/groups/${w.cohort.id}/counts`)).status).toBe(200);
    /* a reader with no seat in the cohort gets no line, so nothing to serve */
    const outsider = await seedPerson('Outsider');
    await expect(noteReads(t.db as never, { readerProfileId: outsider.profileId, door: 'roster', readProfileIds: [w.students[0]!.profileId], groupId: w.cohort.id })).rejects.toThrow(/no line/);
    await expect(noteReads(t.db as never, { readerProfileId: outsider.profileId, door: 'who_else', readProfileIds: [w.students[0]!.profileId] })).rejects.toThrow(/no line/);
  } finally { quiet.mockRestore(); }
});

it('APPEND-ONLY, THE PERSON\'S OWN, AND ERASED WITH THEM: in their export and nobody else\'s, never rewritten, gone when they erase', async () => {
  const w = await week();
  const [jimin, ben] = w.students;
  expect((await appFor(w.organizer).request(`/api/groups/${w.cohort.id}/roster`)).status).toBe(200);
  expect((await appFor(ben!).request(`/api/groups/${w.cohort.id}/people`)).status).toBe(200);
  expect((await appFor(jimin!).request(`/api/groups/${w.cohort.id}/meetings`)).status).toBe(200);

  /* never rewritten, by anyone */
  await expect(t.sql`UPDATE group_read_ledger SET door = 'people'`).rejects.toThrow(/append-only/);
  await expect(t.sql`UPDATE group_read_ledger SET at = now() - interval '1 day'`).rejects.toThrow(/append-only/);
  await expect(t.sql`UPDATE group_read_ledger SET reader_profile_id = ${ben!.profileId} WHERE read_profile_id = ${jimin!.profileId}`).rejects.toThrow(/append-only|group_read_ledger/);
  await expect(t.sql`INSERT INTO group_read_ledger (group_id, read_profile_id, reader_profile_id, reader_seat, door)
    VALUES (${w.cohort.id}, ${jimin!.profileId}, ${jimin!.profileId}, 'member', 'people')`).rejects.toThrow(/group_read_ledger_other_check/);

  /* JIMIN'S EXPORT: who read Jimin, by seat, door and day; never which classmate */
  const mine = await assembleProfileExport(t.db as never, jimin!.profileId) as unknown as {
    cohortReadsOfMe: Array<Record<string, unknown>>; cohortReadsByMe: Array<Record<string, unknown>> };
  expect(mine.cohortReadsOfMe.map((row) => [row.door, row.readBy, row.readers])).toEqual([['people', 'member', 1], ['roster', 'organizer', 1]]);
  expect(Object.keys(mine.cohortReadsOfMe[0]!).sort()).toEqual(['day', 'door', 'firstAt', 'groupId', 'readBy', 'readers']);
  expect(mine.cohortReadsByMe.map((row) => [row.door, row.people])).toEqual([['meetings', 1]]);
  const exported = JSON.stringify([mine.cohortReadsOfMe, mine.cohortReadsByMe]);
  for (const other of [w.organizer, ...w.students.slice(1)]) expect(exported).not.toContain(other.profileId);
  /* a classmate's export holds nothing of the lines about Jimin */
  const chloes = await assembleProfileExport(t.db as never, w.students[2]!.profileId) as unknown as { cohortReadsOfMe: Array<Record<string, unknown>>; cohortReadsByMe: unknown[] };
  expect(chloes.cohortReadsOfMe.map((row) => [row.door, row.readBy])).toEqual([['people', 'member'], ['roster', 'organizer']]);
  expect(chloes.cohortReadsByMe).toEqual([]);

  /* NOBODY IS SERVED IT: nothing any door answers carries a key of the ledger */
  const served: string[] = [];
  for (const door of doors(w)) served.push(await (await appFor(door.who).request(door.path, door.init)).text());
  expect(served.join('\n')).not.toMatch(/read_?ledger|reader_?seat|reader_?profile|read_?profile|cohortReads|readBy/i);

  /* THE READER ERASES: the line stays, for the one who was read; the reader in it is nobody */
  const before = (await t.sql`SELECT 1 FROM group_read_ledger WHERE read_profile_id = ${jimin!.profileId} AND reader_profile_id = ${ben!.profileId}`).length;
  expect(before).toBeGreaterThan(0);
  expect(await eraseAccount(ben!.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined })).toBe(true);
  expect(await t.sql`SELECT 1 FROM group_read_ledger WHERE read_profile_id = ${jimin!.profileId} AND reader_profile_id IS NULL`).toHaveLength(before);
  expect(JSON.stringify(await ledger())).not.toContain(ben!.profileId);

  /* THE PERSON ERASES: every line about them goes */
  expect(await eraseAccount(jimin!.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined })).toBe(true);
  expect(JSON.stringify(await ledger())).not.toContain(jimin!.profileId);
  expect((await ledger()).length).toBeGreaterThan(0);
});

it('THE OUTCOMES REPORT IS COUNTS ONLY: the organizer\'s alone, behind the flag, with no person, id or word in it', async () => {
  const w = await week();
  const [jimin, ben] = w.students;
  await t.sql`INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read, locale, verdict)
    SELECT ${w.cohort.id}, gm.profile_id, '작은 팀을 믿는 사람 someone who trusts small teams', ARRAY[]::uuid[], 5, 'ko-KR', 'true'
    FROM group_members gm WHERE gm.group_id = ${w.cohort.id} AND gm.role <> 'owner'`;
  const path = `/api/groups/${w.cohort.id}/outcomes`;
  expect((await appFor(null).request(path)).status).toBe(401);
  expect((await appFor(jimin!).request(path)).status).toBe(404);
  flagOn = false;
  expect((await appFor(w.organizer).request(path)).status).toBe(404);
  flagOn = true;
  const res = await appFor(w.organizer).request(path);
  expect(res.status).toBe(200);
  const text = await res.text(), report = JSON.parse(text) as OutcomesReport;
  expect(Object.keys(report).sort()).toEqual(['belowFloor', 'figures', 'floor', 'found', 'groupId', 'students']);
  expect(Object.keys(report.figures!).sort()).toEqual(Object.keys(OUTCOME_FIGURES).sort());
  expect(report).toMatchObject({ groupId: w.cohort.id, students: 10, floor: OUTCOMES_FLOOR,
    figures: { saved: 10, putInCohort: 10, givenReading: 10, answeredReading: 10, readingTrueOrPartly: 10 } });
  /* four met a classmate: fewer than five, so it is held back, and so is everything under it */
  expect(report.figures).toMatchObject({ metSomeone: null, inPod: null });
  /* no person, no save, no word; the only id is the cohort's own */
  for (const person of [w.organizer, ...w.students]) { expect(text).not.toContain(person.profileId); expect(text).not.toContain(person.name); }
  for (const save of w.saves) expect(text).not.toContain(save);
  expect(text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi)).toEqual([w.cohort.id]);
  expect(text).not.toMatch(/자전거|비공개|small teams|Seoul|서울|믿는/);
  expect(renderOutcomesReport(report, new Date())).not.toMatch(/자전거|Jimin|지민|Seoul|[0-9a-f]{8}-[0-9a-f]{4}/);
  /* it wrote no line: a count is not a read of a person */
  expect(await ledger()).toHaveLength(0);
  void ben;
});

it('THE FLOOR: no figure about fewer than five people, none that leaves fewer than five out, and nothing for a cohort under five', async () => {
  expect([heldBack(0, 30), heldBack(4, 30), heldBack(5, 30), heldBack(26, 30), heldBack(25, 30), heldBack(30, 30)]).toEqual([0, null, 5, null, 25, 30]);
  const w = await week();
  /* nine of ten answered, eight of those True or Partly */
  await t.sql`INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read, locale, verdict)
    SELECT ${w.cohort.id}, gm.profile_id, 'reading', ARRAY[]::uuid[], 5, 'en-US', NULL FROM group_members gm WHERE gm.group_id = ${w.cohort.id} AND gm.role <> 'owner'`;
  const ids = w.students.map((s) => s.profileId);
  await t.sql`UPDATE week_readings SET verdict = 'true' WHERE profile_id IN ${t.sql(ids.slice(0, 8))}`;
  await t.sql`UPDATE week_readings SET verdict = 'not_true' WHERE profile_id = ${ids[8]!}`;
  let report = await readOutcomesReport(t.db as never, w.cohort.id);
  /* given: all ten. Answered: nine of ten leaves one out, held back. True or Partly: eight of nine leaves one out, held back */
  expect(report.figures).toMatchObject({ givenReading: 10, answeredReading: null, readingTrueOrPartly: null });
  /* every printed figure, and every difference between a figure and the one it is part of, is nothing or at least the floor */
  const shown = { students: report.students!, ...report.figures! } as Record<string, number | null>;
  for (const [key, of] of Object.entries(OUTCOME_FIGURES)) {
    const value = shown[key], whole = shown[of];
    if (value === null || value === undefined) continue;
    expect(value === 0 || value >= OUTCOMES_FLOOR, key).toBe(true);
    for (const [name, from] of [[of, whole], ['students', shown.students]] as const) {
      if (typeof from === 'number') expect(from - value === 0 || from - value >= OUTCOMES_FLOOR, `${name} - ${key}`).toBe(true);
    }
  }
  expect(renderOutcomesReport(report, new Date())).toMatch(/Answered a reading \| held back/);
  /* six of ten given, all six answered: "six answered" would say four were given none, so it is held back with it */
  await t.sql`DELETE FROM week_readings WHERE profile_id IN ${t.sql(ids.slice(6))}`;
  await t.sql`UPDATE week_readings SET verdict = 'true'`;
  expect((await readOutcomesReport(t.db as never, w.cohort.id)).figures).toMatchObject({ givenReading: null, answeredReading: null, readingTrueOrPartly: null });

  /* six students leave: four are left, and nothing at all is shown */
  for (const student of w.students.slice(4)) expect((await appFor(student).request(`/api/groups/${w.cohort.id}/leave`, { method: 'POST' })).status).toBe(200);
  report = await readOutcomesReport(t.db as never, w.cohort.id);
  expect(report).toMatchObject({ found: true, belowFloor: true, students: null, figures: null });
  expect(renderOutcomesReport(report, new Date())).toMatch(/Fewer than 5 students: nothing is shown/);
  /* a pod's id, or anything that is not a cohort, is no report */
  const [pod] = await t.sql`SELECT id FROM groups WHERE kind = 'pod'`;
  expect(await readOutcomesReport(t.db as never, pod!.id as string)).toMatchObject({ found: false, figures: null });
});
