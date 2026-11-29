/** A FLAGGED HUNCH RERUN KEEPS ITS WINDOW ON EVERY PATH (code review,
 * 2026-11-29).
 *
 * WHAT THIS MOCKS, AND WHY: nothing. Each settle, hold and claim runs on a
 * real row in disposable SQL, through the store the worker uses. */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getDb } from './db.js';
import { prepareBackgroundJobWake } from './background-job-wake.js';
import { ABANDONED_LEASE_SECONDS, postgresBackgroundJobStore, settleAbandonedExhaustedLeases, STALE_LOCK_SECONDS, type ClaimedBackgroundJob } from './queue.js';

let t: TestDatabase, originalUrl: string, profileId: string;
beforeAll(async () => {
  t = await createTestDatabase();
  originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
});
afterAll(async () => { await getDb().$client.end(); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });
beforeEach(async () => {
  await t.truncateAll();
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('rerun@example.test') RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human','Reader') RETURNING id`;
  profileId = profile.id as string;
});

const HOUR = 60 * 60 * 1000;
/** A running job of `type` flagged mid-run, its chosen rerun an hour out. */
async function flagged(type = 'generate_hunch', options: { rerun?: boolean; lockedAgoMs?: number; attempts?: number } = {}): Promise<ClaimedBackgroundJob> {
  const lockedAt = new Date(Date.now() - (options.lockedAgoMs ?? 1_000));
  const [row] = await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,attempts,max_attempts,locked_at,started_at,rerun_requested,idempotency_key)
    VALUES (${profileId},${type}::background_job_type,${JSON.stringify({ burst: true, inspirationId: '00000000-0000-4000-8000-000000000001',
      rerunAfter: new Date(Date.now() + HOUR).toISOString() })}::jsonb,'running',${options.attempts ?? 1},3,${lockedAt.toISOString()}::timestamptz,
      ${lockedAt.toISOString()}::timestamptz,${options.rerun ?? true},${`${type}:${profileId}`})
    RETURNING id, profile_id AS "profileId", type, payload, request_version AS "requestVersion", attempts, max_attempts AS "maxAttempts",
      locked_at AS "lockedAt", run_after AS "runAfter", created_at AS "createdAt"`;
  return { ...row, requestVersion: BigInt(row.requestVersion as string) } as unknown as ClaimedBackgroundJob;
}
const row = async () => (await t.sql`SELECT status::text, run_after, payload FROM background_jobs WHERE profile_id=${profileId}`)[0]!;
const dueIn = (value: unknown) => new Date(value as string).getTime() - Date.now();
async function expectWindowKept() {
  const after = await row();
  expect(after.status).toBe('pending');
  expect(dueIn(after.run_after)).toBeGreaterThan(HOUR - 60_000);
  expect(after.payload).not.toHaveProperty('rerunAfter');
}

it('a success keeps the window and clears it', async () => {
  await postgresBackgroundJobStore.markSucceeded(await flagged(), null);
  await expectWindowKept();
});

it('a failure or lock deferral keeps the window, and a stale time is cleared even with no flag', async () => {
  await postgresBackgroundJobStore.markFailedOrPending(await flagged(), new Error('synthetic'), false, new Date());
  await expectWindowKept();
  await t.sql`DELETE FROM background_jobs`;
  await postgresBackgroundJobStore.markFailedOrPending(await flagged('generate_hunch', { rerun: false }), new Error('synthetic'), false, new Date());
  expect((await row()).payload).not.toHaveProperty('rerunAfter');
});

it('a hold keeps the window and clears it', async () => {
  await postgresBackgroundJobStore.holdJob(await flagged(), new Date(Date.now() + 1_000));
  await expectWindowKept();
});

it('an embedding policy hold clears it', async () => {
  await postgresBackgroundJobStore.holdForEmbeddingPolicy!(await flagged(), false);
  expect((await row()).payload).not.toHaveProperty('rerunAfter');
});

it('an abandoned final lease keeps the window and clears it, from the sweep and from a lease wake', async () => {
  await flagged('generate_hunch', { attempts: 3, lockedAgoMs: (ABANDONED_LEASE_SECONDS + 60) * 1000 });
  expect(await settleAbandonedExhaustedLeases(getDb())).toBe(1);
  await expectWindowKept();
  await t.sql`DELETE FROM background_jobs`;
  const job = await flagged('generate_hunch', { attempts: 3, lockedAgoMs: (STALE_LOCK_SECONDS + 60) * 1000 });
  expect(await prepareBackgroundJobWake({ kind: 'lease', id: job.id, profileId, requestVersion: job.requestVersion.toString(),
    lockedAt: new Date(job.lockedAt as unknown as string).toISOString(), attempt: job.attempts })).toBe(true);
  await expectWindowKept();
});

it('a claim of a reclaimed lease clears the flag and its time together', async () => {
  await flagged('generate_hunch', { lockedAgoMs: (STALE_LOCK_SECONDS + 60) * 1000 });
  const claimed = await postgresBackgroundJobStore.claimNext(new Date());
  expect(claimed?.type).toBe('generate_hunch');
  expect((await row()).payload).not.toHaveProperty('rerunAfter');
});

it('leaves every other job type untouched', async () => {
  await postgresBackgroundJobStore.markSucceeded(await flagged('react_to_save'), null);
  const after = await row();
  expect(after.status).toBe('pending');
  expect(dueIn(after.run_after)).toBeLessThan(60_000);
  expect(after.payload).toHaveProperty('rerunAfter');
});
