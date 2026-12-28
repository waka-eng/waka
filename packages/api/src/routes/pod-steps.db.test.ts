/**
 * THE POD'S STEP (goal `the-week-comes-home`, plan F5; audit 2026-12-23
 * finding 11). When the organizer asks, every approved pod gets one small
 * thing to make together, written from its members' COHORT saves only:
 * never a member's private save, never a classmate outside the pod, never
 * a name (members reach the writer as m1, m2, ...). It must rest on saves
 * of two members or more. A pod that has a step keeps it; asking again
 * spends nothing. Any member's Done / Not for me is the pod's. A member who
 * says no, leaves the cohort or erases their account takes the step with
 * them, because it quotes them. Off with the flag; the organizer's only.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * routes' `authMiddleware` dependency, the flag through `available`, the
 * organizer allow-list through `mayOrganize`, and the queue through
 * `askPodSteps`, which runs the drain's writer in place with a recording
 * stub (no model is called, and the test reads exactly what the writer was
 * given). The route itself makes no model call: it counts the pods waiting
 * for a step and asks (202). One case queues the real job on this
 * database. The database and routes are real.
 * Words mix Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import { eraseAccount } from '../lib/account-erasure.js';
import type { PodStepInput } from '../lib/model-provider.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { readCohortMission as readMission } from '../lib/cohort-baseline.js';
import { writePodSteps } from '../lib/pod-steps.js';
import { enqueuePodSteps } from '../lib/queue.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';

/* What the drain's writer did, job by job. */
const drained: Array<{ written: number; skipped: number }> = [];

const given: PodStepInput[] = [];
let oneMember = false;
const writer = {
  writePodStep: async (input: PodStepInput) => {
    given.push(input);
    const byMember = new Map(input.saves.map((s) => [s.member, s.id]));
    const ids = oneMember ? [input.saves[0]!.id] : [...byMember.values()].slice(0, 2);
    return { step: '이번 주에 작은 팀 small teams 다섯 곳을 같이 찾아가서 한 장짜리 지도를 만들어 보세요', inspirationIds: ids };
  },
};
let t: TestDatabase;
let seq = 0;
let flagOn = true;
const ORGANIZER = 'organizer@example.test';

interface Person { profileId: string; accountId: string; session: AuthenticatedSession }

async function seedPerson(name: string, opts: { email?: string; type?: 'human' | 'agent'; locale?: 'en-US' | 'ko-KR'; verified?: boolean } = {}): Promise<Person> {
  seq += 1;
  const email = opts.email ?? `cohort-${seq}@example.test`;
  const type = opts.type ?? 'human';
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, ${opts.verified ? new Date().toISOString() : null}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, ${type}, ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`cohort-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string,
    accountId: account!.id as string,
    session: {
      sessionId: sessionRow!.id as string,
      account: { id: account!.id as string, email },
      profile: { id: profile!.id as string, accountId: account!.id as string, type, name, preferredLocale: opts.locale ?? 'ko-KR' },
    },
  };
}

function appFor(person: Person | null): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => {
    if (!person) return c.json({ error: 'Authentication required' }, 401);
    c.set('session', person.session);
    await next();
  };
  const deps = { askPodSteps: async (_organizer: string, groupId: string) => { drained.push(await writePodSteps(t.db as never, writer, groupId)); }, getDatabase: () => t.db as never, authMiddleware: auth, available: () => flagOn, mayOrganize: (email: string) => email === ORGANIZER };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createCohortPlacementRoutes(deps));
  app.route('/api/groups', createCohortRoutes(deps));
  return app;
}

const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const put = (body: unknown) => ({ ...json(body), method: 'PUT' });

async function save(person: Person, text: string) {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${person.profileId}, ${text}) RETURNING id`;
  return row!.id as string;
}

/** Organizer makes a cohort with one moment; returns its id, code and moment. */
async function setUp() {
  const organizer = await seedPerson('Organizer', { email: ORGANIZER, verified: true });
  const made = await appFor(organizer).request('/api/groups', json({ name: 'SNUTI 2027 서울', timezone: 'Asia/Seoul' }));
  expect(made.status).toBe(201);
  const { cohort } = await made.json() as { cohort: { id: string; joinCode: string } };
  const scheduled = await appFor(organizer).request(`/api/groups/${cohort.id}/moments`, put({ moments: [
    { title: '첫 talk: Founders', speaker: 'Host', startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
  ] }));
  expect(scheduled.status).toBe(200);
  const { moments } = await scheduled.json() as { moments: { id: string }[] };
  return { organizer, cohort, momentId: moments[0]!.id };
}

async function join(person: Person, code: string) {
  return appFor(person).request('/api/groups/join', json({ code, noticeVersion: COHORT_NOTICE_VERSION }));
}

async function vector(person: Person, inspirationId: string, embedding: number[]) {
  await t.sql`INSERT INTO inspiration_embeddings (profile_id, inspiration_id, model, input_scope, dimensions, input_hash, embedding)
    VALUES (${person.profileId}, ${inspirationId}, 'test-embed', 'personal', ${embedding.length}, ${`h-${Math.random()}`}, ${JSON.stringify(embedding)}::jsonb)`;
}
const del = { method: 'DELETE' };

interface Proposals { proposals: Array<{ id: string; status: string; line: string | null; members: Array<{ profileId: string; name: string }>;
  trace: { read: string; members: Array<{ profileId: string; cohortSaves: string[] }> } }>; waiting: Array<{ profileId: string }> }

/** Eight students: six say yes (three for each of two talks, by city), two do not. */
async function eight() {
  const { organizer, cohort, momentId } = await setUp();
  const second = await appFor(organizer).request(`/api/groups/${cohort.id}/moments`, put({ moments: [
    { id: momentId, title: '첫 talk: Founders', speaker: 'Host', startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
    { title: 'Second talk: 두 번째', speaker: null, startsAt: '2027-01-24T13:00:00+09:00', endsAt: '2027-01-24T14:00:00+09:00' },
  ] }));
  const moments = (await second.json() as { moments: { id: string }[] }).moments.map((m) => m.id);
  const names = ['지원 Jiwon', 'Sam 샘', '민서 Minseo', 'Alex 알렉스', '하린 Harin', 'Dana 다나', '준 Jun', 'Kim 김'];
  const people: Person[] = [];
  const shared: string[] = [];
  const privates: string[] = [];
  for (const [i, name] of names.entries()) {
    const person = await seedPerson(name);
    people.push(person);
    expect((await join(person, cohort.joinCode)).status).toBe(200);
    const talk = moments[i < 4 ? 0 : 1]!;
    const words = await save(person, `${name}: 작은 팀 small teams ${i}`);
    await vector(person, words, i < 4 ? [1, 0, 0] : [0, 1, 0]);
    expect((await appFor(person).request(`/api/inspirations/${words}/groups/${cohort.id}`, put({ momentId: talk }))).status).toBe(200);
    shared.push(words);
    /* a private save, closer to the other half than anything they shared */
    const secret = await save(person, `비공개 PRIVATE ${name}`);
    await vector(person, secret, i < 4 ? [0, 1, 0] : [1, 0, 0]);
    privates.push(secret);
    if (i < 6) expect((await appFor(person).request(`/api/groups/${cohort.id}/pod-yes`, put({ city: i % 2 ? 'Seoul' : '서울' }))).status).toBe(200);
  }
  return { organizer, cohort, people, shared, privates };
}


beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { drained.length = 0; await t.truncateAll(); flagOn = true; given.length = 0; oneMember = false; });

type Standing = { pod: { line: string | null; step: { body: string; answer: string | null } | null; members: Array<{ name: string }> } | null };

async function seatedFour() {
  const fixture = await eight();
  const { organizer, cohort, people } = fixture;
  const { proposals } = await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).json() as Proposals;
  const four = people.slice(0, 4).map((p) => p.profileId);
  expect((await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals/${proposals[0]!.id}/decision`, json({ approve: true, members: four }))).status).toBe(200);
  return { ...fixture, four };
}
const steps = (organizer: Person, cohortId: string) => appFor(organizer).request(`/api/groups/${cohortId}/pod-steps`, json({}));
const standing = async (person: Person, cohortId: string) => await (await appFor(person).request(`/api/groups/${cohortId}/pod`)).json() as Standing;

it('each approved pod gets one step, written only from its members\' cohort saves, without names', async () => {
  const { organizer, cohort, people, shared, privates } = await seatedFour();
  const res = await steps(organizer, cohort.id);
  expect(res.status).toBe(202);
  expect(await res.json()).toEqual({ asked: 1 });
  expect(drained).toEqual([{ written: 1, skipped: 0 }]);
  expect(given).toHaveLength(1);
  const read = given[0]!;
  expect(read.saves.map((s) => s.id).sort()).toEqual(shared.slice(0, 4).sort());
  const text = JSON.stringify(read);
  for (const secret of privates) expect(text).not.toContain(secret);
  expect(text).not.toContain('PRIVATE');
  for (const outsider of shared.slice(4)) expect(text).not.toContain(outsider);
  for (const person of people) expect(text).not.toContain(person.profileId);
  expect(new Set(read.saves.map((s) => s.member))).toEqual(new Set(['m1', 'm2', 'm3', 'm4']));
  /* the names are in the saves' own words here (the fixture writes them), never added by the writer's input */
  expect(Object.keys(read.saves[0]!).sort()).toEqual(['id', 'material', 'member']);

  const mine = await standing(people[2]!, cohort.id);
  expect(mine.pod!.step).toEqual({ body: '이번 주에 작은 팀 small teams 다섯 곳을 같이 찾아가서 한 장짜리 지도를 만들어 보세요', answer: null });
  /* someone outside the pod sees no step */
  expect((await standing(people[5]!, cohort.id)).pod).toBeNull();
  /* asking again spends nothing */
  expect(await (await steps(organizer, cohort.id)).json()).toEqual({ asked: 0 });
  expect(drained).toHaveLength(1);
  expect(given).toHaveLength(1);
});

it('a step that rests on one member is not kept', async () => {
  const { organizer, cohort } = await seatedFour();
  oneMember = true;
  expect(await (await steps(organizer, cohort.id)).json()).toEqual({ asked: 1 });
  expect(drained).toEqual([{ written: 0, skipped: 1 }]);
  const [rows] = await t.sql`SELECT count(*)::int AS n FROM pod_steps`;
  expect(rows!.n).toBe(0);
});

it('Done / Not for me is the pod\'s, pressed by any member; nobody outside can press it', async () => {
  const { organizer, cohort, people } = await seatedFour();
  await steps(organizer, cohort.id);
  const press = (person: Person, answer: string) => appFor(person).request(`/api/groups/${cohort.id}/pod-step/answer`, put({ answer }));
  expect((await press(people[5]!, 'done')).status).toBe(404);
  expect((await press(people[0]!, 'maybe')).status).toBe(400);
  expect((await press(people[0]!, 'done')).status).toBe(200);
  expect((await standing(people[3]!, cohort.id)).pod!.step!.answer).toBe('done');
  expect((await press(people[3]!, 'not_for_me')).status).toBe(200);
  expect((await standing(people[0]!, cohort.id)).pod!.step!.answer).toBe('not_for_me');
});

it('a member who says no, or erases their account, takes the step with them; the flag closes it; the organizer\'s only', async () => {
  const { organizer, cohort, people } = await seatedFour();
  expect((await steps(people[0]!, cohort.id)).status).toBe(404);
  flagOn = false;
  expect((await steps(organizer, cohort.id)).status).toBe(404);
  flagOn = true;
  await steps(organizer, cohort.id);
  expect((await appFor(people[1]!).request(`/api/groups/${cohort.id}/pod-yes`, del)).status).toBe(204);
  let [left] = await t.sql`SELECT count(*)::int AS n FROM pod_steps`;
  expect(left!.n).toBe(0);

  /* written again for the three who remain when one of them looks, then one erases their account */
  expect((await standing(people[0]!, cohort.id)).pod!.step).not.toBeNull();
  expect(await (await steps(organizer, cohort.id)).json()).toEqual({ asked: 0 });
  expect(drained.at(-1)).toEqual({ written: 1, skipped: 0 });
  const [account] = await t.sql`SELECT account_id FROM profiles WHERE id = ${people[2]!.profileId}`;
  await eraseAccount(account!.account_id as string, { db: t.db as never, deleteAttachmentObjects: async () => {} });
  [left] = await t.sql`SELECT count(*)::int AS n FROM pod_steps`;
  expect(left!.n).toBe(0);
});

it('asking queues one job per cohort under the organizer; asking again while it waits joins it', async () => {
  const { organizer, cohort } = await seatedFour();
  await enqueuePodSteps(organizer.profileId, cohort.id, t.db as never);
  await enqueuePodSteps(organizer.profileId, cohort.id, t.db as never);
  const jobs = await t.sql`SELECT profile_id, type::text, payload FROM background_jobs WHERE type = 'write_pod_steps'`;
  expect(jobs.map((j) => [j.profile_id, j.type, j.payload])).toEqual([[organizer.profileId, 'write_pod_steps', { groupId: cohort.id }]]);
  expect(given).toHaveLength(0);
});


it('a step lost before it is answered is written again for those who stay, once, when one of them looks', async () => {
  const { organizer, cohort, people, shared } = await seatedFour();
  const looks = (person: Person) => standing(person, cohort.id);
  /* never asked for: looking asks nothing */
  expect((await looks(people[0]!)).pod!.step).toBeNull();
  expect(drained).toHaveLength(0);
  await steps(organizer, cohort.id);

  /* one leaves the cohort, whose save it quoted */
  expect((await appFor(people[3]!).request(`/api/groups/${cohort.id}/leave`, json({}))).status).toBeLessThan(300);
  expect((await t.sql`SELECT count(*)::int AS n FROM pod_steps`)[0]!.n).toBe(0);
  expect((await looks(people[0]!)).pod!.step).not.toBeNull();
  expect(given.at(-1)!.saves.map((one) => one.id)).not.toContain(shared[3]);
  expect(drained).toHaveLength(2);

  /* a save it quotes is taken out; this time the writer has nothing the pod could share, and is not asked at every look */
  oneMember = true;
  const quoted = (await t.sql`SELECT inspiration_ids FROM pod_steps`)[0]!.inspiration_ids as string[];
  const owner = people[shared.indexOf(quoted[0]!)]!;
  expect((await appFor(owner).request(`/api/inspirations/${quoted[0]}/groups/${cohort.id}`, del)).status).toBeLessThan(300);
  for (const person of [people[0]!, people[1]!, people[0]!]) expect((await looks(person)).pod!.step).toBeNull();
  expect(drained).toHaveLength(3);
  oneMember = false;

  /* answered, then lost: it was theirs, and it is not replaced */
  await steps(organizer, cohort.id);
  expect((await appFor(people[0]!).request(`/api/groups/${cohort.id}/pod-step/answer`, put({ answer: 'done' }))).status).toBe(200);
  await t.sql`DELETE FROM pod_steps`;
  expect((await looks(people[1]!)).pod!.step).toBeNull();
  expect(drained).toHaveLength(4);
});

it('we met today: the pod\'s, by any member, once a day, taken back by a press, and it is what the week-four measure counts', async () => {
  const { organizer, cohort, people } = await seatedFour();
  const press = (person: Person, met: unknown, how?: string) => appFor(person).request(`/api/groups/${cohort.id}/pod-met`, put({ met, ...(how ? { how } : {}) }));
  const metOf = async (person: Person) => (await standing(person, cohort.id) as unknown as { pod: { met: boolean } }).pod.met;
  const rows = async () => (await t.sql`SELECT count(*)::int AS n FROM pod_meetings`)[0]!.n;
  const active = async () => (await readMission(t.db as never, cohort.id)).podsActiveRecently;
  expect(await metOf(people[0]!)).toBe(false);
  expect(await active()).toBe(0);
  expect((await press(people[5]!, true)).status, 'not in a pod').toBe(404);
  expect((await press(organizer, true)).status).toBe(404);
  expect((await press(people[0]!, 'yes')).status).toBe(400);
  expect((await Promise.all([press(people[0]!, true), press(people[3]!, true)])).map((r) => r.status)).toEqual([200, 200]);
  expect(await rows(), 'two members pressing for one meeting').toBe(1);
  expect(await metOf(people[2]!)).toBe(true);
  expect(await active()).toBe(1);
  await press(people[2]!, false);
  expect(await rows()).toBe(0);
  /* in person or online is kept as the one who pressed said, and nothing else is */
  expect((await press(people[0]!, true, 'at 민지 house')).status).toBe(400);
  await press(people[0]!, true, 'online');
  expect((await standing(people[3]!, cohort.id) as unknown as { pod: { metHow: string } }).pod.metHow).toBe('online');
  expect(await t.sql`SELECT how FROM pod_meetings`).toEqual([{ how: 'online' }]);
  await press(people[0]!, false);
  /* a meeting of another day is never taken back by today's press */
  await press(people[1]!, true, 'in_person');
  await t.sql`UPDATE pod_meetings SET met_at = now() - interval '3 days'`;
  expect(await metOf(people[0]!)).toBe(false);
  await press(people[0]!, true); await press(people[0]!, false);
  expect(await rows()).toBe(1);
  flagOn = false;
  expect((await press(people[0]!, true)).status).toBe(404);
  flagOn = true;
  await appFor(people[1]!).request(`/api/groups/${cohort.id}/pod-yes`, del);
  expect(await rows(), 'it goes with the one who pressed it').toBe(0);
});
