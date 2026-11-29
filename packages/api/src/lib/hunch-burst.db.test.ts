/** ONE DEBOUNCED HUNCH JOB PER PROFILE (code review round 4, 2026-11-29).
 *
 * WHAT THIS MOCKS, AND WHY: the model provider's `writeHunch` (the one
 * outside call). The jobs run through the real queue worker on real
 * disposable SQL, so the debounce, the rerun after a run and the retries
 * are the code under test. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getDb } from './db.js';
import { ModelDidNotAnswerError, setDefaultModelProviderForTests, type HunchInput, type ModelProvider } from './model-provider.js';
import { enqueueHunchAfterSave, HUNCH_DEBOUNCE_MAX_MS, HUNCH_DEBOUNCE_MS, hunchJobKey, runBackgroundJobWorker } from './queue.js';

let t: TestDatabase, originalUrl: string, profileId: string;
beforeAll(async () => {
  t = await createTestDatabase();
  originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
});
afterAll(async () => {
  setDefaultModelProviderForTests(null); vi.unstubAllEnvs();
  await getDb().$client.end(); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup();
});
beforeEach(async () => {
  await t.truncateAll();
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('burst@example.test') RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human','Reader') RETURNING id`;
  profileId = profile.id as string;
});

/** An app save that asks for a hunch, as the capture route does. */
async function appSave(text: string): Promise<string> {
  const [row] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${profileId},${text}) RETURNING id`;
  await enqueueHunchAfterSave(profileId, row.id as string);
  return row.id as string;
}
const hunchWriter = (options: { fail?: number; during?: () => Promise<void> } = {}) => {
  let calls = 0;
  const writeHunch = vi.fn(async (input: HunchInput) => {
    calls += 1;
    if (calls === 1) await options.during?.();
    if (calls <= (options.fail ?? 0)) throw new ModelDidNotAnswerError('hunch');
    return { hunch: 'You think best while your feet are moving. Am I close?', inspirationIds: [input.saves[0]!.id] };
  });
  setDefaultModelProviderForTests({ writeHunch } as unknown as ModelProvider);
  return writeHunch;
};
/** The worker as it would run later, past the debounce and any retry backoff. */
const drain = (aheadMs: number) => runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + aheadMs) });
const pending = () => t.sql`SELECT inspiration_ids FROM hunches WHERE profile_id=${profileId} AND status='pending'`;
const job = async () => (await t.sql`SELECT status::text, attempts, run_after, payload FROM background_jobs WHERE idempotency_key=${hunchJobKey(profileId)}`)[0]!;

it('reads a burst once, after its last save, and writes the hunch for the newest save', async () => {
  const ids = [await appSave('Took the stairs to think.'), await appSave('Walked to the station in the quiet.'), await appSave('Left the car at home again.')];
  // An agent's save asks for nothing; it never starts or moves the job.
  await t.sql`INSERT INTO inspirations(profile_id,text,source,created_at) VALUES (${profileId},'The agent saw a walking pattern.','agent',now() - interval '1 hour')`;
  expect(await t.sql`SELECT id FROM background_jobs WHERE type='generate_hunch'`).toHaveLength(1);
  const due = new Date((await job()).run_after as string).getTime() - Date.now();
  expect(due).toBeGreaterThan(HUNCH_DEBOUNCE_MS / 2);
  expect(due).toBeLessThanOrEqual(HUNCH_DEBOUNCE_MAX_MS);
  const writeHunch = hunchWriter();
  await drain(0);
  expect(writeHunch, 'nothing runs inside the debounce').not.toHaveBeenCalled();
  await drain(HUNCH_DEBOUNCE_MAX_MS + 1_000);
  expect(writeHunch).toHaveBeenCalledTimes(1);
  expect(writeHunch.mock.calls[0]![0].saves[0]!.id).toBe(ids[2]);
  expect((await pending()).map(row => row.inspiration_ids)).toEqual([[ids[2]]]);
});

it('never lets a steady stream of saves push the run past the cap from its first save', async () => {
  await appSave('One.');
  const first = await job();
  await t.sql`UPDATE background_jobs SET payload = jsonb_set(payload, '{burstStartedAt}', to_jsonb((now() - interval '1 minute')::text))`;
  await appSave('Two.');
  expect(new Date((await job()).run_after as string).getTime()).toBeLessThanOrEqual(Date.now());
  expect(first.status).toBe('pending');
});

it('retries a failed run per the queue policy, and a later save starts it again after it fails for good', async () => {
  await appSave('Took the stairs to think.');
  const writeHunch = hunchWriter({ fail: 1 });
  await drain(HUNCH_DEBOUNCE_MAX_MS + 1_000);
  expect(await job()).toMatchObject({ status: 'pending', attempts: 1 });
  await drain(60 * 60 * 1000);
  expect(writeHunch).toHaveBeenCalledTimes(2);
  expect(await pending()).toHaveLength(1);

  // Failed for good: never silent forever, the next save asks again.
  const failing = hunchWriter({ fail: 99 });
  await t.sql`UPDATE background_jobs SET max_attempts=1 WHERE idempotency_key=${hunchJobKey(profileId)}`;
  const newest = await appSave('Walked to the station in the quiet.');
  await t.sql`UPDATE background_jobs SET max_attempts=1 WHERE idempotency_key=${hunchJobKey(profileId)}`;
  await drain(HUNCH_DEBOUNCE_MAX_MS + 1_000);
  expect((await job()).status).toBe('failed');
  expect(failing).toHaveBeenCalledTimes(1);
  const recovered = hunchWriter();
  await appSave('Left the car at home again.');
  expect(await job()).toMatchObject({ status: 'pending', attempts: 0 });
  await drain(HUNCH_DEBOUNCE_MAX_MS + 1_000);
  expect(recovered).toHaveBeenCalledTimes(1);
  expect(recovered.mock.calls[0]![0].saves.map(save => save.id)).toContain(newest);
});

it('runs once more after a run that a new save arrived during, reading that save', async () => {
  await appSave('Took the stairs to think.');
  let late = '';
  const writeHunch = hunchWriter({ during: async () => { late = await appSave('Walked to the station in the quiet.'); } });
  // Flagged mid-run, it goes back to pending and runs exactly once more.
  await drain(HUNCH_DEBOUNCE_MAX_MS + 1_000);
  await drain(HUNCH_DEBOUNCE_MAX_MS + 2_000);
  expect(writeHunch).toHaveBeenCalledTimes(2);
  expect(writeHunch.mock.calls[1]![0].saves[0]!.id).toBe(late);
  expect((await job()).status).toBe('succeeded');
  expect(await pending()).toHaveLength(1);
});

/* Jobs queued per save before round 4 collapse into the profile's job when
   claimed: no model call of their own, one run for the profile. */
it("collapses a per-save job queued before round 4 into the profile's one job", async () => {
  const [save] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${profileId},'Took the stairs to think.') RETURNING id`;
  for (const payload of [{ inspirationId: save.id }, { afterHunchId: '00000000-0000-4000-8000-000000000000' }]) {
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,idempotency_key)
      VALUES (${profileId},'generate_hunch',${JSON.stringify(payload)}::jsonb,${`generate_hunch:${profileId}:legacy:${JSON.stringify(payload)}`})`;
  }
  const writeHunch = hunchWriter();
  await drain(1_000);
  await drain(HUNCH_DEBOUNCE_MAX_MS + 1_000);
  // Two old jobs, one run: the profile's job's.
  expect(writeHunch).toHaveBeenCalledTimes(1);
  expect((await t.sql`SELECT idempotency_key, status::text FROM background_jobs WHERE type='generate_hunch' ORDER BY created_at`).map(row => row.status))
    .toEqual(['succeeded', 'succeeded', 'succeeded']);
  expect(await pending()).toHaveLength(1);
});
