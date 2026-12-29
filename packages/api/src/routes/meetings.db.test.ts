/**
 * MEETINGS DURING THE WEEK (goal `the-week-comes-home`, Phase 9).
 *
 * Six students keep saves in the cohort: two pairs share rare words, two
 * keep only what the whole hall kept. The organizer asks for a round: each
 * rare pair is suggested to each other, by name, and nobody is suggested to
 * a person they share nothing rare with. After meeting, each presses keep
 * talking or not now, and it is PRIVATE: the other person's view after a not
 * now, and after a one-sided keep talking, is byte for byte the view with no
 * answer at all; every statement that reads another person's answer returns
 * only whether BOTH said keep talking. The organizer sees totals only. A
 * mutual keep talking pulls two people into one pod; a not now cannot show
 * through a pod. Leaving or erasing removes the meeting and both answers.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * routes' `authMiddleware` dependency, the flag through `available` and the
 * organizer allow-list through `mayOrganize`, because they are environment,
 * not behaviour. The database, the routes, the suggestions and erasure are
 * real; the database is wrapped only to RECORD each statement, so the test
 * can hold the SQL that reads answers to its shape. Names and words mix
 * Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { PgDialect } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import { eraseAccount } from '../lib/account-erasure.js';
import { countMeetings } from '../lib/meetings.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';

const statements: string[] = [];
const dialect = new PgDialect();
let recording: unknown;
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
  const deps = { getDatabase: () => recording as never, authMiddleware: auth, available: () => flagOn, mayOrganize: (email: string) => email === ORGANIZER };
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

const get = (path: string, person: Person) => appFor(person).request(path);

beforeAll(async () => {
  t = await createTestDatabase();
  recording = new Proxy(t.db as object, {
    get(target, key, receiver) {
      if (key !== 'execute') return Reflect.get(target, key, receiver);
      return (query: Parameters<PgDialect['sqlToQuery']>[0]) => {
        statements.push(dialect.sqlToQuery(query).sql);
        return (target as { execute: (q: unknown) => unknown }).execute(query);
      };
    },
  });
});
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); flagOn = true; statements.length = 0; });

/** Each parenthesised subquery that names `table`, with a following ` = 2` if any. */
function subqueriesOn(statement: string, table: string): string[] {
  const found: string[] = [];
  let at = statement.indexOf(table);
  while (at >= 0) {
    let depth = 0; let open = at;
    for (; open >= 0; open -= 1) { const ch = statement[open]; if (ch === ')') depth += 1; else if (ch === '(') { if (depth === 0) break; depth -= 1; } }
    depth = 0; let close = open;
    for (; close < statement.length; close += 1) { const ch = statement[close]; if (ch === '(') depth += 1; else if (ch === ')') { depth -= 1; if (depth === 0) break; } }
    const tail = statement.slice(close + 1).match(/^ = 2/)?.[0] ?? '';
    found.push(statement.slice(open, close + 1) + tail);
    at = statement.indexOf(table, at + table.length);
  }
  return found;
}

type Meeting = { id: string; with: { profileId: string; name: string }; mine: string | null; both: boolean };
async function meetings(person: Person, cohortId: string) {
  const res = await get(`/api/groups/${cohortId}/meetings`, person);
  expect(res.status).toBe(200);
  return (await res.json() as { meetings: Meeting[] }).meetings;
}
async function answer(person: Person, cohortId: string, meetingId: string, value: 'keep_talking' | 'not_now') {
  return appFor(person).request(`/api/groups/${cohortId}/meetings/${meetingId}/answer`, put({ answer: value }));
}

/** Six students: 지민 and Ben share 당도계 / sugar meter; 서연 and Chloe share 가마 / kiln; two keep only the hall's words. */
async function six() {
  const { organizer, cohort, momentId } = await setUp();
  const names = ['지민 Jimin', 'Ben 벤', '서연', 'Chloe 클로이', '도윤', 'Eve 이브'];
  const people: Person[] = [];
  for (const name of names) { const p = await seedPerson(name); expect((await join(p, cohort.joinCode)).status).toBe(200); people.push(p); }
  const words = [
    '첫 talk 메모: 당도계 sugar meter 로 수확량 forecast',
    'Founders talk — 당도계 sugar meter for every field',
    '첫 talk 메모: 가마 kiln 배출량 gauge',
    'Founders talk — 가마 kiln retrofit, 배출량',
    '첫 talk 메모: Founders',
    'Founders talk 메모',
  ];
  for (const [i, person] of people.entries()) {
    const id = await save(person, words[i]!);
    expect((await appFor(person).request(`/api/inspirations/${id}/groups/${cohort.id}`, put({ momentId }))).status).toBe(200);
  }
  /* the same rare words, kept PRIVATELY by 도윤: never a reason to suggest */
  await save(people[4]!, '당도계 sugar meter 가마 kiln 비공개 private');
  return { organizer, cohort, people };
}

it('a round suggests the rare pairs to each other, by name, and nobody to a person they share nothing rare with', async () => {
  const { organizer, cohort, people } = await six();
  const [jimin, ben, seoyeon, chloe, doyun, eve] = people as [Person, Person, Person, Person, Person, Person];
  expect((await get(`/api/groups/${cohort.id}/meetings`, jimin)).status).toBe(200);
  expect((await appFor(jimin).request(`/api/groups/${cohort.id}/meetings`, json({}))).status).toBe(404);
  const round = await appFor(organizer).request(`/api/groups/${cohort.id}/meetings`, json({}));
  expect(round.status).toBe(201);
  /* two meetings of four people: the organizer is told there were some, and the page has no number that is about four faces */
  expect(await round.json()).toEqual({ suggested: null, totals: { suggested: null, answered: null, mutual: null, people: null } });
  expect(await countMeetings(t.db as never, cohort.id)).toMatchObject({ suggested: 2, answered: 0, mutual: 0, people: 4 });
  expect((await meetings(jimin, cohort.id)).map((m) => m.with.name)).toEqual(['Ben 벤']);
  expect((await meetings(ben, cohort.id)).map((m) => m.with.name)).toEqual(['지민 Jimin']);
  expect((await meetings(seoyeon, cohort.id)).map((m) => m.with.name)).toEqual(['Chloe 클로이']);
  expect((await meetings(chloe, cohort.id)).map((m) => m.with.name)).toEqual(['서연']);
  /* 도윤 kept the rare words only privately; 도윤 and Eve share only the hall's words */
  expect(await meetings(doyun, cohort.id)).toEqual([]);
  expect(await meetings(eve, cohort.id)).toEqual([]);
  /* names only: no words, no saves, no score in what a student reads */
  const raw = await (await get(`/api/groups/${cohort.id}/meetings`, jimin)).text();
  for (const word of ['당도계', 'sugar', 'forecast', 'score', 'pull', 'text']) expect(raw).not.toContain(word);
  /* a second round never repeats a pair */
  const again = await (await appFor(organizer).request(`/api/groups/${cohort.id}/meetings`, json({}))).json() as { suggested: number };
  expect(again.suggested).toBe(0);
});

it('a not now, and a one-sided keep talking, look to the other person exactly like no answer at all', async () => {
  const { organizer, cohort, people } = await six();
  const [jimin, ben] = people as [Person, Person];
  await appFor(organizer).request(`/api/groups/${cohort.id}/meetings`, json({}));
  const [meeting] = await meetings(jimin, cohort.id);
  const silence = await (await get(`/api/groups/${cohort.id}/meetings`, ben)).text();

  expect((await answer(jimin, cohort.id, meeting!.id, 'not_now')).status).toBe(200);
  expect(await (await get(`/api/groups/${cohort.id}/meetings`, ben)).text()).toBe(silence);
  expect((await meetings(jimin, cohort.id))[0]!.mine).toBe('not_now');

  expect((await answer(jimin, cohort.id, meeting!.id, 'keep_talking')).status).toBe(200);
  expect(await (await get(`/api/groups/${cohort.id}/meetings`, ben)).text()).toBe(silence);

  /* it is counted as answered; the organizer of a cohort this small is told no number (organizer-totals.db.test) */
  expect(await countMeetings(t.db as never, cohort.id)).toMatchObject({ suggested: 2, answered: 1, mutual: 0, people: 4 });
  expect(await (await get(`/api/groups/${cohort.id}/meeting-totals`, organizer)).json()).toEqual({ suggested: null, answered: null, mutual: null, people: null });
  expect((await get(`/api/groups/${cohort.id}/meeting-totals`, jimin)).status).toBe(404);

  /* Ben says not now to a one-sided yes: Jimin still sees only their own press */
  expect((await answer(ben, cohort.id, meeting!.id, 'not_now')).status).toBe(200);
  const jiminView = await meetings(jimin, cohort.id);
  expect(jiminView[0]).toMatchObject({ mine: 'keep_talking', both: false });

  /* both keep talking: now, and only now, each sees it */
  expect((await answer(ben, cohort.id, meeting!.id, 'keep_talking')).status).toBe(200);
  expect((await meetings(jimin, cohort.id))[0]!.both).toBe(true);
  expect((await meetings(ben, cohort.id))[0]!.both).toBe(true);
  expect(await countMeetings(t.db as never, cohort.id)).toMatchObject({ suggested: 2, answered: 1, mutual: 1, people: 4 });
  expect(await (await get(`/api/groups/${cohort.id}/meeting-totals`, organizer)).json()).toEqual({ suggested: null, answered: null, mutual: null, people: null });
});

/* Review, 2026-12-29: a yes taken back after both had said it showed the
   other one that it was taken back. Before that point an answer changes freely. */
it('once both said keep talking it stands: a later not now is taken, changes nothing, and shows nobody anything', async () => {
  const { organizer, cohort, people } = await six();
  const [jimin, ben, seoyeon] = people as [Person, Person, Person];
  await appFor(organizer).request(`/api/groups/${cohort.id}/meetings`, json({}));
  const [meeting] = await meetings(jimin, cohort.id);
  const text = async (who: Person) => (await get(`/api/groups/${cohort.id}/meetings`, who)).text();
  await answer(jimin, cohort.id, meeting!.id, 'keep_talking');
  await answer(ben, cohort.id, meeting!.id, 'keep_talking');
  const [seen, own] = [await text(ben), await text(jimin)];
  const late = await answer(jimin, cohort.id, meeting!.id, 'not_now');
  /* landed, so a press kept on a phone is done with, and what comes back is what is true */
  expect(late.status).toBe(200);
  expect(await late.text()).toBe(own);
  expect(await text(ben)).toBe(seen);
  expect((await meetings(ben, cohort.id))[0]).toMatchObject({ mine: 'keep_talking', both: true });
  /* somebody else's meeting is still a 404, not a quiet yes */
  expect((await answer(seoyeon, cohort.id, meeting!.id, 'not_now')).status).toBe(404);
});

it('a not now pressed while the other one\'s yes is being written waits for it, and is then too late', async () => {
  const { organizer, cohort, people } = await six();
  const [jimin, ben] = people as [Person, Person];
  await appFor(organizer).request(`/api/groups/${cohort.id}/meetings`, json({}));
  const [meeting] = await meetings(jimin, cohort.id);
  await answer(jimin, cohort.id, meeting!.id, 'keep_talking');
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  const elsewhere = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} });
  try {
    let late: Promise<Response> | undefined;
    await elsewhere.begin(async (sql) => {
      await sql`SELECT 1 FROM cohort_meetings WHERE id = ${meeting!.id} FOR UPDATE`;
      late = Promise.resolve(answer(jimin, cohort.id, meeting!.id, 'not_now'));
      await new Promise((resolve) => setTimeout(resolve, 300));
      await sql`INSERT INTO cohort_meeting_answers (meeting_id, group_id, profile_id, answer) VALUES (${meeting!.id}, ${cohort.id}, ${ben.profileId}, 'keep_talking')`;
    });
    expect((await late!).status).toBe(200);
  } finally { await elsewhere.end(); }
  for (const who of [jimin, ben]) expect((await meetings(who, cohort.id))[0]).toMatchObject({ mine: 'keep_talking', both: true });
});

it('every statement that reads an answer reads my own, or only whether both said keep talking', async () => {
  const { organizer, cohort, people } = await six();
  const [jimin, ben] = people as [Person, Person];
  await appFor(organizer).request(`/api/groups/${cohort.id}/meetings`, json({}));
  const [meeting] = await meetings(jimin, cohort.id);
  await answer(jimin, cohort.id, meeting!.id, 'not_now');
  statements.length = 0;
  await meetings(ben, cohort.id);
  await get(`/api/groups/${cohort.id}/meeting-totals`, organizer);
  await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}));
  const reads = statements.map((s) => s.replace(/\s+/g, ' ')).filter((s) => /cohort_meeting_answers/.test(s));
  expect(reads.length).toBeGreaterThan(0);
  let subqueries = 0;
  for (const statement of reads) {
    /* each subquery on answers is either pinned to one profile (the asker's own)
       or a count of keep_talking compared to 2, or a bare EXISTS (the meeting happened) */
    for (const sub of subqueriesOn(statement, 'cohort_meeting_answers')) {
      const own = /a\.profile_id = \$\d+/.test(sub);
      const both = /^\(SELECT count\(\*\) FROM cohort_meeting_answers a WHERE a\.meeting_id = m\.id AND a\.answer = 'keep_talking'\) = 2$/.test(sub);
      const happened = /^\(SELECT 1 FROM cohort_meeting_answers a WHERE a\.meeting_id = m\.id\)$/.test(sub);
      expect(own || both || happened, sub).toBe(true);
      subqueries += 1;
    }
    expect(statement).not.toMatch(/SELECT [^()]*a\.answer[^()]*FROM cohort_meeting_answers a WHERE a\.meeting_id = m\.id(?! AND a\.profile_id)/);
  }
  /* every read of answers went through one of the three shapes: none slipped past the pattern */
  expect(subqueries).toBe(reads.reduce((n, s) => n + (s.match(/cohort_meeting_answers/g) ?? []).length, 0));
});

it('a mutual keep talking pulls two people into one pod; a not now changes nothing', async () => {
  const { organizer, cohort, people } = await six();
  const [jimin, ben, seoyeon, chloe, doyun, eve] = people as [Person, Person, Person, Person, Person, Person];
  await appFor(organizer).request(`/api/groups/${cohort.id}/meetings`, json({}));
  for (const p of people) expect((await appFor(p).request(`/api/groups/${cohort.id}/pod-yes`, put({ city: null }))).status).toBe(200);
  /* four more saying yes, so the six make more than one pod */
  const more: Person[] = [];
  for (const name of ['하나', 'Ian', '준', 'Kai']) { const p = await seedPerson(name); await join(p, cohort.joinCode); await appFor(p).request(`/api/groups/${cohort.id}/pod-yes`, put({ city: null })); more.push(p); }
  const podOf = async () => {
    const res = await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}));
    const body = await res.json() as { proposals: Array<{ members: Array<{ profileId: string }> }> };
    return (id: string) => body.proposals.findIndex((p) => p.members.some((m) => m.profileId === id));
  };
  const [jb] = await meetings(jimin, cohort.id);
  const [sc] = await meetings(seoyeon, cohort.id);
  /* not now from one side: the proposals are exactly what no answer gives */
  const silent = await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).text();
  await answer(seoyeon, cohort.id, sc!.id, 'not_now');
  await answer(chloe, cohort.id, sc!.id, 'keep_talking');
  const after = await (await appFor(organizer).request(`/api/groups/${cohort.id}/pod-proposals`, json({}))).text();
  const groupsOf = (raw: string) => (JSON.parse(raw) as { proposals: Array<{ members: Array<{ profileId: string }> }> }).proposals
    .map((p) => p.members.map((m) => m.profileId).sort().join(',')).sort();
  expect(groupsOf(after)).toEqual(groupsOf(silent));
  /* both keep talking: one pod */
  await answer(jimin, cohort.id, jb!.id, 'keep_talking');
  await answer(ben, cohort.id, jb!.id, 'keep_talking');
  const pod = await podOf();
  expect(pod(jimin.profileId)).toBeGreaterThanOrEqual(0);
  expect(pod(jimin.profileId)).toBe(pod(ben.profileId));
  void doyun; void eve; void more;
});

it('leaving the cohort, or erasing the account, removes the meeting and both answers', async () => {
  const { organizer, cohort, people } = await six();
  const [jimin, ben, seoyeon, chloe] = people as [Person, Person, Person, Person];
  await appFor(organizer).request(`/api/groups/${cohort.id}/meetings`, json({}));
  const [jb] = await meetings(jimin, cohort.id);
  const [sc] = await meetings(seoyeon, cohort.id);
  await answer(jimin, cohort.id, jb!.id, 'keep_talking'); await answer(ben, cohort.id, jb!.id, 'not_now');
  await answer(seoyeon, cohort.id, sc!.id, 'keep_talking');
  expect((await appFor(ben).request(`/api/groups/${cohort.id}/leave`, json({}))).status).toBe(200);
  expect(await meetings(jimin, cohort.id)).toEqual([]);
  await eraseAccount(chloe.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });
  expect(await meetings(seoyeon, cohort.id)).toEqual([]);
  const [left] = await t.sql`SELECT (SELECT count(*) FROM cohort_meetings)::int AS meetings, (SELECT count(*) FROM cohort_meeting_answers)::int AS answers`;
  expect(left).toEqual({ meetings: 0, answers: 0 });
});

it('is behind the flag, and an answer to someone else\'s meeting is a 404', async () => {
  const { organizer, cohort, people } = await six();
  const [jimin, , seoyeon] = people as [Person, Person, Person];
  await appFor(organizer).request(`/api/groups/${cohort.id}/meetings`, json({}));
  const [jb] = await meetings(jimin, cohort.id);
  expect((await answer(seoyeon, cohort.id, jb!.id, 'keep_talking')).status).toBe(404);
  expect((await appFor(jimin).request(`/api/groups/${cohort.id}/meetings/${jb!.id}/answer`, put({ answer: 'maybe' }))).status).toBe(400);
  flagOn = false;
  expect((await get(`/api/groups/${cohort.id}/meetings`, jimin)).status).toBe(404);
  expect((await answer(jimin, cohort.id, jb!.id, 'keep_talking')).status).toBe(404);
});
