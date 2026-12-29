/**
 * THE WEEK'S TEAMS, BUSES AND TOURS, AND THE ROUND THAT READS THEM (goal
 * `the-week-comes-home`, Phase 9), on real Postgres and through the real doors.
 *
 * What this holds:
 *   - TENANCY IS THE DATABASE'S. Another cohort's team, a team called a tour,
 *     two teams, two buses, somebody who is not a member, a moment or a chance
 *     of another cohort: each refused by a key or a check, with no code between.
 *   - A STUDENT'S OWN WORD IS THEIRS. They read it back and change it; no
 *     classmate is told, and the organizer has totals under the floor. The rows
 *     go with the seat and with the account, and are in their own export.
 *   - WITH NO TEAMS, BUSES OR TOURS A ROUND IS WHAT IT WAS. The rule as it stood
 *     before is written out below and run beside it.
 *   - WITH THEM, the chance each pair was chosen for is kept as a reference and
 *     served to nobody. A one-sided yes, a not now and a private save change
 *     nothing about a round.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session, the flag, the organizer list
 * and that the notice names these (one test takes the real answer), injected as in `meetings.db.test.ts`: environment, not behaviour. The
 * database is real and wrapped only to record each statement. The clock of a
 * round is given to it. Every name and word is invented.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PgDialect } from 'drizzle-orm/pg-core';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { eraseAccount } from '../lib/account-erasure.js';
import { readCohortAffinity } from '../lib/cohort-affinity.js';
import { COHORT_NOTICE_COVERS_GROUPINGS, COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import { MEETING_MIN_PULL } from '../lib/meeting-round.js';
import { readMeetingChances, suggestMeetings } from '../lib/meetings.js';
import type { AuthEnv } from '../lib/middleware.js';
import { saveTalks } from '../lib/save-talks.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortRoutes } from './cohorts.js';

let t: TestDatabase, seq = 0, flagOn = true, covered: (() => boolean) | undefined = () => true, recording: unknown;
const statements: string[] = [];
const ORGANIZER = 'organizer@example.test';
interface Person { profileId: string; accountId: string; session: AuthenticatedSession }
interface Grouping { id: string; kind: 'team' | 'bus' | 'tour'; label: string; mine?: boolean; people?: number | null }

async function person(name: string, email = `week-${seq += 1}@example.test`): Promise<Person> {
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, now()) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${name}) RETURNING id`;
  const [session] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at) VALUES (${profile!.id}, ${`week-hash-${email}`}, now() + interval '1 hour') RETURNING id`;
  return { profileId: profile!.id as string, accountId: account!.id as string, session: { sessionId: session!.id as string, account: { id: account!.id as string, email },
    profile: { id: profile!.id as string, accountId: account!.id as string, type: 'human', name, preferredLocale: 'ko-KR' } } };
}
function appFor(who: Person) {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', who.session); await next(); };
  const app = new Hono<AuthEnv>();
  app.route('/g', createCohortRoutes({ getDatabase: () => recording as never, authMiddleware: auth, available: () => flagOn, mayOrganize: (email) => email === ORGANIZER, groupingsCovered: covered }));
  return app;
}
const send = (who: Person, method: string, path: string, body?: unknown) => appFor(who).request(`/g${path}`, { method, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
const said = async <T>(res: Response | Promise<Response>, status = 200): Promise<T> => { const answer = await res; expect(answer.status).toBe(status); return await answer.json() as T; };

const LIST = [{ kind: 'team', label: '10조' }, { kind: 'team', label: '2조' }, { kind: 'bus', label: 'Bus A' }, { kind: 'bus', label: 'Bus B' }, { kind: 'tour', label: '빵 공장' }, { kind: 'tour', label: 'Kiln' }];
async function cohort(count: number) {
  const organizer = await person('Organizer', ORGANIZER);
  const { cohort: made } = await said<{ cohort: { id: string; joinCode: string } }>(send(organizer, 'POST', '', { name: '겨울 week', timezone: 'Asia/Seoul' }), 201);
  const people: Person[] = [];
  for (let n = 0; n < count; n += 1) {
    const one = await person(`학생 ${n}`);
    await said(send(one, 'POST', '/join', { code: made.joinCode, noticeVersion: COHORT_NOTICE_VERSION }));
    people.push(one);
  }
  return { organizer, id: made.id, people };
}
async function withList(count: number) {
  const made = await cohort(count);
  const { groupings } = await said<{ groupings: Grouping[] }>(send(made.organizer, 'PUT', `/${made.id}/groupings`, { groupings: LIST }));
  return { ...made, groupings, of: (label: string) => groupings.find((one) => one.label === label)!.id };
}
const pick = (who: Person, id: string, groupingIds: string[]) => send(who, 'PUT', `/${id}/groupings/mine`, { groupingIds });
async function place(who: Person, id: string, text: string, inCohort = true) {
  const [save] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${who.profileId}, ${text}) RETURNING id`;
  if (inCohort) await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES (${id}, ${save!.id}, ${who.profileId})`;
}
const pairsOf = async (id: string) => (await t.sql`SELECT first_profile_id, second_profile_id FROM cohort_meetings WHERE group_id = ${id} ORDER BY 1, 2`).map((row) => `${row.first_profile_id}:${row.second_profile_id}`);
const pairOf = (a: Person, b: Person) => [a.profileId, b.profileId].sort().join(':');

beforeAll(async () => {
  t = await createTestDatabase();
  const dialect = new PgDialect();
  /* a round runs in a transaction, so what runs in one is recorded too */
  const recorded = (db: object): object => new Proxy(db, { get: (target, key, receiver) => key === 'execute'
    ? (query: Parameters<PgDialect['sqlToQuery']>[0]) => { statements.push(dialect.sqlToQuery(query).sql); return (target as { execute: (q: unknown) => unknown }).execute(query); }
    : key === 'transaction' ? (work: (tx: object) => unknown) => (target as { transaction: (w: (tx: object) => unknown) => unknown }).transaction((tx) => work(recorded(tx)))
    : Reflect.get(target, key, receiver) });
  recording = recorded(t.db as object);
});
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); flagOn = true; statements.length = 0; });

describe('the database refuses what is not theirs', () => {
  it('nothing is added until the notice in force names teams, buses and tours; what is there can still go', async () => {
    const { organizer, id, of, groupings } = await withList(1), put = (list: unknown) => send(organizer, 'PUT', `/${id}/groupings`, { groupings: list });
    const totals = () => said<{ open: boolean; groupings: Grouping[] }>(send(organizer, 'GET', `/${id}/grouping-totals`));
    expect((await totals()).open).toBe(true);
    covered = COHORT_NOTICE_COVERS_GROUPINGS === COHORT_NOTICE_VERSION ? () => false : undefined;
    try {
      const asRead = groupings.map(({ id: gid, kind, label }) => ({ id: gid, kind, label }));
      for (const kind of ['team', 'bus', 'tour']) {
        const refused = await put([...asRead, { kind, label: '새 이름' }]);
        expect([refused.status, (await refused.json() as { code: string }).code]).toEqual([409, 'notice_does_not_cover']);
      }
      expect(await totals()).toMatchObject({ open: false, groupings: groupings.map(({ label }) => ({ label })) });
      await said(put(asRead.filter((one) => one.id !== of('Kiln')).map((one) => one.id === of('2조') ? { ...one, label: '둘째 조' } : one)));
      expect((await totals()).groupings.map((one) => one.label)).toEqual(expect.arrayContaining(['둘째 조']));
      await said(put([])); expect((await put(LIST)).status).toBe(409);
    } finally { covered = () => true; }
  });

  it('another cohort\'s grouping, a kind it is not, two teams, two buses, and somebody who is not a member', async () => {
    const { id, people: [one], of } = await withList(1);
    const [other] = await t.sql`INSERT INTO groups (name, kind, join_code) VALUES ('Other', 'cohort', 'OTHER') RETURNING id`;
    const [theirs] = await t.sql`INSERT INTO cohort_groupings (group_id, kind, label) VALUES (${other!.id}, 'team', '1조') RETURNING id`;
    const stranger = await person('Stranger');
    const add = (group: string, who: Person, grouping: string, kind: string) => t.sql`INSERT INTO cohort_grouping_members (group_id, profile_id, grouping_id, kind) VALUES (${group}, ${who.profileId}, ${grouping}, ${kind})`;
    await expect(add(id, one!, theirs!.id as string, 'team')).rejects.toThrow(/cohort_grouping_members_grouping_fk/);
    await expect(add(other!.id as string, one!, theirs!.id as string, 'team')).rejects.toThrow(/cohort_grouping_members_member_fk/);
    await expect(add(id, stranger, of('2조'), 'team')).rejects.toThrow(/cohort_grouping_members_member_fk/);
    await expect(add(id, one!, of('2조'), 'tour')).rejects.toThrow(/cohort_grouping_members_grouping_fk/);
    await add(id, one!, of('2조'), 'team'); await add(id, one!, of('Bus A'), 'bus'); await add(id, one!, of('Kiln'), 'tour'); await add(id, one!, of('빵 공장'), 'tour');
    for (const [label, kind] of [['10조', 'team'], ['Bus B', 'bus']]) await expect(add(id, one!, of(label!), kind!)).rejects.toThrow(/one_team_one_bus/);
    await expect(t.sql`INSERT INTO cohort_groupings (group_id, kind, label) VALUES (${id}, 'room', 'x')`).rejects.toThrow(/cohort_groupings_kind_check/);
  });

  it('a moment or a chance of another cohort', async () => {
    const { id, people: [one, two] } = await withList(2);
    const [other] = await t.sql`INSERT INTO groups (name, kind, join_code) VALUES ('Other', 'cohort', 'OTHER') RETURNING id`;
    const [theirs] = await t.sql`INSERT INTO cohort_groupings (group_id, kind, label) VALUES (${other!.id}, 'tour', 'x') RETURNING id`;
    const [moment] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at, grouping_id) VALUES (${other!.id}, 'x', now(), now() + interval '1 hour', ${theirs!.id}) RETURNING id`;
    await expect(t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at, grouping_id) VALUES (${id}, 'x', now(), now() + interval '1 hour', ${theirs!.id})`).rejects.toThrow(/group_moments_grouping_fk/);
    const [first, second] = [one!.profileId, two!.profileId].sort();
    await expect(t.sql`INSERT INTO cohort_meetings (group_id, first_profile_id, second_profile_id, chance_moment_id) VALUES (${id}, ${first!}, ${second!}, ${moment!.id})`).rejects.toThrow(/cohort_meetings_chance_moment_fk/);
    /* and a whole cohort still goes in one piece */
    await t.sql`DELETE FROM groups WHERE id = ${other!.id}`;
    expect(await t.sql`SELECT 1 FROM cohort_groupings WHERE group_id = ${other!.id}`).toHaveLength(0);
  });
});

describe('the list and one\'s own word', () => {
  it('tours at the same time: what they saved is their own tour\'s, and nobody\'s before they said one', async () => {
    const { organizer, id, people: [one, two], of } = await withList(2);
    const at = (h: number) => new Date(Date.UTC(2027, 0, 20, h)).toISOString(), saved = [{ id: '11111111-1111-4111-8111-111111111111', createdAt: new Date(at(5)) }];
    await said(send(organizer, 'PUT', `/${id}/moments`, { moments: [['빵 공장 투어', '빵 공장'], ['Kiln tour', 'Kiln']].map(([title, label]) => ({ title, startsAt: at(4), endsAt: at(6), groupingId: of(label!) })) }));
    const day = async (who: Person) => (await said<{ moments: Array<{ title: string; mine?: boolean | null }> }>(send(who, 'GET', `/${id}/moments`))).moments;
    const where = async (who: Person) => [...(await saveTalks(t.db as never, who.profileId, id, saved)).values()];
    expect((await day(one!)).map((moment) => moment.mine)).toEqual([null, null]);
    expect(await where(one!)).toEqual([]);
    await said(pick(one!, id, [of('Kiln')]));
    expect(await where(one!)).toEqual(['Kiln tour']);
    expect((await day(one!)).map((moment) => [moment.title, moment.mine]).sort()).toEqual([['Kiln tour', true], ['빵 공장 투어', null]]);
    /* told to nobody else, by the schedule or by where a save stands */
    for (const who of [two!, organizer]) expect((await day(who)).map((moment) => moment.mine)).toEqual([null, null]);
    expect(await where(two!)).toEqual([]);
  });

  it('a student picks, reads it back and changes it; nobody else is told', async () => {
    const { organizer, id, people: [one, two], of } = await withList(2);
    const mine = async (who: Person) => (await said<{ groupings: Grouping[] }>(send(who, 'GET', `/${id}/groupings`))).groupings;
    expect((await mine(one!)).map((g) => [g.kind, g.label, g.mine])).toEqual([['team', '2조', false], ['team', '10조', false], ['bus', 'Bus A', false], ['bus', 'Bus B', false], ['tour', '빵 공장', false], ['tour', 'Kiln', false]]);
    const silence = await (await send(two!, 'GET', `/${id}/groupings`)).text();
    const kept = await said<{ groupings: Grouping[] }>(pick(one!, id, [of('2조'), of('Bus A'), of('Kiln'), of('빵 공장')]));
    expect(kept.groupings.filter((g) => g.mine).map((g) => g.label)).toEqual(['2조', 'Bus A', '빵 공장', 'Kiln']);
    expect(await (await send(two!, 'GET', `/${id}/groupings`)).text()).toBe(silence);
    await said(pick(one!, id, [of('10조')]));
    expect((await mine(one!)).filter((g) => g.mine).map((g) => g.label)).toEqual(['10조']);
    /* refused whole: what was there stays */
    for (const wrong of [[of('2조'), of('10조')], [of('Bus A'), of('Bus B')], ['11111111-1111-4111-8111-111111111111']]) expect((await pick(one!, id, wrong)).status).toBe(409);
    expect((await mine(one!)).filter((g) => g.mine).map((g) => g.label)).toEqual(['10조']);
    await said(pick(one!, id, []));
    expect((await mine(one!)).some((g) => g.mine)).toBe(false);
    /* nobody's id and nobody's name in any of these answers, the organizer's too */
    await said(pick(one!, id, [of('2조')]));
    for (const [who, path] of [[one!, 'groupings'], [two!, 'groupings'], [organizer, 'groupings'], [organizer, 'grouping-totals']] as const) {
      const text = await (await send(who, 'GET', `/${id}/${path}`)).text();
      for (const word of [one!.profileId, two!.profileId, '학생', 'profileId']) expect(text).not.toContain(word);
    }
    expect((await send(organizer, 'PUT', `/${id}/groupings/mine`, { groupingIds: [] })).status).toBe(409);
  });

  it('the list is the organizer\'s: a rename keeps who picked it, one with a moment stays, and none changes kind', async () => {
    const { organizer, id, people: [one], groupings, of } = await withList(1);
    await said(pick(one!, id, [of('2조'), of('Kiln')]));
    const put = (list: unknown) => send(organizer, 'PUT', `/${id}/groupings`, { groupings: list });
    const asRead = groupings.map(({ id: gid, kind, label }) => ({ id: gid, kind, label }));
    expect((await send(one!, 'PUT', `/${id}/groupings`, { groupings: [] })).status).toBe(404);
    expect((await send(one!, 'GET', `/${id}/grouping-totals`)).status).toBe(404);
    await said(put(asRead.map((one) => one.label === '2조' ? { ...one, label: '둘째 조' } : one)));
    expect((await said<{ groupings: Grouping[] }>(send(one!, 'GET', `/${id}/groupings`))).groupings.filter((g) => g.mine).map((g) => g.label).sort()).toEqual(['Kiln', '둘째 조']);
    expect((await put(asRead.map((one) => one.label === '2조' ? { ...one, kind: 'bus' } : one))).status).toBe(409);
    expect((await put([...asRead, { kind: 'team', label: '10조' }])).status).toBe(400);
    expect((await put([{ kind: 'team', label: '1조', members: ['somebody'] }])).status).toBe(400);
    /* a tour's own moment, set with the schedule and read back; a console that does not know the field leaves it */
    const moment = { title: 'Kiln 견학', startsAt: '2027-01-25T14:00:00+09:00', endsAt: '2027-01-25T16:00:00+09:00' };
    const { moments } = await said<{ moments: Array<{ id: string; groupingId?: string }> }>(send(organizer, 'PUT', `/${id}/moments`, { moments: [{ ...moment, groupingId: of('Kiln') }] }));
    expect(moments[0]!.groupingId).toBe(of('Kiln'));
    const again = await said<{ moments: Array<{ groupingId?: string }> }>(send(organizer, 'PUT', `/${id}/moments`, { moments: [{ ...moment, id: moments[0]!.id }] }));
    expect(again.moments[0]!.groupingId).toBe(of('Kiln'));
    expect((await send(organizer, 'PUT', `/${id}/moments`, { moments: [{ ...moment, groupingId: '11111111-1111-4111-8111-111111111111' }] })).status).toBe(409);
    const held = await said<{ code: string; ids: string[] }>(put(asRead.filter((one) => one.label !== 'Kiln')), 409);
    expect(held).toMatchObject({ code: 'grouping_has_moments', ids: [of('Kiln')] });
    /* off the schedule, it holds nothing any more, and what was picked of it goes with it */
    await said(send(organizer, 'PUT', `/${id}/moments`, { moments: [] }));
    await said(put(asRead.filter((one) => one.label !== 'Kiln')));
    expect((await said<{ groupings: Grouping[] }>(send(one!, 'GET', `/${id}/groupings`))).groupings.filter((g) => g.mine)).toHaveLength(1);
  });

  it('totals are held to the floor, a kind at a time', async () => {
    const { organizer, id, people, of } = await withList(16);
    const totals = async () => Object.fromEntries((await said<{ groupings: Grouping[] }>(send(organizer, 'GET', `/${id}/grouping-totals`))).groupings.map((g) => [g.label, g.people]));
    /* nobody has picked: nothing is about anybody */
    expect(await totals()).toEqual({ '2조': 0, '10조': 0, 'Bus A': 0, 'Bus B': 0, '빵 공장': 0, Kiln: 0 });
    for (const [n, one] of people.entries()) await said(pick(one, id, [of(n < 8 ? '2조' : '10조'), of(n < 13 ? 'Bus A' : 'Bus B'), ...n < 11 ? [of('Kiln')] : []]));
    /* three on one bus: neither bus has a number. Eleven on one tour, five on none */
    expect(await totals()).toEqual({ '2조': 8, '10조': 8, 'Bus A': null, 'Bus B': null, '빵 공장': 0, Kiln: 11 });
    /* two have not said their team: a team's number would say how many, so no team has one */
    for (const one of people.slice(0, 2)) await said(pick(one, id, [of('Kiln')]));
    expect(await totals()).toMatchObject({ '2조': null, '10조': null });
  });

  it('goes with the seat and with the account, is in one\'s own export, and is behind the flag', async () => {
    const { id, people: [one, two, three], of } = await withList(3);
    for (const who of [one!, two!, three!]) await said(pick(who, id, [of('2조'), of('Kiln')]));
    const { assembleProfileExport } = await import('../lib/profile-export.js');
    const file = await assembleProfileExport(t.db as never, one!.profileId);
    expect(file.cohortGroupings!.map((row) => [row.kind, row.label]).sort()).toEqual([['team', '2조'], ['tour', 'Kiln']]);
    await said(send(one!, 'POST', `/${id}/leave`));
    await eraseAccount(two!.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });
    expect((await t.sql`SELECT DISTINCT profile_id FROM cohort_grouping_members`).map((row) => row.profile_id)).toEqual([three!.profileId]);
    expect((await send(one!, 'GET', `/${id}/groupings`)).status).toBe(404);
    flagOn = false;
    for (const [method, path, body] of [['GET', 'groupings'], ['PUT', 'groupings', { groupings: [] }], ['PUT', 'groupings/mine', { groupingIds: [] }], ['GET', 'grouping-totals']] as const)
      expect((await send(three!, method, `/${id}/${path}`, body)).status).toBe(404);
  });
});

/** The rule as it stood before teams, buses and tours (2026-12-29), written out so a change to it is seen. */
async function asItWas(id: string, people: string[]): Promise<string[]> {
  const before = await t.sql`SELECT first_profile_id AS first, second_profile_id AS second FROM cohort_meetings WHERE group_id = ${id}`;
  const met = new Set(before.map((row) => `${row.first}:${row.second}`)), count = new Map<string, number>();
  for (const row of before) for (const one of [row.first, row.second]) count.set(one as string, (count.get(one as string) ?? 0) + 1);
  const affinity = await readCohortAffinity(t.db as never, id, people), candidates: Array<{ first: string; second: string; pull: number; fewest: number; draw: number }> = [];
  people.sort();
  for (let i = 0; i < people.length; i += 1) for (let j = i + 1; j < people.length; j += 1) {
    const first = people[i]!, second = people[j]!, pull = affinity.between(first, second);
    if (met.has(`${first}:${second}`) || pull < 0.3) continue;
    candidates.push({ first, second, pull, fewest: (count.get(first) ?? 0) + (count.get(second) ?? 0), draw: parseInt(createHash('sha256').update(`${id}:${before.length}:${first}:${second}`).digest('hex').slice(0, 8), 16) });
  }
  candidates.sort((a, b) => b.pull - a.pull || a.fewest - b.fewest || a.draw - b.draw);
  const taken = new Set<string>(), pairs: string[] = [];
  for (const pair of candidates) { if (taken.has(pair.first) || taken.has(pair.second)) continue; taken.add(pair.first); taken.add(pair.second); pairs.push(`${pair.first}:${pair.second}`); }
  return pairs.sort();
}

describe('a round', () => {
  const SHARED = ['당도계', '가마', '점자', '막차', '반죽', '암벽'];
  const NOW = new Date('2027-01-25T12:00:00+09:00');
  const schedule = (id: string, tour: string) => t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at, grouping_id) VALUES
    (${id}, '견학', '2027-01-25T14:00:00+09:00', '2027-01-25T17:00:00+09:00', ${tour}), (${id}, '첫 talk', '2027-01-26T10:00:00+09:00', '2027-01-26T11:00:00+09:00', NULL) RETURNING id`;

  it('with no team, bus or tour set up is exactly what it was, round after round, and keeps no chance', async () => {
    expect(MEETING_MIN_PULL).toBe(0.3);
    const { organizer, id, people } = await cohort(13);
    /* ties, uneven people, two who share nothing, and a schedule there to be read */
    for (const [n, one] of people.entries()) if (n < 12) for (const word of new Set([SHARED[n % 6]!, SHARED[(n * n) % 5]!, ...n % 3 ? [] : [SHARED[(n + 1) % 6]!]])) await place(one, id, `${word} 메모`);
    await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${id}, '첫 talk', now() + interval '2 hours', now() + interval '3 hours'), (${id}, '끝', now() + interval '2 days', now() + interval '3 days')`;
    let made = 0;
    for (let n = 0; n < 4; n += 1) {
      const had = await pairsOf(id), expected = await asItWas(id, people.slice(0, 12).map((one) => one.profileId));
      await said(send(organizer, 'POST', `/${id}/meetings`, {}), 201);
      const fresh = (await pairsOf(id)).filter((pair) => !had.includes(pair));
      expect(fresh).toEqual(expected);
      made += fresh.length;
    }
    expect(made).toBeGreaterThan(6);
    expect(await t.sql`SELECT 1 FROM cohort_meetings WHERE chance_moment_id IS NOT NULL OR chance_evening_at IS NOT NULL`).toHaveLength(0);
  });

  /** 0 shares one word with 1 and with 2; 0 and 1 are on the tour this afternoon. 3 and 4 share the same bus and nothing else. */
  async function five() {
    const made = await withList(5), [a, b, c, d, e] = made.people as [Person, Person, Person, Person, Person];
    const moments = await schedule(made.id, made.of('Kiln'));
    await place(a, made.id, '당도계 가마'); await place(b, made.id, '당도계'); await place(c, made.id, '가마'); await place(d, made.id, '점자'); await place(e, made.id, '막차');
    await said(pick(a, made.id, [made.of('Kiln')])); await said(pick(b, made.id, [made.of('Kiln')]));
    await said(pick(d, made.id, [made.of('Bus A')])); await said(pick(e, made.id, [made.of('Bus A')]));
    return { ...made, a, b, c, d, e, tour: moments[0]!.id as string };
  }

  it('with them, chooses the pair about to be in one place, keeps the chance as a reference, and tells nobody of it', async () => {
    const { id, a, b, c, d, organizer, tour } = await five();
    await place(d, id, '가마 당도계 비공개', false);
    await suggestMeetings(recording as never, id, NOW);
    expect(await pairsOf(id)).toEqual([pairOf(a, b)]);
    const [row] = await t.sql`SELECT * FROM cohort_meetings`;
    expect(row).toMatchObject({ chance_moment_id: tour, chance_evening_at: null });
    expect([...(await readMeetingChances(t.db as never, id, a.profileId)).values()]).toEqual([{ kind: 'tour', momentId: tour, at: new Date('2027-01-25T14:00:00+09:00') }]);
    expect((await readMeetingChances(t.db as never, id, c.profileId)).size).toBe(0);
    /* the next round: the pair that is left has the evening */
    await suggestMeetings(recording as never, id, NOW);
    expect(await pairsOf(id)).toEqual([pairOf(a, b), pairOf(a, c)].sort());
    expect([...(await readMeetingChances(t.db as never, id, c.profileId)).values()]).toEqual([{ kind: 'evening', momentId: null, at: new Date('2027-01-25T18:00:00+09:00') }]);
    /* every statement that reached a person's words reached them through their placement, by id and owner */
    const words = statements.map((one) => one.replace(/\s+/g, ' ')).filter((one) => /(FROM|JOIN) inspirations\b/.test(one));
    expect(words.length).toBeGreaterThan(0);
    for (const one of words) expect(one).toContain('FROM group_inspirations gi JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id');
    /* what is served has not a word of it */
    const { meetings } = await said<{ meetings: object[] }>(send(a, 'GET', `/${id}/meetings`));
    for (const meeting of meetings) expect(Object.keys(meeting).sort()).toEqual(['both', 'id', 'mine', 'suggestedAt', 'with']);
    for (const [who, path] of [[a, 'meetings'], [organizer, 'meeting-totals'], [organizer, 'roster'], [organizer, 'outcomes']] as const) expect(await (await send(who, 'GET', `/${id}/${path}`)).text()).not.toMatch(new RegExp(`chance|evening|grouping|Kiln|Bus|${tour}`, 'i'));
    const routes = join(import.meta.dirname, '.');
    for (const file of readdirSync(routes).filter((name) => name.endsWith('.ts') && !name.includes('.test.'))) expect(readFileSync(join(routes, file), 'utf8'), file).not.toContain('readMeetingChances');
  });

  it('a moment taken off the schedule is no chance, before the round or after it; nor one of them who left the tour', async () => {
    const { id, organizer, a, b, of, tour } = await five();
    const chance = async () => [...(await readMeetingChances(t.db as never, id, a.profileId)).values()][0];
    await suggestMeetings(t.db as never, id, NOW);
    expect(await chance()).toMatchObject({ momentId: tour });
    await said(pick(b, id, []));
    expect(await chance()).toBeNull();
    await said(pick(b, id, [of('Kiln')]));
    /* moved, and it is the new time */
    await t.sql`UPDATE group_moments SET starts_at = '2027-01-25T15:00:00+09:00' WHERE id = ${tour}`;
    expect(await chance()).toMatchObject({ at: new Date('2027-01-25T15:00:00+09:00') });
    const { moments } = await said<{ moments: Array<Record<string, unknown>> }>(send(organizer, 'GET', `/${id}/moments`));
    await said(send(organizer, 'PUT', `/${id}/moments`, { moments: moments.filter((one) => one.id !== tour).map(({ recording: _heard, ...one }) => one) }));
    expect(await chance()).toBeNull();
    await t.sql`DELETE FROM cohort_meetings`;
    await suggestMeetings(t.db as never, id, NOW);
    expect(await t.sql`SELECT chance_moment_id FROM cohort_meetings WHERE chance_moment_id = ${tour}`).toHaveLength(0);
  });

  it('a one-sided yes and a not now change nothing about the next round', async () => {
    const { id, people: all, of } = await withList(12), people = all.slice(0, 7);
    for (const [n, one] of all.slice(7).entries()) await place(one, id, ['새벽', '손글씨', '지도', '예산', '수영'][n]!);
    await schedule(id, of('Kiln'));
    for (const [n, one] of people.entries()) await place(one, id, `${SHARED[n % 3]} ${SHARED[3 + (n % 2)]}`);
    for (const one of people.slice(0, 4)) await said(pick(one, id, [of('Kiln')]));
    await suggestMeetings(t.db as never, id, NOW);
    expect(await pairsOf(id)).toHaveLength(3);
    const first = await pairsOf(id), [meeting] = await t.sql`SELECT id, first_profile_id, second_profile_id FROM cohort_meetings ORDER BY first_profile_id`;
    const next = async () => {
      statements.length = 0;
      await suggestMeetings(recording as never, id, NOW);
      const fresh = (await pairsOf(id)).filter((pair) => !first.includes(pair));
      const chances = await t.sql`SELECT first_profile_id, chance_moment_id, chance_evening_at FROM cohort_meetings ORDER BY 1, 2`;
      for (const pair of fresh) await t.sql`DELETE FROM cohort_meetings WHERE first_profile_id = ${pair.split(':')[0]!} AND second_profile_id = ${pair.split(':')[1]!}`;
      return JSON.stringify([fresh, chances]);
    };
    const silence = await next();
    const say = (who: string, answer: string) => t.sql`INSERT INTO cohort_meeting_answers (meeting_id, group_id, profile_id, answer) VALUES (${meeting!.id}, ${id}, ${who}, ${answer})
      ON CONFLICT (meeting_id, profile_id) DO UPDATE SET answer = excluded.answer`;
    for (const [one, two] of [['keep_talking', null], ['not_now', null], ['not_now', 'keep_talking'], ['not_now', 'not_now']] as const) {
      await say(meeting!.first_profile_id as string, one);
      if (two) await say(meeting!.second_profile_id as string, two);
      expect(await next(), `${one}, ${two}`).toBe(silence);
    }
    /* a round reads answers in one shape: did both say keep talking */
    const reads = statements.map((one) => one.replace(/\s+/g, ' ')).filter((one) => one.includes('cohort_meeting_answers'));
    expect(reads).toHaveLength(1);
    expect(reads[0]).toContain("(SELECT count(*) FROM cohort_meeting_answers a WHERE a.meeting_id = m.id AND a.answer = 'keep_talking') = 2");
    expect(reads[0]!.match(/cohort_meeting_answers/g)).toHaveLength(1);
  });
});
