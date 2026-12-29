/**
 * NO NUMBER ON THE ORGANIZER'S PAGE IS ABOUT SOMEBODY (review, 2026-12-29).
 * The page lists the cohort's names, and beside them said "2 suggested, 1
 * answered": with six students that is two people. The outcomes report held
 * such figures back already; the meetings, the week's readings and the
 * evenings did not.
 *
 *   - a cohort big enough reads the true numbers;
 *   - over many made-up cohorts, no figure served is about one to four people,
 *     and nor is what is left when any figure is taken from another it is part
 *     of, or from the number of students;
 *   - a round that made a few meetings says there were some, never how many.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * routes' `authMiddleware`, the flag through `available`. The database, the
 * routes and the counting are real; who met, saved and answered is written
 * straight into the tables, because it is the counting that is under test.
 */
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortRoutes } from './cohorts.js';

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); });

async function person(): Promise<string> {
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`totals-${++seq}@example.test`}) RETURNING id`;
  return (await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${`학생 ${seq}`}) RETURNING id`)[0]!.id as string;
}
async function cohort(size: number) {
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code) VALUES ('Winter', 'cohort', ${`TOTALS${++seq}`}) RETURNING id`;
  const id = group!.id as string, owner = await person(), students: string[] = [];
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${id}, ${owner}, 'owner')`;
  await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${id}, 'Talk', '2026-12-01T01:00:00Z', '2026-12-01T02:00:00Z')`;
  for (let n = 0; n < size; n += 1) { const one = await person(); students.push(one); await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${id}, ${one}, 'member')`; }
  const session = { sessionId: owner, account: { id: owner, email: 'owner@example.test' }, profile: { id: owner, accountId: owner, type: 'human', name: 'Organizer', preferredLocale: 'ko-KR' } } as AuthenticatedSession;
  const app = new Hono<AuthEnv>();
  app.route('/api/groups', createCohortRoutes({ getDatabase: () => t.db as never, available: () => true, mayOrganize: () => true,
    authMiddleware: (async (c: { set: (key: 'session', value: AuthenticatedSession) => void }, next: () => Promise<void>) => { c.set('session', session); await next(); }) as never }));
  const read = async (path: string, method = 'GET') => await (await app.request(`/api/groups/${id}/${path}`, { method, ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}) })).json() as Record<string, number | null>;
  return { id, students, read };
}
type Part = 'waiting' | 'answered' | 'mutual';
async function meet(groupId: string, a: string, b: string, part: Part) {
  const [first, second] = [a, b].sort();
  const [meeting] = await t.sql`INSERT INTO cohort_meetings (group_id, first_profile_id, second_profile_id) VALUES (${groupId}, ${first!}, ${second!}) ON CONFLICT DO NOTHING RETURNING id`;
  if (!meeting) return false;
  if (part !== 'waiting') await t.sql`INSERT INTO cohort_meeting_answers (meeting_id, group_id, profile_id, answer) VALUES (${meeting.id}, ${groupId}, ${first!}, 'keep_talking')`;
  if (part === 'mutual') await t.sql`INSERT INTO cohort_meeting_answers (meeting_id, group_id, profile_id, answer) VALUES (${meeting.id}, ${groupId}, ${second!}, 'keep_talking')`;
  return true;
}
const saves = async (who: string, count: number, read = true) => { for (let n = 0; n < count; n += 1) {
  const [save] = await t.sql`INSERT INTO inspirations (profile_id, text, created_at) VALUES (${who}, ${`inspiration ${n}`}, '2026-12-01T01:30:00Z') RETURNING id`;
  if (!read && n === 0) await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url) VALUES (${who}, ${save!.id}, 'image', 'https://example.test/p')`;
} };
const reading = (groupId: string, who: string, verdict: string | null, novelty: string | null) =>
  t.sql`INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read, verdict, novelty) VALUES (${groupId}, ${who}, 'a line', '{}', 8, ${verdict}, ${novelty})`;
const evening = (groupId: string, who: string, day: number, body: string | null, verdict: string | null) =>
  t.sql`INSERT INTO tonight_lines (group_id, profile_id, evening, body, inspiration_ids, trace, verdict) VALUES (${groupId}, ${who}, ${`2026-12-0${day}`}, ${body}, '{}', '{}', ${verdict})`;

it('a cohort big enough reads the true numbers', async () => {
  const c = await cohort(26), s = c.students;
  /* six people in each part of the meetings, eight in none */
  for (const [at, part] of [[0, 'mutual'], [6, 'answered'], [12, 'waiting']] as const) for (let n = 0; n < 6; n += 2) await meet(c.id, s[at + n]!, s[at + n + 1]!, part);
  expect(await c.read('meeting-totals')).toEqual({ suggested: 9, answered: 6, mutual: 3, people: 18 });
  for (const [n, who] of s.entries()) if (n < 20) await saves(who, 8, n >= 5);
  for (const [n, who] of s.entries()) if (n < 15) await reading(c.id, who, n < 5 ? 'true' : n < 10 ? 'partly' : 'not_true', n < 5 ? 'knew' : n < 10 ? 'new' : null);
  for (const [n, who] of s.entries()) if (n < 20) await evening(c.id, who, 1, n < 15 ? 'a line' : null, n < 5 ? 'true' : n < 10 ? 'partly' : n < 15 ? 'not_true' : null);
  expect(await c.read('reading-totals')).toEqual({ minSaves: 8, students: 26, days: 1, saves: 160, readSaves: 155, keepers: 20, read: 15, answered: 15, true: 5, partly: 5, notTrue: 5, knew: 5, new: 5,
    eveningsRead: 20, eveningsSaid: 15, eveningsTrue: 5, eveningsPartly: 5, eveningsNotTrue: 5 });
});

it('one person in a part holds back every figure it could be worked out from', async () => {
  const c = await cohort(26), s = c.students;
  for (let n = 0; n < 12; n += 2) await meet(c.id, s[n]!, s[n + 1]!, 'answered');
  await meet(c.id, s[12]!, s[13]!, 'waiting');
  expect(await c.read('meeting-totals')).toEqual({ suggested: 7, answered: null, mutual: null, people: 14 });
  for (const who of s) await evening(c.id, who, 1, 'a line', who === s[0] ? 'not_true' : 'true');
  expect(await c.read('reading-totals')).toMatchObject({ eveningsRead: 26, eveningsSaid: 26, eveningsTrue: null, eveningsPartly: null, eveningsNotTrue: null });
  /* nine answered their week's reading and one said partly: true, partly and not true are held, the ones before them are not */
  for (const [n, who] of s.entries()) if (n < 10) { await saves(who, 8); await reading(c.id, who, n ? 'true' : 'partly', n ? 'new' : null); }
  expect(await c.read('reading-totals')).toMatchObject({ saves: 80, readSaves: 80, keepers: 10, read: 10, answered: 10, true: null, partly: null, notTrue: null, knew: null, new: null });
  /* many evenings of two people are two people */
  const small = await cohort(12);
  for (const who of small.students.slice(0, 2)) for (const day of [1, 2, 3, 4]) await evening(small.id, who, day, 'a line', null);
  await saves(small.students[0]!, 9);
  expect(await small.read('reading-totals')).toMatchObject({ students: 12, saves: null, readSaves: null, keepers: null, read: null, answered: null, eveningsRead: null, eveningsSaid: null, eveningsTrue: null });
});

it('over many cohorts, no figure and no difference between two is about one to four people', async () => {
  let turn = 7; const pick = (below: number) => { turn = (turn * 1103515245 + 12345) % 2147483648; return Math.floor((turn / 2147483648) * below); };
  const few = (n: number) => n > 0 && n < 5;
  let shown = 0, held = 0;
  for (let round = 0; round < 24; round += 1) {
    await t.truncateAll();
    const c = await cohort(6 + pick(20)), s = c.students, lean = pick(4);
    const parts: Record<Part, Set<string>> = { waiting: new Set(), answered: new Set(), mutual: new Set() };
    for (let n = 0; n < 3 + pick(18); n += 1) {
      const a = s[pick(s.length)]!, b = s[pick(s.length)]!, part = (['waiting', 'answered', 'mutual'] as const)[lean === 3 ? pick(3) : pick(12) ? lean : pick(3)]!;
      if (a !== b && await meet(c.id, a, b, part)) { parts[part].add(a); parts[part].add(b); }
    }
    const verdicts: Record<string, Set<string>> = {}, everyone = new Set<string>();
    for (const who of s) if (pick(10) > 1) for (let day = 1; day <= 1 + pick(3); day += 1) {
      const what = ['silent', 'none', 'true', 'partly', 'not_true'][pick(12) ? 2 + pick(lean + 1) % 3 : pick(5)]!;
      (verdicts[what] ??= new Set()).add(who); everyone.add(who);
      await evening(c.id, who, day, what === 'silent' ? null : 'a line', what === 'silent' || what === 'none' ? null : what);
    }
    const m = await c.read('meeting-totals'), e = await c.read('reading-totals');
    const size = (...sets: Array<Set<string> | undefined>) => new Set(sets.flatMap((set) => [...(set ?? [])])).size;
    const fits = (figure: number | null | undefined, ...behind: number[]) => { if (figure === null) { held += 1; return; } shown += 1; for (const n of behind) expect(few(n), JSON.stringify({ m, e, behind })).toBe(false); };
    const met = size(parts.waiting, parts.answered, parts.mutual);
    fits(m.people, met, s.length - met); fits(m.suggested, met, s.length - met);
    fits(m.answered, size(parts.answered, parts.mutual), parts.waiting.size);
    fits(m.mutual, parts.mutual.size, parts.answered.size, parts.waiting.size);
    fits(e.eveningsRead, everyone.size, s.length - everyone.size);
    fits(e.eveningsSaid, size(verdicts.silent), size(verdicts.none, verdicts.true, verdicts.partly, verdicts.not_true));
    fits(e.eveningsTrue, ...['silent', 'none', 'true', 'partly', 'not_true'].map((what) => size(verdicts[what])));
    expect([e.eveningsTrue, e.eveningsPartly, e.eveningsNotTrue].filter((one) => one === null).length % 3).toBe(0);
  }
  /* it is not true for want of anything shown, or of anything held */
  expect(shown).toBeGreaterThan(20); expect(held).toBeGreaterThan(20);
/* twenty-four cohorts made one after another: fifteen seconds on a quiet machine */
}, 90_000);

it('a round that left only a few people out says there were some, never how many', async () => {
  /* Four pairs of nine: "four" beside a list of nine names says that one was matched with nobody. */
  const words = ['당도계 sugar meter 수확량', '등대지기 lighthouse 교대표', '활판 letterpress 조판', '매듭 knotwork 도감', '이끼 terrarium 습도', '종소리 carillon 악보'];
  const round = async (pairs: number, more: number) => {
    const c = await cohort(pairs * 2 + more);
    for (const [at, who] of c.students.slice(0, pairs * 2).entries()) { const [save] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${who}, ${words[at >> 1]!}) RETURNING id`; await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES (${c.id}, ${save!.id}, ${who})`; }
    const told = await c.read('meetings', 'POST'), [made] = await t.sql`SELECT count(*)::int AS n FROM cohort_meetings WHERE group_id = ${c.id}`;
    expect(made!.n).toBe(pairs);
    return told;
  };
  expect(await round(4, 1)).toEqual({ suggested: null, totals: { suggested: null, answered: null, mutual: null, people: null } });
  /* nobody left out, or five of them, points at no one */
  expect(await round(4, 0)).toMatchObject({ suggested: 4, totals: { suggested: 4, people: 8 } });
  expect(await round(4, 5)).toMatchObject({ suggested: 4, totals: { suggested: 4, people: 8 } });
});

it('a round that made a few meetings says there were some, never how many', async () => {
  const c = await cohort(12), [a, b] = c.students as [string, string];
  for (const who of [a, b]) { const [save] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${who}, '당도계 sugar meter 수확량') RETURNING id`; await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES (${c.id}, ${save!.id}, ${who})`; }
  expect(await c.read('meetings', 'POST')).toEqual({ suggested: null, totals: { suggested: null, answered: null, mutual: null, people: null } });
  expect(await c.read('meetings', 'POST')).toMatchObject({ suggested: 0 });
});
