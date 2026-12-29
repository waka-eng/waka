/**
 * WHAT STAYS OF A POD, on real Postgres and through the real doors (goal
 * `the-week-comes-home`, "What has to be true", 3: groups formed this way
 * last without living in the same place).
 *
 * WHAT IS RECORDED, with nobody in it: when the organizer approves a pod,
 * whether it formed from a both-sided "keep talking" or from shared saves
 * alone, and whether its members gave one city or several; and the first
 * time a pod says it has done its step, kept after the step has gone with a
 * member who left.
 *
 * THE "NEVER" THIS HOLDS: one person's "not now" or one-sided yes is never
 * shown to another person. A one-sided "keep talking" does not make a pod
 * "mutual", so nothing a count is printed from can say it happened; the
 * record holds no person; and nothing any door answers, to a member or to
 * the organizer, carries the record or an answer that was not both-sided.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `requireAuth` only, by injecting the
 * session, as in `cohorts.db.test.ts`. The database is real. Names, cities
 * and saves mix Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { eraseAccount } from '../lib/account-erasure.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import type { AuthEnv } from '../lib/middleware.js';
import { readOutcomesReport } from '../lib/outcomes-report.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';

let t: TestDatabase;
let seq = 0;
const ORGANIZER = 'organizer@example.test';
const NAMES = ['지민 Jimin', 'Ben 벤', 'Chloe 클로이', '도윤 Doyun', 'Eve 이브', '하늘 Haneul', '서연 Seoyeon', 'Mina 미나', '준 Jun', 'Noah 노아', '유나 Yuna', 'Sam 샘'];
const CITIES = ['Seoul', '서울시', '서울', 'seoul', 'Busan', '부산', null, 'Seoul', 'Daegu', '대구', 'Jeju', null];

interface Person { profileId: string; accountId: string; name: string; session: AuthenticatedSession }

async function seedPerson(name: string, opts: { email?: string; verified?: boolean } = {}): Promise<Person> {
  seq += 1;
  const email = opts.email ?? `lasting-${seq}@example.test`;
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, ${opts.verified ? new Date().toISOString() : null}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`lasting-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string, accountId: account!.id as string, name,
    session: { sessionId: sessionRow!.id as string, account: { id: account!.id as string, email },
      profile: { id: profile!.id as string, accountId: account!.id as string, type: 'human', name, preferredLocale: 'ko-KR' } },
  };
}

function appFor(person: Person): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', person.session); await next(); };
  const deps = { getDatabase: () => t.db as never, authMiddleware: auth, available: () => true, mayOrganize: (email: string) => email === ORGANIZER,
    askWeekReading: async () => undefined, askPodSteps: async () => undefined, askMarkQuotes: async () => undefined };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createCohortPlacementRoutes(deps as never));
  app.route('/api/groups', createCohortRoutes(deps as never));
  return app;
}
const json = (body: unknown, method = 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const lasting = () => t.sql`SELECT * FROM pod_lasting ORDER BY approved_at, pod_group_id`;

/** Twelve students who said yes to a pod, each with a city (or none) and a save in the cohort; one waiting proposal. */
async function week() {
  const organizer = await seedPerson('Organizer 진행자', { email: ORGANIZER, verified: true });
  const made = await appFor(organizer).request('/api/groups', json({ name: 'SNUTI 2027 서울', timezone: 'Asia/Seoul' }));
  const { cohort } = await made.json() as { cohort: { id: string; joinCode: string } };
  const students: Person[] = [];
  for (const [index, name] of NAMES.entries()) {
    const student = await seedPerson(name);
    expect((await appFor(student).request('/api/groups/join', json({ code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION }))).status).toBe(200);
    const [row] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${student.profileId}, ${`작은 팀 small teams ${index}`}) RETURNING id`;
    expect((await appFor(student).request(`/api/inspirations/${row!.id}/groups/${cohort.id}`, json({}, 'PUT'))).status).toBe(200);
    expect((await appFor(student).request(`/api/groups/${cohort.id}/pod-yes`, json({ city: CITIES[index] }, 'PUT'))).status).toBe(200);
    students.push(student);
  }
  const g = `/api/groups/${cohort.id}`;
  const meet = async (a: Person, b: Person) => {
    const [first, second] = [a.profileId, b.profileId].sort();
    const [row] = await t.sql`INSERT INTO cohort_meetings (group_id, first_profile_id, second_profile_id) VALUES (${cohort.id}, ${first!}, ${second!}) RETURNING id`;
    return row!.id as string;
  };
  const answer = async (who: Person, meetingId: string, said: 'keep_talking' | 'not_now') =>
    expect((await appFor(who).request(`${g}/meetings/${meetingId}/answer`, json({ answer: said }, 'PUT'))).status).toBe(200);
  const approve = async (members: Person[]) => {
    const proposed = await (await appFor(organizer).request(`${g}/pod-proposals`, { method: 'POST' })).json() as { proposals: { id: string; status: string }[] };
    const waiting = proposed.proposals.find((p) => p.status === 'proposed')!;
    const res = await appFor(organizer).request(`${g}/pod-proposals/${waiting.id}/decision`, json({ approve: true, line: '같이 one thing', members: members.map((m) => m.profileId) }));
    expect(res.status).toBe(200);
    const [pod] = await t.sql`SELECT pp.pod_group_id FROM pod_proposals pp WHERE pp.id = ${waiting.id}`;
    return pod!.pod_group_id as string;
  };
  return { organizer, cohort, students, g, meet, answer, approve };
}

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); });

it('at approval: how the pod formed and whether its cities are one or several, with nobody in the row', async () => {
  const w = await week();
  const [jimin, ben, chloe, doyun, eve, haneul, seoyeon, mina, jun, noah] = w.students;
  /* Jimin and Ben both said keep talking */
  const both = await w.meet(jimin!, ben!);
  await w.answer(jimin!, both, 'keep_talking'); await w.answer(ben!, both, 'keep_talking');
  const first = await w.approve([jimin!, ben!, chloe!, doyun!]); // Seoul / 서울시 / 서울 / seoul, with a mutual pair
  const second = await w.approve([eve!, haneul!]); // Busan / 부산, no meeting at all
  const third = await w.approve([seoyeon!, mina!]); // one gave no city
  const fourth = await w.approve([jun!, noah!, jimin!].slice(0, 2).concat(w.students[10]!)); // Daegu / 대구 / Jeju

  const rows = await lasting();
  expect(rows.map((row) => [row.pod_group_id, row.origin, row.cities, row.made_something_at])).toEqual([
    [first, 'mutual', 'same', null], [second, 'shared_saves', 'same', null], [third, 'shared_saves', 'not_said', null], [fourth, 'shared_saves', 'different', null]]);
  for (const row of rows) expect(row.group_id).toBe(w.cohort.id);
  /* NOBODY IS IN IT: no person's id, no name, no city, no word */
  expect(Object.keys(rows[0]!).sort()).toEqual(['approved_at', 'cities', 'group_id', 'made_something_at', 'origin', 'pod_group_id', 'step_written_at']);
  const text = JSON.stringify(rows);
  for (const person of [w.organizer, ...w.students]) { expect(text).not.toContain(person.profileId); expect(text).not.toContain(person.name); }
  expect(text).not.toMatch(/Seoul|서울|Busan|부산|small teams|one thing/);
  /* one row for each pod, and no more */
  expect(await t.sql`SELECT 1 FROM groups WHERE kind = 'pod'`).toHaveLength(4);
});

it('NEVER A ONE-SIDED ANSWER: one "keep talking" against a "not now", or against silence, does not make a pod mutual, and no door says it happened', async () => {
  const w = await week();
  const [jimin, ben, chloe, doyun, eve, haneul] = w.students;
  const oneSided = await w.meet(jimin!, ben!);
  await w.answer(jimin!, oneSided, 'keep_talking'); await w.answer(ben!, oneSided, 'not_now');
  const unanswered = await w.meet(chloe!, doyun!);
  await w.answer(chloe!, unanswered, 'keep_talking');
  /* a both-sided pair whose other half is NOT in the pod is not this pod's either */
  const elsewhere = await w.meet(jimin!, eve!);
  await w.answer(jimin!, elsewhere, 'keep_talking'); await w.answer(eve!, elsewhere, 'keep_talking');
  /* Two of them hold a principle with its stored trade-off (goal
     `principles-find-people`, phase 2). It is theirs alone: no cohort or
     organizer door reads a principle, its option or its exception. */
  for (const [k, who] of [jimin!, ben!].entries()) {
    await t.sql`INSERT INTO principles (profile_id, statement, chosen_over, unless_when, rank, held_since)
      VALUES (${who.profileId}, ${`큰 회사보다 작은 팀 PRINCIPLE-${k}`}, ${`큰 회사 OVER-${k}`}, ${`UNLESS-${k} 급할 때`}, 1, now())`;
  }
  /* And one wrote their own sentence and typed what it wins over (phase
     4): owner-supplied, marked so, and as private as the grounded one. */
  await t.sql`INSERT INTO principles (profile_id, statement, origin, chosen_over, chosen_over_by_owner, rank, held_since, locked_at)
    VALUES (${chloe!.profileId}, ${'혼자 끝내는 쪽 PRINCIPLE-own'}, 'minted', ${'회의 OVER-own 내 말'}, true, 1, now(), now())`;
  const pod = await w.approve([jimin!, ben!, chloe!, doyun!]);
  expect((await lasting()).map((row) => [row.pod_group_id, row.origin])).toEqual([[pod, 'shared_saves']]);

  /* what each of them, a bystander and the organizer are served afterwards */
  const served = new Map<Person, string>();
  for (const who of [jimin!, ben!, chloe!, doyun!, haneul!]) {
    const parts: string[] = [];
    for (const path of ['pod', 'meetings', 'people', 'field']) { const res = await appFor(who).request(`${w.g}/${path}`); expect(res.status).toBe(200); parts.push(await res.text()); }
    served.set(who, parts.join('\n'));
  }
  const console_: string[] = [];
  for (const path of ['roster', 'pod-proposals', 'meeting-totals', 'reading-totals', 'outcomes']) { const res = await appFor(w.organizer).request(`${w.g}/${path}`); expect(res.status).toBe(200); console_.push(await res.text()); }
  /* the record is in nothing served: not its table, not its words */
  for (const text of [...served.values(), ...console_]) expect(text).not.toMatch(/pod_?lasting|shared_saves|"origin"|"cities"|made_something|madeSomethingAt|not_recorded/);
  /* nor is anyone's principle, what it was chosen over, or its exception */
  expect(await t.sql`SELECT count(*)::int AS n FROM principles WHERE chosen_over IS NOT NULL`).toEqual([{ n: 3 }]);
  expect(await t.sql`SELECT count(*)::int AS n FROM principles WHERE chosen_over_by_owner`).toEqual([{ n: 1 }]);
  for (const text of [...served.values(), ...console_]) expect(text).not.toMatch(/chosen_?over|unless_?when|by_?owner|PRINCIPLE-|OVER-|UNLESS-|큰 회사|내 말/i);
  /* Ben said "not now": Jimin is told only their own press, and nobody else is told either answer */
  const jimins = JSON.parse(served.get(jimin!)!.split('\n')[1]!) as { meetings: Array<{ id: string; mine: string | null; both: boolean }> };
  expect(jimins.meetings.find((m) => m.id === oneSided)).toMatchObject({ mine: 'keep_talking', both: false });
  expect(served.get(jimin!)).not.toContain('not_now');
  /* Ben sees his own "not now" and never Jimin's yes; Chloe her own yes; Doyun, who has not answered, nothing of Chloe's; a bystander nothing at all */
  expect(served.get(ben!)).not.toContain('keep_talking');
  expect(served.get(chloe!)).not.toContain('not_now');
  for (const who of [doyun!, haneul!]) expect(served.get(who)).not.toMatch(/keep_talking|not_now/);
  expect(served.get(haneul!)).not.toContain(unanswered);
  /* the organizer: totals, never whose press */
  expect(console_.join('\n')).not.toMatch(/keep_talking|not_now/);
  for (const id of [oneSided, unanswered, elsewhere]) expect(console_.join('\n')).not.toContain(id);
});

it('"made something" stays after the step has gone with a member who left, is taken back by the pod itself, and outlives an erased member with nothing of them', async () => {
  const w = await week();
  const [jimin, ben, chloe, doyun] = w.students;
  const pod = await w.approve([jimin!, ben!, chloe!, doyun!]);
  await t.sql`INSERT INTO pod_steps (pod_group_id, body, inspiration_ids, from_shown) VALUES (${pod}, '같이 당도계 만들기 build one thing', ARRAY[]::uuid[], true)`;
  const press = async (who: Person, said: 'done' | 'not_for_me') => expect((await appFor(who).request(`${w.g}/pod-step/answer`, json({ answer: said }, 'PUT'))).status).toBe(200);
  const made = async () => (await lasting())[0]!.made_something_at as unknown;

  expect(await made()).toBeNull();
  await press(jimin!, 'done');
  const at = await made();
  expect(at).not.toBeNull();
  /* a second "done", by another member, does not move the first time */
  await press(ben!, 'done');
  expect(String(await made())).toBe(String(at));
  /* the pod takes it back itself */
  await press(chloe!, 'not_for_me');
  expect(await made()).toBeNull();
  await press(chloe!, 'done');
  expect(await made()).not.toBeNull();

  /* a fifth joins the pod so the figure is not held back by the floor */
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${pod}, ${w.students[4]!.profileId}, 'member'), (${pod}, ${w.students[5]!.profileId}, 'member')`;
  const inPodsThatMade = async () => (await readOutcomesReport(t.db as never, w.cohort.id)).figures?.podMadeSomething;
  expect(await inPodsThatMade()).toBe(6);
  /* a member leaves the cohort: the step goes with them, the record that the pod made something stays */
  expect((await appFor(doyun!).request(`${w.g}/leave`, { method: 'POST' })).status).toBe(200);
  expect(await t.sql`SELECT 1 FROM pod_steps`).toHaveLength(0);
  expect(await made()).not.toBeNull();
  /* and the program's report still counts the five who are left in it */
  expect(await inPodsThatMade()).toBe(5);
  /* a member erases their account: the row stands and holds nothing of them */
  expect(await eraseAccount(jimin!.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined })).toBe(true);
  const rows = await lasting();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ pod_group_id: pod, origin: 'shared_saves', cities: 'same' });
  expect(rows[0]!.made_something_at).not.toBeNull();
  expect(JSON.stringify(rows)).not.toContain(jimin!.profileId);

  /* a pod older than the record gets its row when it says done, with how it formed not recorded */
  const [old] = await t.sql`INSERT INTO groups (name, join_code, kind, parent_group_id) VALUES ('옛 팟 old pod', 'POLD', 'pod', ${w.cohort.id}) RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${old!.id}, ${w.students[4]!.profileId}, 'member'), (${old!.id}, ${w.students[5]!.profileId}, 'member')`;
  await t.sql`INSERT INTO pod_steps (pod_group_id, body, inspiration_ids, from_shown) VALUES (${old!.id}, 'step', ARRAY[]::uuid[], true)`;
  await press(w.students[4]!, 'done');
  expect((await t.sql`SELECT origin, cities, made_something_at FROM pod_lasting WHERE pod_group_id = ${old!.id}`)[0])
    .toMatchObject({ origin: 'not_recorded', cities: 'not_recorded', made_something_at: expect.anything() });
  /* removing the cohort removes its rows */
  await t.sql`DELETE FROM groups WHERE id = ${w.cohort.id} OR parent_group_id = ${w.cohort.id}`;
  expect(await lasting()).toHaveLength(0);
});
