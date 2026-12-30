/**
 * What stayed of a program, counted once (`lib/program-month-on.ts`), read through the
 * organizer's own door.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `requireAuth` only, by injecting the session, so the
 * organizer, a student and a stranger can each be asked, and the `WAKA_COHORTS` switch,
 * which is environment. The rows are written where the student's own door would have put
 * them (`brought-back.db.test.ts` proves that door). The database is real.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import { createCohortRoutes } from './cohorts.js';

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); }, 240_000);
afterAll(async () => { await t?.cleanup(); });
async function person() {
  seq += 1;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`month-${seq}@example.test`}) RETURNING id`;
  return (await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${`학생 ${seq}`}) RETURNING id`)[0]!.id as string;
}
const DAY = 86_400_000;
/** Students and what each pressed: `null` never opened WAKA, `''` was asked and pressed nothing. */
async function program(daysHome: number, students: Array<string | null>) {
  const owner = await person(), end = new Date(Date.now() - daysHome * DAY - DAY);
  const [group] = await t.sql`INSERT INTO groups (name, join_code, created_by_profile_id, kind, timezone) VALUES ('겨울', ${`MON${seq}`}, ${owner}, 'cohort', 'Asia/Seoul') RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group!.id}, ${owner}, 'owner')`;
  await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${group!.id}, '강연', ${new Date(end.getTime() - 3_600_000).toISOString()}, ${end.toISOString()})`;
  /* a talk taken off the schedule since does not hold the counts back */
  await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at, removed_at) VALUES (${group!.id}, '빠진 강연', now(), now() + interval '1 hour', now())`;
  const ids: string[] = [];
  for (const pressed of students) {
    const who = await person(); ids.push(who);
    await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group!.id}, ${who}, 'member')`;
    if (pressed === null) continue;
    await t.sql`INSERT INTO brought_back (group_id, profile_id, kind) VALUES (${group!.id}, ${who}, 'here')`;
    const [own] = await t.sql`INSERT INTO inspirations (profile_id, text, kind, source) VALUES (${who}, '차고 문을 열어 놓는 저녁', 'note', 'app') RETURNING id`;
    await t.sql`INSERT INTO brought_back (group_id, profile_id, inspiration_id, kind, answer, answered_at) VALUES (${group!.id}, ${who}, ${own!.id}, 'stayed', ${pressed || null}, ${pressed ? new Date().toISOString() : null})`;
  }
  const read = async (as: string, on = true) => {
    const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', { sessionId: as, account: { id: as, email: 'x@example.test' }, profile: { id: as, accountId: as, type: 'human', name: 'x', preferredLocale: 'ko-KR' } }); await next(); };
    const res = await new Hono<AuthEnv>().route('/g', createCohortRoutes({ getDatabase: () => t.db as never, authMiddleware: auth, available: () => on })).request(`/g/${group!.id}/month-on`);
    return { status: res.status, body: await res.json() as Record<string, unknown> };
  };
  return { groupId: group!.id as string, owner, ids, read };
}
const five = <T,>(value: T) => Array.from({ length: 5 }, () => value);

it('counts students once, beside how many never opened WAKA, and never again', async () => {
  const p = await program(61, [...five(null), ...five(''), ...five('did'), ...five('did'), ...five('still'), ...five('gone_quiet')]);
  const first = await p.read(p.owner);
  expect(first.body).toMatchObject({ state: 'counted', neverOpened: 5, asked: 25, answered: 20, did: 10, still: 5, quiet: 5 });
  await t.sql`UPDATE brought_back SET answer = 'gone_quiet' WHERE group_id = ${p.groupId} AND answer IS NOT NULL`;
  await t.sql`DELETE FROM group_members WHERE profile_id = ${p.ids[29]!}`;
  expect((await p.read(p.owner)).body).toEqual(first.body);
  for (const id of p.ids) expect(JSON.stringify(first.body)).not.toContain(id);
});
it('not while the question is still open, not for a small program, and what is small is never written down', async () => {
  const early = await program(40, five('did')); expect((await early.read(early.owner)).body).toEqual({ state: 'early' });
  const few = await program(61, ['did', 'still']); expect((await few.read(few.owner)).body).toEqual({ state: 'too_few' });
  const small = await program(61, [...five('did'), ...five('gone_quiet'), 'still', null]);
  expect((await small.read(small.owner)).body).toMatchObject({ state: 'counted', did: null, still: null, quiet: null, neverOpened: null });
  expect((await t.sql`SELECT counts FROM program_month_on WHERE group_id = ${small.groupId}`)[0]!.counts).toMatchObject({ still: null, neverOpened: null });
});
it('is the organizer\'s door only, and shut while programs are off', async () => {
  const p = await program(61, five('did'));
  expect((await p.read(p.ids[0]!)).status).toBe(404);
  expect((await p.read(await person())).status).toBe(404);
  expect((await p.read(p.owner, false)).status).toBe(404);
});

it('somebody in a second program that ended later did open WAKA, though it was marked there', async () => {
  const p = await program(61, [...five(null), ...five(null), ...five('did'), ...five('still')]), later = await program(30, []);
  for (const id of p.ids.slice(0, 5)) {
    await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${later.groupId}, ${id}, 'member')`;
    await t.sql`INSERT INTO brought_back (group_id, profile_id, kind, shown_at) VALUES (${later.groupId}, ${id}, 'here', now() - interval '20 days')`;
  }
  expect((await p.read(p.owner)).body).toMatchObject({ state: 'counted', neverOpened: 5, asked: 10 });
});
