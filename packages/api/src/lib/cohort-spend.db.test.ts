/**
 * A COHORT'S MONTHLY MODEL CEILING (goal `the-week-comes-home`, task H2).
 *
 * A save is never refused for budget: at the ceiling the save is kept and
 * answered 201, and only its model work waits. One account's ceiling holds
 * that account; the cohort's holds everyone in it, and nobody outside it.
 * Money spent stays counted when a member erases their account, with nobody's
 * id on it. With the flag off nothing is held and nothing is written.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `./db.js` binds the queue to a
 * disposable Postgres. The session is set by a one-line middleware. The
 * job's processor is a stand-in that reports a price through the real usage
 * recorder, so no provider is called; the save route, the queue, the ledger
 * and the ceilings are real. `process.stdout.write` is watched to read the
 * alerts, which are lines on it.
 */
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('./db.js', () => ({ getDb: () => state.db }));
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { chargeCohortSpend, cohortSpendStep, spendMonth } from './cohort-spend.js';
import type { AuthEnv } from './middleware.js';
import { COHORT_MODEL_CEILING_USD, COHORT_SPEND_RECHECK_MS } from './model-budget.js';
import { UNPRICED_REQUEST_MICROS } from './model-spend-meter.js';
import { recordModelUsage } from './model-usage.js';
import { drainBackgroundJobs } from './queue.js';

let t: TestDatabase;
let lines: string[] = [];
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db; });
beforeEach(async () => {
  await t.truncateAll();
  vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
  vi.stubEnv('WAKA_COHORTS', '1');
  vi.stubEnv('WAKA_STAGE', 'production');
  lines = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((line) => { lines.push(String(line)); return true; });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
afterAll(async () => { await t?.cleanup(); });

const micros = (usd: number) => usd * 1_000_000;
const alerts = () => lines.flatMap((line) => { try { const said = JSON.parse(line); return said.event === 'operational_fault' ? [said.code] : []; } catch { return []; } });

let seq = 0;
async function person(name: string) {
  seq += 1;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`spend-${seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${name}) RETURNING id`;
  return { accountId: account!.id as string, profileId: profile!.id as string };
}
type Person = Awaited<ReturnType<typeof person>>;

async function cohort(...members: Person[]) {
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code) VALUES ('SNUTI 2027 서울', 'cohort', ${`code-${seq}`}) RETURNING id`;
  for (const member of members) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${member.profileId})`;
  return group!.id as string;
}
const spend = (groupId: string, accountId: string, usd: number, month = spendMonth(new Date())) =>
  t.sql`INSERT INTO cohort_model_spend (group_id, account_id, month, micros) VALUES (${groupId}, ${accountId}, ${month}, ${micros(usd)})`;

async function keep(who: Person, text: string) {
  const app = new Hono<AuthEnv>().route('/', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
    c.set('session', { sessionId: 's', account: { id: who.accountId, email: 'x@example.test' },
      profile: { id: who.profileId, accountId: who.accountId, type: 'human', name: 'x', preferredLocale: 'ko-KR' } } as never);
    await next();
  } }));
  return app.request('/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
}
const ran: string[] = [];
/** Runs what is due, each job costing `usd` as the provider reports it. */
async function drain(usd: number | null = null) {
  ran.length = 0;
  return drainBackgroundJobs({ limit: 20, now: new Date(Date.now() + 60_000), processor: async (job) => {
    ran.push(job.profileId);
    if (usd !== null) recordModelUsage('openrouter', 'signal extraction', { usage: { cost: usd } }, 1, 'received');
  } });
}

it('at the account ceiling the save is kept; only its model work waits, and a classmate\'s runs', async () => {
  const jimin = await person('지민'), ben = await person('Ben');
  const group = await cohort(jimin, ben);
  await spend(group, jimin.accountId, COHORT_MODEL_CEILING_USD.account);
  expect((await keep(jimin, '작은 팀이 농부를 돕는 이야기')).status).toBe(201);
  expect((await keep(ben, 'a small team helping farmers')).status).toBe(201);
  expect((await t.sql`SELECT text FROM inspirations WHERE profile_id = ${jimin.profileId}`).map((row) => row.text)).toEqual(['작은 팀이 농부를 돕는 이야기']);

  const started = Date.now();
  const result = await drain();
  expect(result.deferred).toBeGreaterThan(0);
  expect(new Set(ran)).toEqual(new Set([ben.profileId]));
  const waiting = await t.sql`SELECT status::text, attempts, last_error, run_after FROM background_jobs WHERE profile_id = ${jimin.profileId}`;
  expect(waiting.length).toBeGreaterThan(0);
  for (const job of waiting) {
    expect([job.status, job.attempts, job.last_error]).toEqual(['pending', 0, null]);
    expect(new Date(job.run_after as string).getTime()).toBeGreaterThanOrEqual(started + COHORT_SPEND_RECHECK_MS);
  }
});

it('at the cohort ceiling everyone in it waits, nobody outside it does, and every save is still kept', async () => {
  const members = await Promise.all(['가', '나', '다'].map((name) => person(name)));
  const outside = await person('Outside');
  const group = await cohort(...members);
  await spend(group, members[0]!.accountId, COHORT_MODEL_CEILING_USD.cohort);
  for (const who of [...members, outside]) expect((await keep(who, 'kept at the ceiling')).status).toBe(201);
  await drain();
  expect(new Set(ran)).toEqual(new Set([outside.profileId]));
  expect((await t.sql`SELECT count(*)::int AS n FROM inspirations`)[0]!.n).toBe(4);
});

it('last month\'s spend holds nothing back this month', async () => {
  const jimin = await person('지민');
  const group = await cohort(jimin);
  await spend(group, jimin.accountId, COHORT_MODEL_CEILING_USD.cohort, '2026-01-01');
  await keep(jimin, 'a new month');
  await drain();
  expect(ran.length).toBeGreaterThan(0);
});

it('charges what the provider reported to the cohort\'s month; a price it did not report is not free', async () => {
  const jimin = await person('지민'), outside = await person('Outside');
  await cohort(jimin);
  await keep(jimin, 'one'); await keep(outside, 'two');
  await drain(0.002);
  const jobs = ran.filter((id) => id === jimin.profileId).length;
  const rows = await t.sql`SELECT account_id, micros::int AS micros FROM cohort_model_spend`;
  expect(rows).toEqual([{ account_id: jimin.accountId, micros: jobs * 2_000 }]);

  await keep(jimin, 'three');
  await drainBackgroundJobs({ limit: 20, now: new Date(Date.now() + 60_000), processor: async () => { recordModelUsage('gemini', 'image description', null, 1, 'unknown'); throw new Error('the job failed after it spent'); } });
  const [after] = await t.sql`SELECT micros::int AS micros FROM cohort_model_spend`;
  expect(after!.micros).toBeGreaterThanOrEqual(jobs * 2_000 + UNPRICED_REQUEST_MICROS);
});

it('says once when the cohort passes half, and once at four fifths; charges at the same moment do not say it twice', async () => {
  const members = await Promise.all(['가', '나', '다', '라'].map((name) => person(name)));
  await cohort(...members);
  const now = new Date();
  const tenth = micros(COHORT_MODEL_CEILING_USD.cohort) / 10;
  await Promise.all(members.map((who) => chargeCohortSpend(t.db as never, who.profileId, tenth, now)));
  expect(alerts()).toEqual([]);
  await Promise.all(members.map((who) => chargeCohortSpend(t.db as never, who.profileId, tenth, now)));
  expect(alerts().sort()).toEqual(['cohort_spend_half', 'cohort_spend_most']);
  await chargeCohortSpend(t.db as never, members[0]!.profileId, tenth, now);
  expect(alerts()).toHaveLength(2);
  for (const who of members) expect(lines.join('')).not.toContain(who.accountId);
});

it('tells the organizer how far the month is, as a step: nothing under half, and nobody else\'s program', async () => {
  const jimin = await person('지민'), other = await person('Outside');
  const group = await cohort(jimin); seq += 1; const another = await cohort(other), now = new Date();
  const steps: unknown[] = [];
  for (const share of [0.49, 0.02, 0.3, 0.2]) {
    await chargeCohortSpend(t.db as never, jimin.profileId, Math.round(micros(COHORT_MODEL_CEILING_USD.cohort) * share), now);
    steps.push(await cohortSpendStep(t.db as never, group, now));
  }
  expect(steps).toEqual([null, 'half', 'most', 'all']);
  expect(await cohortSpendStep(t.db as never, another, now)).toBeNull();
  expect(await cohortSpendStep(t.db as never, group, new Date(now.getTime() + 40 * 86_400_000)), 'a new month starts empty').toBeNull();
});

it('erasing an account keeps the cohort\'s total and forgets whose it was', async () => {
  const jimin = await person('지민');
  const group = await cohort(jimin);
  await spend(group, jimin.accountId, 0.5);
  await t.sql`DELETE FROM accounts WHERE id = ${jimin.accountId}`;
  expect(await t.sql`SELECT account_id, micros::int AS micros FROM cohort_model_spend`).toEqual([{ account_id: null, micros: 500_000 }]);
});

it('with the flag off nothing is held and nothing is written', async () => {
  const jimin = await person('지민');
  const group = await cohort(jimin);
  await spend(group, jimin.accountId, COHORT_MODEL_CEILING_USD.cohort);
  vi.stubEnv('WAKA_COHORTS', '');
  await keep(jimin, 'flag off');
  await drain(0.002);
  expect(ran.length).toBeGreaterThan(0);
  expect((await t.sql`SELECT micros::text FROM cohort_model_spend`).map((row) => row.micros)).toEqual([String(micros(COHORT_MODEL_CEILING_USD.cohort))]);
});

it('a job taken ten minutes after it was due says the queue is late, once a drain', async () => {
  const jimin = await person('지민');
  await keep(jimin, 'one'); await keep(jimin, 'two');
  await drain();
  expect(alerts()).toEqual([]);
  await keep(jimin, 'three'); await keep(jimin, 'four');
  await t.sql`UPDATE background_jobs SET run_after = now() - interval '20 minutes' WHERE status = 'pending'`;
  await drain();
  expect(ran.length).toBeGreaterThan(1);
  expect(alerts()).toEqual(['queue_late']);
});
