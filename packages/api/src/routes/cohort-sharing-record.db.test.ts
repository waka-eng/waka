/**
 * THE RECORD OF A STUDENT'S OWN SHARING, on real Postgres and through the
 * real doors (goal `the-week-comes-home`, "What has to be true", 2: people
 * will share what they want when they control who sees it).
 *
 * WHAT IS RECORDED: each time a save goes into a cohort and each time it
 * comes out (taken out, left with, deleted), with the time, the notice the
 * student had said yes to, and who did it: always the student. The first
 * time a student is answered with a classmate's name. Two counts with nobody
 * in them: "Not now" pressed on the notice, and a member erasing.
 *
 * THE "NEVER" RULES THIS HOLDS, each on what is returned and on the SQL:
 *   - never a save visible by default: a save nobody placed has no placement
 *     and no line in the record;
 *   - never anything inferred or shown about a person from saves they kept
 *     private: no statement of the record reads `inspirations`, the table a
 *     private save lives in, and a private save leaves no row anywhere;
 *   - nobody but the student is told any of it: after a classmate takes a
 *     save out, no payload served to another student or to the organizer
 *     carries that save, the act or its time.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `requireAuth` only, by injecting the
 * session, as in `cohorts.db.test.ts`; and `lib/db.js`, so the real delete
 * door for a save (`routes/inspirations.ts`) runs on the test database. The
 * database is real (every migration, the real keys, checks and trigger).
 * Saves and names mix Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { eraseAccount } from '../lib/account-erasure.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import { countDecline, countErasure, noteWhoElseShown, recordPutIn, recordSaveDeleted, recordTakenOut } from '../lib/cohort-sharing-record.js';
import type { AuthEnv } from '../lib/middleware.js';
import { assembleProfileExport } from '../lib/profile-export.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';
import { createInspirationsRoutes } from './inspirations.js';

const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../lib/db.js', () => ({ getDb: () => state.db }));

let t: TestDatabase;
let seq = 0;
let flagOn = true;
const ORGANIZER = 'organizer@example.test';
const SHARED = '서울 talk에서: 작은 팀이 big company보다 빨리 배운다 🌱';
const PRIVATE = '비공개 private: 아무도 보면 안 돼요';

interface Person { profileId: string; accountId: string; session: AuthenticatedSession }

async function seedPerson(name: string, opts: { email?: string; verified?: boolean } = {}): Promise<Person> {
  seq += 1;
  const email = opts.email ?? `sharing-${seq}@example.test`;
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, ${opts.verified ? new Date().toISOString() : null}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`sharing-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string, accountId: account!.id as string,
    session: { sessionId: sessionRow!.id as string, account: { id: account!.id as string, email },
      profile: { id: profile!.id as string, accountId: account!.id as string, type: 'human', name, preferredLocale: 'ko-KR' } },
  };
}

function appFor(person: Person | null): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => {
    if (!person) return c.json({ error: 'Authentication required' }, 401);
    c.set('session', person.session);
    await next();
  };
  const deps = { getDatabase: () => t.db as never, authMiddleware: auth, available: () => flagOn, mayOrganize: (email: string) => email === ORGANIZER };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createCohortPlacementRoutes(deps));
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware: auth }));
  app.route('/api/groups', createCohortRoutes(deps));
  return app;
}

const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const put = (body: unknown) => ({ ...json(body), method: 'PUT' });

async function save(person: Person, text: string) {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${person.profileId}, ${text}) RETURNING id`;
  return row!.id as string;
}
async function setUp() {
  const organizer = await seedPerson('Organizer', { email: ORGANIZER, verified: true });
  const made = await appFor(organizer).request('/api/groups', json({ name: 'SNUTI 2027 서울', timezone: 'Asia/Seoul' }));
  expect(made.status).toBe(201);
  const { cohort } = await made.json() as { cohort: { id: string; joinCode: string } };
  const scheduled = await appFor(organizer).request(`/api/groups/${cohort.id}/moments`, put({ moments: [
    { title: '첫 talk: Founders', speaker: 'Host', startsAt: '2026-01-24T10:00:00+09:00', endsAt: '2026-01-24T11:00:00+09:00' },
  ] }));
  const { moments } = await scheduled.json() as { moments: { id: string }[] };
  return { organizer, cohort, momentId: moments[0]!.id };
}
const join = (person: Person, code: string) => appFor(person).request('/api/groups/join', json({ code, noticeVersion: COHORT_NOTICE_VERSION }));
const keep = (person: Person, inspirationId: string, groupId: string, momentId?: string) =>
  appFor(person).request(`/api/inspirations/${inspirationId}/groups/${groupId}`, put(momentId ? { momentId } : {}));
const takeOut = (person: Person, inspirationId: string, groupId: string) =>
  appFor(person).request(`/api/inspirations/${inspirationId}/groups/${groupId}`, { method: 'DELETE' });
const events = (profileId?: string) => (profileId
  ? t.sql`SELECT * FROM group_placement_events WHERE profile_id = ${profileId} ORDER BY at, act`
  : t.sql`SELECT * FROM group_placement_events ORDER BY at, act`);

beforeAll(async () => { t = await createTestDatabase(); state.db = t.db; });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); flagOn = true; });

it('a save going in and coming out is written down once each, by the student, under the notice they agreed to', async () => {
  const { cohort, momentId } = await setUp();
  const jimin = await seedPerson('지민 Jimin');
  expect((await join(jimin, cohort.joinCode)).status).toBe(200);
  const shared = await save(jimin, SHARED), kept = await save(jimin, PRIVATE);

  /* NEVER VISIBLE BY DEFAULT: saving and joining placed nothing and recorded nothing */
  expect(await t.sql`SELECT 1 FROM group_inspirations`).toHaveLength(0);
  expect(await events()).toHaveLength(0);

  expect((await keep(jimin, shared, cohort.id)).status).toBe(200);
  /* moving it under a talk is not a second putting-in */
  expect((await keep(jimin, shared, cohort.id, momentId)).status).toBe(200);
  expect((await t.sql`SELECT group_moment_id FROM group_inspirations`)[0]!.group_moment_id).toBe(momentId);
  let rows = await events();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ group_id: cohort.id, profile_id: jimin.profileId, acted_by_profile_id: jimin.profileId, inspiration_id: shared,
    act: 'put_in', cause: 'chosen', notice_version: COHORT_NOTICE_VERSION });

  /* taking out works with the flag off, and is still written down */
  flagOn = false;
  expect((await takeOut(jimin, shared, cohort.id)).status).toBe(200);
  /* taking out what is not in changes nothing */
  expect((await takeOut(jimin, shared, cohort.id)).status).toBe(200);
  expect((await takeOut(jimin, kept, cohort.id)).status).toBe(200);
  rows = await events();
  expect(rows.map((row) => [row.act, row.cause])).toEqual([['put_in', 'chosen'], ['taken_out', 'chosen']]);
  expect(new Date(rows[1]!.at as string).getTime()).toBeGreaterThanOrEqual(new Date(rows[0]!.at as string).getTime());

  /* THE PRIVATE SAVE IS NOWHERE IN THE RECORD */
  expect(await t.sql`SELECT 1 FROM group_placement_events WHERE inspiration_id = ${kept}`).toHaveLength(0);
  expect(JSON.stringify(await events())).not.toMatch(/비공개|private|서울|talk/);
});

it('nobody can be written as acting on another person\'s save, and a line is never rewritten', async () => {
  const { cohort } = await setUp();
  const jimin = await seedPerson('지민 Jimin'), ben = await seedPerson('Ben 벤');
  for (const p of [jimin, ben]) await join(p, cohort.joinCode);
  const shared = await save(jimin, SHARED);
  await keep(jimin, shared, cohort.id);
  /* another student, and the organizer, are refused by the doors */
  expect((await keep(ben, shared, cohort.id)).status).toBe(404);
  await takeOut(ben, shared, cohort.id);
  expect(await t.sql`SELECT 1 FROM group_inspirations WHERE inspiration_id = ${shared}`).toHaveLength(1);
  expect(await events()).toHaveLength(1);
  /* and by the table itself */
  await expect(t.sql`INSERT INTO group_placement_events (group_id, profile_id, acted_by_profile_id, inspiration_id, act)
    VALUES (${cohort.id}, ${jimin.profileId}, ${ben.profileId}, ${shared}, 'taken_out')`).rejects.toThrow(/group_placement_events_self_check/);
  await expect(t.sql`UPDATE group_placement_events SET at = now() - interval '1 day'`).rejects.toThrow(/append-only/);
  await expect(t.sql`UPDATE group_placement_events SET act = 'taken_out'`).rejects.toThrow(/append-only/);
});

it('leaving, and deleting the save, are each written down as why it came out', async () => {
  const { cohort } = await setUp();
  const jimin = await seedPerson('지민 Jimin'), ben = await seedPerson('Ben 벤');
  for (const p of [jimin, ben]) await join(p, cohort.joinCode);
  const one = await save(jimin, SHARED), two = await save(jimin, `${SHARED} 2`), bens = await save(ben, 'Ben: 같은 talk');
  for (const id of [one, two]) expect((await keep(jimin, id, cohort.id)).status).toBe(200);
  expect((await keep(ben, bens, cohort.id)).status).toBe(200);

  /* deleting a save through its own door */
  expect((await appFor(jimin).request(`/api/inspirations/${one}`, { method: 'DELETE' })).status).toBe(200);
  expect((await events(jimin.profileId)).filter((row) => row.inspiration_id === one).map((row) => [row.act, row.cause]))
    .toEqual([['put_in', 'chosen'], ['taken_out', 'save_deleted']]);

  /* leaving: the yes it was made under is still on the line, written before the yes was withdrawn */
  expect((await appFor(jimin).request(`/api/groups/${cohort.id}/leave`, { method: 'POST' })).status).toBe(200);
  const left = (await events(jimin.profileId)).filter((row) => row.inspiration_id === two);
  expect(left.map((row) => [row.act, row.cause, row.notice_version])).toEqual([['put_in', 'chosen', COHORT_NOTICE_VERSION], ['taken_out', 'left', COHORT_NOTICE_VERSION]]);
  /* Ben's is untouched */
  expect((await events(ben.profileId)).map((row) => row.act)).toEqual(['put_in']);

  /* every placement that stands has a put-in as its last line; every one that does not, a take-out */
  const last = await t.sql`SELECT DISTINCT ON (inspiration_id) inspiration_id, act FROM group_placement_events ORDER BY inspiration_id, at DESC, act DESC`;
  const standing = new Set((await t.sql`SELECT inspiration_id FROM group_inspirations`).map((row) => row.inspiration_id));
  for (const row of last) expect(row.act).toBe(standing.has(row.inspiration_id) ? 'put_in' : 'taken_out');
});

it('erasing an account leaves a count and nothing of the person', async () => {
  const { cohort } = await setUp();
  const jimin = await seedPerson('지민 Jimin'), ben = await seedPerson('Ben 벤');
  for (const p of [jimin, ben]) await join(p, cohort.joinCode);
  const shared = await save(jimin, SHARED);
  await keep(jimin, shared, cohort.id);
  await t.sql`INSERT INTO who_else_first_shown (group_id, profile_id) VALUES (${cohort.id}, ${jimin.profileId})`;

  expect(await eraseAccount(jimin.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined })).toBe(true);
  expect(await events()).toHaveLength(0);
  expect(await t.sql`SELECT 1 FROM who_else_first_shown`).toHaveLength(0);
  const tallies = await t.sql`SELECT * FROM group_tallies`;
  expect(tallies).toEqual([expect.objectContaining({ group_id: cohort.id, kind: 'erased', count: 1 })]);
  /* the count has no person and no time in it */
  expect(Object.keys(tallies[0]!).sort()).toEqual(['count', 'group_id', 'kind']);

  /* a guest swept after its week chose nothing: not counted */
  expect(await eraseAccount(ben.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined, eligible: async () => true })).toBe(true);
  expect((await t.sql`SELECT count FROM group_tallies WHERE kind = 'erased'`)[0]!.count).toBe(1);
});

it('"Not now" on the notice is counted for the cohort, says nothing back, and names nobody', async () => {
  const { cohort, organizer } = await setUp();
  const jimin = await seedPerson('지민 Jimin');
  const decline = (person: Person | null, code: string) => appFor(person).request(`/api/groups/join/${code}/decline`, { method: 'POST' });
  expect((await decline(null, cohort.joinCode)).status).toBe(401);
  const res = await decline(jimin, cohort.joinCode.toLowerCase());
  expect(res.status).toBe(204);
  expect(await res.text()).toBe('');
  expect((await decline(jimin, cohort.joinCode)).status).toBe(204);
  expect((await decline(jimin, 'NOSUCHCODE')).status).toBe(404);
  flagOn = false;
  expect((await decline(jimin, cohort.joinCode)).status).toBe(404);
  flagOn = true;
  const rows = await t.sql`SELECT * FROM group_tallies`;
  expect(rows).toEqual([expect.objectContaining({ group_id: cohort.id, kind: 'declined', count: 2 })]);
  expect(JSON.stringify(rows)).not.toContain(jimin.profileId);
  /* the organizer's roster does not say who pressed it */
  const roster = await (await appFor(organizer).request(`/api/groups/${cohort.id}/roster`)).text();
  expect(roster).not.toContain(jimin.profileId);
  expect(roster).not.toMatch(/declin/i);

  // Closing the join link stops further decline counting (security review, M5).
  await t.sql`UPDATE groups SET join_closed_at = now() WHERE id = ${cohort.id}`;
  expect((await decline(jimin, cohort.joinCode)).status).toBe(404);
  const rowsAfterClose = await t.sql`SELECT count FROM group_tallies WHERE group_id = ${cohort.id} AND kind = 'declined'`;
  expect(rowsAfterClose[0]!.count).toBe(2);
});

/** Five students under one talk; Jimin and Chloe keep the same rare link. */
async function week() {
  const { organizer, cohort, momentId } = await setUp();
  const jimin = await seedPerson('지민 Jimin'), ben = await seedPerson('Ben 벤'), chloe = await seedPerson('Chloe'), doyun = await seedPerson('도윤'), eve = await seedPerson('Eve 이브');
  for (const p of [jimin, ben, chloe, doyun, eve]) expect((await join(p, cohort.joinCode)).status).toBe(200);
  const link = (person: Person, id: string) => t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url) VALUES (${person.profileId}, ${id}, 'link', 'https://example.com/talks/founders')`;
  const jSave = await save(jimin, `${SHARED} (J)`); await link(jimin, jSave);
  const cSave = await save(chloe, 'Chloe: same link, 링크만'); await link(chloe, cSave);
  const bSave = await save(ben, 'Ben: quarterly budget spreadsheet');
  const dSave = await save(doyun, '도윤: 한강 자전거');
  /* Eve kept the same link and kept it PRIVATE */
  const eSave = await save(eve, PRIVATE); await link(eve, eSave);
  expect((await keep(jimin, jSave, cohort.id, momentId)).status).toBe(200);
  for (const [p, id] of [[chloe, cSave], [ben, bSave], [doyun, dSave]] as const) expect((await keep(p, id, cohort.id)).status).toBe(200);
  return { organizer, cohort, momentId, jimin, ben, chloe, doyun, eve, jSave, cSave, bSave, eSave };
}
const whoElse = async (person: Person, id: string) => (await (await appFor(person).request(`/api/inspirations/${id}/who-else`)).json() as { people: { profileId: string; name: string }[] });

it('the first time a student is answered with a name is kept, once, for the one who asked and nobody they were shown', async () => {
  const w = await week();
  /* a private save asks nobody, so nothing is kept for Eve */
  expect((await whoElse(w.eve, w.eSave)).people).toEqual([]);
  /* Ben's save is like nobody's: an empty answer is not a showing */
  expect((await whoElse(w.ben, w.bSave)).people).toEqual([]);
  expect(await t.sql`SELECT 1 FROM who_else_first_shown`).toHaveLength(0);

  const first = await whoElse(w.jimin, w.jSave);
  expect(first.people.map((p) => p.name)).toEqual(['Chloe']);
  /* the answer itself is what it was: names and hues, nothing about the record */
  expect(Object.keys(first).sort()).toEqual(['people']);
  expect(Object.keys(first.people[0]!).sort()).toEqual(['hue', 'name', 'profileId']);
  let shown = await t.sql`SELECT * FROM who_else_first_shown`;
  expect(shown).toHaveLength(1);
  expect(shown[0]).toMatchObject({ group_id: w.cohort.id, profile_id: w.jimin.profileId });
  /* who was named is not written: Chloe is in no column */
  expect(JSON.stringify(shown)).not.toContain(w.chloe.profileId);
  expect(Object.keys(shown[0]!).sort()).toEqual(['group_id', 'profile_id', 'shown_at']);

  const at = String(shown[0]!.shown_at);
  await whoElse(w.jimin, w.jSave);
  shown = await t.sql`SELECT * FROM who_else_first_shown`;
  expect(shown).toHaveLength(1);
  expect(String(shown[0]!.shown_at)).toBe(at);
});

it('NEVER TOLD TO ANYONE ELSE: after a classmate takes a save out, no payload another student or the organizer is served carries it, the act or its time', async () => {
  const w = await week();
  await whoElse(w.jimin, w.jSave);
  expect((await takeOut(w.chloe, w.cSave, w.cohort.id)).status).toBe(200);
  const recorded = await t.sql`SELECT id, at FROM group_placement_events WHERE inspiration_id = ${w.cSave} AND act = 'taken_out'`;
  expect(recorded).toHaveLength(1);

  const served: string[] = [];
  const read = async (person: Person, path: string) => { const res = await appFor(person).request(path); expect(res.status, path).toBe(200); served.push(await res.text()); };
  for (const student of [w.jimin, w.ben]) {
    await read(student, `/api/groups`);
    await read(student, `/api/groups/${w.cohort.id}/field`);
    await read(student, `/api/groups/${w.cohort.id}/people`);
    await read(student, `/api/groups/${w.cohort.id}/moments`);
    await read(student, `/api/groups/${w.cohort.id}/moments/${w.momentId}/after`);
    await read(student, `/api/groups/${w.cohort.id}/meetings`);
    await read(student, `/api/groups/${w.cohort.id}/pod`);
  }
  await read(w.jimin, `/api/inspirations/${w.jSave}/who-else`);
  for (const path of ['roster', 'reading-totals', 'meeting-totals', 'pod-proposals']) await read(w.organizer, `/api/groups/${w.cohort.id}/${path}`);

  const all = served.join('\n');
  expect(all).not.toContain(w.cSave);
  expect(all).not.toContain(recorded[0]!.id as string);
  /* no key of the record, in either spelling, in anything served */
  expect(all).not.toMatch(/taken_?out|put_?in|placement_?events|acted_?by|first_?shown|shown_?at|tallies|declined|erased|save_deleted/i);
  /* and the private save, which the record never held, is in none of it */
  expect(all).not.toContain(w.eSave);
  expect(all).not.toMatch(/비공개|아무도/);
});

it('SQL SCOPE: no statement of the record reads the table a private save lives in', async () => {
  const w = await week();
  const statements: string[] = [];
  const dialect = new PgDialect();
  const recording = { execute: (query: Parameters<PgDialect['sqlToQuery']>[0]) => { statements.push(dialect.sqlToQuery(query).sql); return t.db.execute(query as never); } };
  const ref = { groupId: w.cohort.id, profileId: w.eve.profileId, inspirationId: w.eSave };

  /* Eve's private save, pushed at every reader of the record that looks anything up */
  await recordSaveDeleted(recording, { profileId: w.eve.profileId, inspirationId: w.eSave });
  await noteWhoElseShown(recording, { profileId: w.eve.profileId, inspirationIds: [w.eSave] });
  await noteWhoElseShown(recording, { profileId: w.eve.profileId, inspirationIds: [w.eSave], groupId: w.cohort.id });
  expect(await t.sql`SELECT 1 FROM group_placement_events WHERE profile_id = ${w.eve.profileId}`).toHaveLength(0);
  expect(await t.sql`SELECT 1 FROM who_else_first_shown WHERE profile_id = ${w.eve.profileId}`).toHaveLength(0);
  /* someone else's placed save, asked about as if it were mine: nothing */
  await noteWhoElseShown(recording, { profileId: w.eve.profileId, inspirationIds: [w.jSave] });
  await recordSaveDeleted(recording, { profileId: w.eve.profileId, inspirationId: w.jSave });
  expect(await t.sql`SELECT 1 FROM who_else_first_shown WHERE profile_id = ${w.eve.profileId}`).toHaveLength(0);
  expect(await t.sql`SELECT 1 FROM group_placement_events WHERE profile_id = ${w.eve.profileId}`).toHaveLength(0);

  await countDecline(recording, w.cohort.joinCode);
  await countErasure(recording, [w.eve.profileId]);
  /* the two that are handed the placement they write about (run last, in a transaction that is undone) */
  await t.sql.begin(async (tx) => {
    const inTx = { execute: (query: Parameters<PgDialect['sqlToQuery']>[0]) => { const q = dialect.sqlToQuery(query); statements.push(q.sql); return tx.unsafe(q.sql, q.params as never[]); } };
    await recordPutIn(inTx, ref);
    await recordTakenOut(inTx, [ref], 'chosen');
    await tx`SELECT 1/0`;
  }).catch(() => undefined);

  expect(statements.length).toBe(9);
  for (const statement of statements) {
    /* `inspirations` on its own is the table of every save; `group_inspirations` is only what an owner placed */
    expect(statement.replace(/group_inspirations/g, '')).not.toMatch(/\binspirations\b/);
    expect(statement).not.toMatch(/\b(attachments|reflections|signals|notes|inspiration_embeddings|week_readings|tonight_lines)\b/);
    expect(statement).toMatch(/^\s*INSERT INTO (group_placement_events|who_else_first_shown|group_tallies)\b/);
  }
  /* whatever looks a save up does it through a placement its owner made */
  for (const statement of statements.filter((s) => /\bFROM\b/.test(s) && /inspiration_id/.test(s) && !/VALUES/.test(s))) expect(statement).toMatch(/FROM group_inspirations gi/);
});

it('the student\'s own export carries their record, and only theirs', async () => {
  const w = await week();
  await whoElse(w.jimin, w.jSave);
  await takeOut(w.jimin, w.jSave, w.cohort.id);
  const mine = await assembleProfileExport(t.db as never, w.jimin.profileId) as unknown as { cohortPlacementEvents: Array<{ profileId: string; act: string }>; cohortWhoElseFirstShown: Array<{ profileId: string }> };
  expect(mine.cohortPlacementEvents.map((row) => row.act)).toEqual(['put_in', 'taken_out']);
  expect(mine.cohortPlacementEvents.every((row) => row.profileId === w.jimin.profileId)).toBe(true);
  expect(mine.cohortWhoElseFirstShown).toHaveLength(1);
  const theirs = await assembleProfileExport(t.db as never, w.ben.profileId) as unknown as { cohortPlacementEvents: unknown[]; cohortWhoElseFirstShown: unknown[] };
  expect(theirs.cohortPlacementEvents).toHaveLength(1);
  expect(theirs.cohortWhoElseFirstShown).toHaveLength(0);
  expect(JSON.stringify(theirs.cohortPlacementEvents)).not.toContain(w.jimin.profileId);
});
