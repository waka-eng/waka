/**
 * PODS, PROPOSED AND DECIDED (goal `the-week-comes-home`, tasks F4 and G1;
 * ruling 2: opt-in, from visible saves, each approved by the organizer).
 *
 * Eight students join; six say yes to a pod, two do not. The organizer asks
 * for proposals: only the six are in any, and each proposal's trace names
 * only rows of `group_inspirations`, never a private save, even one that is
 * closer in meaning than anything they shared. The same talks and the same
 * city put people together. Nothing is a pod until the organizer approves;
 * an approval may change the members (only to people who said yes) or write
 * the line; a student then sees their pod by name, nobody's words. The
 * console is the organizer's only. Saying no takes a student out of every
 * proposal and out of their pod; leaving the cohort, or erasing the account,
 * does the same, and no proposal's stored trace keeps their id, city or
 * saves. Two approvals at once never seat one person twice. The roster names who joined and said yes, with none of
 * their words.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * routes' `authMiddleware` dependency, the flag through `available` and the
 * organizer allow-list through `mayOrganize`, because they are environment,
 * not behaviour. The database, the routes, the former and erasure are real.
 * Names and words mix Korean and English. One case records every SQL
 * statement the pod and cohort-place routes send, through a second drizzle
 * client on the same connection with a query logger, and holds that a
 * save's words are read only through its placement row in this cohort.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '../db/index.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import { readCohortAffinity } from '../lib/cohort-affinity.js';
import { eraseAccount } from '../lib/account-erasure.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';

let t: TestDatabase;
/* A logging client, when a case records every statement the routes send (audit 2026-12-23 finding 20). */
let logged: unknown = null;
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
  const deps = { getDatabase: () => (logged ?? t.db) as never, authMiddleware: auth, available: () => flagOn, mayOrganize: (email: string) => email === ORGANIZER };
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

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); flagOn = true; });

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

it('proposals hold only the students who said yes, and read only what they put in the cohort', async () => {
  const { organizer, cohort, people, shared, privates } = await eight();
  const res = await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}));
  expect(res.status).toBe(201);
  const body = await res.json() as Proposals;
  const text = JSON.stringify(body);
  expect(body.proposals).toHaveLength(1);
  expect(body.proposals[0]!.status).toBe('proposed');
  expect(body.proposals[0]!.members.map((m) => m.profileId).sort()).toEqual(people.slice(0, 6).map((p) => p.profileId).sort());
  for (const outsider of people.slice(6)) expect(text).not.toContain(outsider.profileId);
  expect(body.proposals[0]!.trace.read).toBe('group_inspirations');
  const read = body.proposals[0]!.trace.members.flatMap((m) => m.cohortSaves);
  expect(read.sort()).toEqual(shared.slice(0, 6).sort());
  for (const secret of privates) expect(text).not.toContain(secret);
  expect(text).not.toContain('PRIVATE');
  expect(text).not.toContain('small teams');

  /* nothing is a pod yet */
  const [pods] = await t.sql`SELECT count(*)::int AS n FROM groups WHERE kind = 'pod'`;
  expect(pods!.n).toBe(0);
  const standing = await (await appFor(people[0]!).request(`/api/groups/${cohort.id}/pod`)).json() as { optedIn: boolean; pod: unknown };
  expect(standing).toMatchObject({ optedIn: true, pod: null });
});

it('each proposal says why: words two of its members put in the cohort that few others did, and their saves holding them, never a private save', async () => {
  const { organizer, cohort, people } = await eight();
  /* two yes-sayers kept a rare thing in the cohort; one also kept it privately; an outsider kept it in the cohort */
  for (const [k, person] of [people[0]!, people[3]!].entries()) {
    const id = await save(person, k ? 'Brix meter 당도계로 수확량 예측' : '당도계 brix meter on the farm');
    expect((await appFor(person).request(`/api/inspirations/${id}/groups/${cohort.id}`, put({}))).status).toBe(200);
  }
  await save(people[1]!, '비밀 SECRET 당도계 brix meter');
  const outside = await save(people[7]!, 'OUTSIDER 당도계 brix meter');
  expect((await appFor(people[7]!).request(`/api/inspirations/${outside}/groups/${cohort.id}`, put({}))).status).toBe(200);

  const body = await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).json() as Proposals & { proposals: Array<{ why: { words: string[]; saves: Array<{ profileId: string; text: string }> } }> };
  const why = body.proposals[0]!.why;
  expect(why.words).toEqual(expect.arrayContaining(['당도계', 'brix', 'meter']));
  expect(why.words).not.toContain('small');
  expect(why.saves.map((s) => s.profileId).sort()).toEqual([people[0]!.profileId, people[3]!.profileId].sort());
  const text = JSON.stringify(body);
  expect(text).not.toContain('SECRET');
  expect(text).not.toContain('OUTSIDER');
  expect(text).not.toContain('PRIVATE');
});

it('nobody is grouped by a save judged tender, and no organizer reads one as the why', async () => {
  const { organizer, cohort, people } = await eight(), theirs: string[] = [], pair = [people[0]!, people[3]!];
  for (const [k, person] of pair.entries()) {
    const id = await save(person, k ? 'the hallway cardigan, on its hook' : 'cardigan on the hallway hook');
    await vector(person, id, [0, 0, 1]);
    expect((await appFor(person).request(`/api/inspirations/${id}/groups/${cohort.id}`, put({}))).status).toBe(200);
    theirs.push(id);
  }
  const between = async () => (await readCohortAffinity(t.db as never, cohort.id, people.map((p) => p.profileId))).between(pair[0]!.profileId, pair[1]!.profileId);
  const judged = await between();
  type Why = { proposals: Array<Proposals['proposals'][number] & { why: { words: string[] } }> };
  const propose = async () => await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).json() as Why;
  expect((await propose()).proposals.flatMap((p) => p.why.words)).toEqual(expect.arrayContaining(['cardigan', 'hallway', 'hook']));
  await t.sql`UPDATE inspirations SET tender=true, tender_revision=1 WHERE id = ANY(${theirs})`;
  expect(await between()).toBeLessThan(judged);
  const after = await between();
  /* Proposed before the judgement or after it, its words are not the why, and what each placed is listed whole. */
  for (const said of [await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`)).json() as Why, await propose()]) {
    expect(said.proposals).toHaveLength(1);
    const text = JSON.stringify(said);
    for (const gone of ['cardigan', 'hallway']) expect(text).not.toContain(gone);
    /* The organizer reads the field too: a save on one list and not the other would be told apart as the one judged. */
    const { saves } = await (await appFor(organizer).request(`/api/groups/${cohort.id}/field`)).json() as { saves: Array<{ inspirationId: string; saver: { profileId: string } }> };
    for (const member of said.proposals[0]!.trace.members) expect([...member.cohortSaves].sort()).toEqual(saves.filter((row) => row.saver.profileId === member.profileId).map((row) => row.inspirationId).sort());
    expect(said.proposals[0]!.trace.members.flatMap((member) => member.cohortSaves)).toEqual(expect.arrayContaining(theirs));
  }
  /* Still placed, and seen as they chose; taken out, nothing about the two changes. */
  const seen = JSON.stringify(await (await appFor(people[7]!).request(`/api/groups/${cohort.id}/field`)).json());
  for (const id of theirs) expect(seen).toContain(id);
  for (const [k, person] of pair.entries()) await t.sql`DELETE FROM group_inspirations WHERE inspiration_id = ${theirs[k]!} AND profile_id = ${person.profileId}`;
  expect(await between()).toBeCloseTo(after, 10);
});

it('the organizer approves with an edit; the pod is seated and each member sees it by name; only yes-sayers may be added', async () => {
  const { organizer, cohort, people } = await eight();
  const { proposals } = await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).json() as Proposals;
  const proposal = proposals[0]!;
  const decide = (body: unknown) => appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals/${proposal.id}/decision`, json(body));

  /* someone who never said yes cannot be put in */
  expect((await decide({ approve: true, members: [people[0]!.profileId, people[6]!.profileId] })).status).toBe(409);
  const four = people.slice(0, 4).map((p) => p.profileId);
  const approved = await decide({ approve: true, members: four, line: '작게 시작하는 사람들 — start small' });
  expect(approved.status).toBe(200);
  expect((await decide({ approve: false })).status).toBe(409);

  const [pod] = await t.sql`SELECT id, kind, parent_group_id FROM groups WHERE kind = 'pod'`;
  expect(pod).toMatchObject({ kind: 'pod', parent_group_id: cohort.id });
  const seated = await t.sql`SELECT profile_id FROM group_members WHERE group_id = ${pod!.id}`;
  expect(seated.map((row) => row.profile_id).sort()).toEqual([...four].sort());

  const mine = await (await appFor(people[1]!).request(`/api/groups/${cohort.id}/pod`)).json() as { pod: { line: string; members: Array<{ name: string; me: boolean }> } };
  expect(mine.pod.line).toBe('작게 시작하는 사람들 — start small');
  expect(mine.pod.members.map((m) => m.name).sort()).toEqual(['Alex 알렉스', 'Sam 샘', '민서 Minseo', '지원 Jiwon'].sort());
  expect(mine.pod.members.filter((m) => m.me)).toHaveLength(1);
  expect(JSON.stringify(mine)).not.toContain('small teams');
  expect((await (await appFor(people[5]!).request(`/api/groups/${cohort.id}/pod`)).json() as { pod: unknown }).pod).toBeNull();

  /* asked again, the seated four are in no new proposal */
  const again = await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).json() as Proposals;
  const waitingIds = again.proposals.filter((p) => p.status === 'proposed').flatMap((p) => p.members.map((m) => m.profileId));
  for (const id of four) expect(waitingIds).not.toContain(id);
});

it('the console is the organizer\'s only, and off with the flag', async () => {
  const { cohort, people } = await eight();
  for (const path of ['roster', 'pod-proposals']) expect((await appFor(people[0]!).request(`/api/groups/${cohort.id}/${path}`)).status).toBe(404);
  expect((await appFor(people[0]!).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).status).toBe(404);
  const outsider = await seedPerson('밖 Outsider');
  expect((await appFor(outsider).request(`/api/groups/${cohort.id}/pod`)).status).toBe(404);
  flagOn = false;
  expect((await appFor(people[0]!).request(`/api/groups/${cohort.id}/pod`)).status).toBe(404);
  /* saying no is never behind the flag */
  expect((await appFor(people[0]!).request(`/api/groups/${cohort.id}/pod-yes`, del)).status).toBe(204);
});

it('saying no leaves what waits; leaving the cohort or erasing the account leaves the pod', async () => {
  const { organizer, cohort, people } = await eight();
  const { proposals } = await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).json() as Proposals;
  expect((await appFor(people[5]!).request(`/api/groups/${cohort.id}/pod-yes`, del)).status).toBe(204);
  const after = await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`)).json() as Proposals;
  expect(after.proposals[0]!.members.map((m) => m.profileId)).not.toContain(people[5]!.profileId);

  const four = people.slice(0, 4).map((p) => p.profileId);
  expect((await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals/${proposals[0]!.id}/decision`, json({ approve: true, members: four }))).status).toBe(200);
  expect((await appFor(people[0]!).request(`/api/groups/${cohort.id}/leave`, json({}))).status).toBeLessThan(300);
  await eraseAccount(people[1]!.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });
  const [pod] = await t.sql`SELECT id FROM groups WHERE kind = 'pod'`;
  const left = await t.sql`SELECT profile_id FROM group_members WHERE group_id = ${pod!.id}`;
  expect(left.map((row) => row.profile_id).sort()).toEqual([people[2]!.profileId, people[3]!.profileId].sort());
  const [optIns] = await t.sql`SELECT count(*)::int AS n FROM pod_opt_ins WHERE profile_id IN (${people[0]!.profileId}, ${people[1]!.profileId})`;
  expect(optIns!.n).toBe(0);
});

it('the roster names who joined and said yes, with none of their words, and counts for the gates', async () => {
  const { organizer, cohort } = await eight();
  const res = await appFor(organizer).request(`/api/groups/${cohort.id}/roster`);
  expect(res.status).toBe(200);
  const roster = await res.json() as { people: Array<{ name: string; consent: { version: string } | null; podYes: boolean }>; counts: Record<string, number> };
  expect(roster.people.map((p) => p.name)).toContain('지원 Jiwon');
  expect(roster.people.filter((p) => !p.consent)).toHaveLength(1); /* the organizer joined by making it, with no notice */
  expect(roster.counts).toEqual({ students: 8, consented: 8, podYes: 6, inPods: 0, cohortSaves: 8, studentsWhoPlaced: 8 });
  const text = JSON.stringify(roster);
  expect(text).not.toContain('small teams');
  expect(text).not.toContain('PRIVATE');
  expect(text).not.toContain('@example.test');
});

it('after a no, leaving or erasure, no proposal, approved or rejected, keeps the person, their city or their saves', async () => {
  const { organizer, cohort, people, shared } = await eight();
  const propose = async () => (await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).json() as Proposals).proposals;
  const decide = (id: string, body: unknown) => appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals/${id}/decision`, json(body));
  const [first] = await propose();
  expect((await decide(first!.id, { approve: false })).status).toBe(200);
  const [second] = (await propose()).filter((p) => p.status === 'proposed');
  expect((await decide(second!.id, { approve: true, members: people.slice(0, 4).map((p) => p.profileId) })).status).toBe(200);

  /* a no takes them out of the pod they sit in, too */
  expect((await appFor(people[0]!).request(`/api/groups/${cohort.id}/pod-yes`, del)).status).toBe(204);
  expect((await (await appFor(people[0]!).request(`/api/groups/${cohort.id}/pod`)).json() as { pod: unknown }).pod).toBeNull();
  expect((await appFor(people[1]!).request(`/api/groups/${cohort.id}/leave`, json({}))).status).toBeLessThan(300);
  await eraseAccount(people[2]!.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });

  const gone = people.slice(0, 3);
  const listed = JSON.stringify(await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`)).json());
  const [stored] = await t.sql`SELECT coalesce(string_agg(trace::text, ' '), '') AS t FROM pod_proposals WHERE group_id = ${cohort.id}`;
  for (const text of [listed, String(stored!.t)]) {
    for (const person of gone) expect(text).not.toContain(person.profileId);
    for (const id of shared.slice(0, 3)) expect(text).not.toContain(id);
  }
  expect(String(stored!.t)).not.toMatch(/서울|Seoul/);
  /* every way out writes a `left` for the pod seat */
  const [pod] = await t.sql`SELECT id FROM groups WHERE kind = 'pod'`;
  const left = await t.sql`SELECT count(*)::int AS n FROM group_membership_events WHERE group_id = ${pod!.id} AND kind = 'left'`;
  expect(left[0]!.n).toBe(3); /* the no, the leave and the erasure */
});

it('two approvals at once never seat one person twice', async () => {
  const { organizer, cohort, people } = await eight();
  const [a] = (await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).json() as Proposals).proposals;
  /* a second waiting proposal over the same people, as an edit might make */
  const [b] = await t.sql`INSERT INTO pod_proposals (group_id, trace) VALUES (${cohort.id}, '{}'::jsonb) RETURNING id`;
  const overlap = people.slice(0, 4).map((p) => p.profileId);
  const results = await Promise.all([a!.id, b!.id as string].map((id) =>
    appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals/${id}/decision`, json({ approve: true, members: overlap }))));
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const seats = await t.sql`SELECT gm.profile_id FROM group_members gm JOIN groups g ON g.id = gm.group_id WHERE g.kind = 'pod'`;
  expect(seats).toHaveLength(4);
});

it('proposing, listing and the talk\'s after read a save only through its placement row in the cohort, or the asker\'s own (statements recorded)', async () => {
  const { organizer, cohort, people } = await eight();
  const [moment] = await t.sql`SELECT id FROM group_moments WHERE group_id = ${cohort.id} ORDER BY starts_at LIMIT 1`;
  /* the talk is over, so its after is read */
  await t.sql`UPDATE group_moments SET starts_at = now() - interval '3 hours', ends_at = now() - interval '2 hours' WHERE id = ${moment!.id}`;
  const sent: Array<{ q: string; params: unknown[] }> = [];
  logged = drizzle(t.sql, { schema, logger: { logQuery: (query: string, params: unknown[]) => { sent.push({ q: query.replace(/\s+/g, ' ').replace(/"/g, ''), params }); } } });
  try {
    expect((await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).status).toBe(201);
    expect((await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`)).status).toBe(200);
    expect((await appFor(people[0]!).request(`/api/groups/${cohort.id}/moments/${moment!.id}/after`)).status).toBe(200);
  } finally { logged = null; }
  const reading = sent.filter(({ q }) => /(?<!group_)\binspirations\b(?!_)/i.test(q));
  expect(reading.length).toBeGreaterThanOrEqual(3);
  let placed = 0, own = 0;
  for (const { q, params } of reading) {
    /* inspirations is never read on its own */
    expect(q).not.toMatch(/\bfrom inspirations\b/i);
    /* each join of inspirations, with its ON clause */
    const joins = [...q.matchAll(/join inspirations(?: (\w+))? on (.*?)(?= inner join | left join | join | where | order by | group by | limit |$)/gi)]
      .map((m) => ({ alias: m[1] && !/^on$/i.test(m[1]) ? m[1] : 'inspirations', on: m[2]! }));
    expect(joins.length).toBe((q.match(/join inspirations\b(?!_)/gi) ?? []).length);
    const placement = '(?:gi|group_inspirations)';
    const viaPlacement = /\bfrom group_inspirations\b/i.test(q) && joins.every(({ alias, on }) =>
      new RegExp(`\\b${alias}\\.id = ${placement}\\.inspiration_id\\b`, 'i').test(on) && new RegExp(`\\b${alias}\\.profile_id = ${placement}\\.profile_id\\b`, 'i').test(on));
    /* or the asker's own: joined by owner, and the owner is a parameter that is the asker */
    const ownerParam = [...q.matchAll(/\b(\w+)\.profile_id = \$(\d+)/gi)].map((m) => params[Number(m[2]) - 1]);
    const viaOwner = /join inspirations on \(inspirations\.profile_id = (\w+)\.profile_id/i.test(q) && ownerParam.length > 0 && ownerParam.every((id) => id === people[0]!.profileId);
    expect(viaPlacement || viaOwner, q.slice(0, 300)).toBe(true);
    if (viaPlacement) placed += 1; else own += 1;
  }
  expect(placed).toBeGreaterThanOrEqual(2);
  expect(own).toBeGreaterThanOrEqual(1);
});
