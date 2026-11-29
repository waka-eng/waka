/** ONE HUNCH JOB PER PROFILE, ONE RUN PER WINDOW (code review rounds 4 and 5,
 * 2026-11-29).
 *
 * WHAT THIS MOCKS, AND WHY: the model provider's `writeHunch` (the one
 * outside call). The jobs run through the real queue worker on real
 * disposable SQL, so the windows, the rerun after a run and the retries are
 * the code under test. Time passing is the job's own times moved back. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getDb } from './db.js';
import { ModelDidNotAnswerError, setDefaultModelProviderForTests, type HunchInput, type ModelProvider } from './model-provider.js';
import { enqueueHunchAfterCorrection, enqueueHunchAfterSave, HUNCH_BURST_MS, hunchJobKey, runBackgroundJobWorker } from './queue.js';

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
  await enqueueHunchAfterSave(profileId);
  return row.id as string;
}
const hunchWriter = (options: { fail?: number; during?: () => Promise<void> } = {}) => {
  let calls = 0;
  const writeHunch = vi.fn(async (input: HunchInput) => {
    calls += 1;
    await options.during?.();
    if (calls <= (options.fail ?? 0)) throw new ModelDidNotAnswerError('hunch');
    return { hunch: 'You think best while your feet are moving. Am I close?', inspirationIds: [input.saves[0]!.id] };
  });
  setDefaultModelProviderForTests({ writeHunch } as unknown as ModelProvider);
  return writeHunch;
};
const drain = (aheadMs = 0) => runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + aheadMs) });
/** Time passes for the job: its due time and any chosen rerun time move back. */
const elapse = (ms: number) => t.sql`UPDATE background_jobs SET run_after = run_after - (${ms} || ' milliseconds')::interval,
  payload = CASE WHEN payload ? 'rerunAfter' THEN jsonb_set(payload, '{rerunAfter}',
    to_jsonb(((payload->>'rerunAfter')::timestamptz - (${ms} || ' milliseconds')::interval)::text)) ELSE payload END
  WHERE idempotency_key = ${hunchJobKey(profileId)}`;
const pending = () => t.sql`SELECT inspiration_ids FROM hunches WHERE profile_id=${profileId} AND status='pending'`;
const job = async () => (await t.sql`SELECT status::text, attempts, run_after, payload FROM background_jobs WHERE idempotency_key=${hunchJobKey(profileId)}`)[0]!;
const dueIn = async () => new Date((await job()).run_after as string).getTime() - Date.now();

it('reads a burst once, a window after its first save, and writes the hunch for the newest save', async () => {
  const ids = [await appSave('Took the stairs to think.'), await appSave('Walked to the station in the quiet.'), await appSave('Left the car at home again.')];
  // An agent's save asks for nothing; it never starts or moves the job.
  await t.sql`INSERT INTO inspirations(profile_id,text,source,created_at) VALUES (${profileId},'The agent saw a walking pattern.','agent',now() - interval '1 hour')`;
  expect(await t.sql`SELECT id FROM background_jobs WHERE type='generate_hunch'`).toHaveLength(1);
  expect(await dueIn()).toBeGreaterThan(HUNCH_BURST_MS - 5_000);
  expect(await dueIn()).toBeLessThanOrEqual(HUNCH_BURST_MS);
  const writeHunch = hunchWriter();
  await drain();
  expect(writeHunch, 'nothing runs inside the window').not.toHaveBeenCalled();
  await drain(HUNCH_BURST_MS + 1_000);
  expect(writeHunch).toHaveBeenCalledTimes(1);
  expect(writeHunch.mock.calls[0]![0].saves[0]!.id).toBe(ids[2]);
  expect((await pending()).map(row => row.inspiration_ids)).toEqual([[ids[2]]]);
});

it('gives a minute of saves every three seconds one run per window, never back to back', async () => {
  const runsAt: number[] = [];
  let clock = 0;
  // Each run also sees a save land mid-run, the hardest case for the window.
  const writeHunch = hunchWriter({ during: async () => { runsAt.push(clock); await appSave(`Mid-run save at ${clock}s.`); } });
  for (clock = 0; clock < 60; clock += 3) {
    await appSave(`A save at ${clock}s.`);
    await elapse(3_000);
    await drain();
  }
  expect(writeHunch.mock.calls.length).toBeGreaterThanOrEqual(2);
  expect(writeHunch.mock.calls.length).toBeLessThanOrEqual(4);
  for (let i = 1; i < runsAt.length; i++) expect(runsAt[i]! - runsAt[i - 1]!).toBeGreaterThanOrEqual(HUNCH_BURST_MS / 1000 - 3);
});

it('never pulls a retry backoff earlier for a save, and runs a Not quite at once', async () => {
  await appSave('Took the stairs to think.');
  hunchWriter({ fail: 1 });
  await drain(HUNCH_BURST_MS + 1_000);
  expect(await job()).toMatchObject({ status: 'pending', attempts: 1 });
  await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 hour' WHERE idempotency_key=${hunchJobKey(profileId)}`;
  const backoff = await dueIn();
  await appSave('Walked to the station in the quiet.');
  expect(Math.abs(await dueIn() - backoff)).toBeLessThan(1_000);
  await enqueueHunchAfterCorrection(profileId);
  expect(await dueIn()).toBeLessThanOrEqual(0);
});

it('retries a failed run per the queue policy, and a later save starts it again after it fails for good', async () => {
  await appSave('Took the stairs to think.');
  const writeHunch = hunchWriter({ fail: 1 });
  await drain(HUNCH_BURST_MS + 1_000);
  expect(await job()).toMatchObject({ status: 'pending', attempts: 1 });
  await drain(60 * 60 * 1000);
  expect(writeHunch).toHaveBeenCalledTimes(2);
  expect(await pending()).toHaveLength(1);

  // Failed for good: never silent forever, the next save asks again.
  const failing = hunchWriter({ fail: 99 });
  const newest = await appSave('Walked to the station in the quiet.');
  await t.sql`UPDATE background_jobs SET max_attempts=1 WHERE idempotency_key=${hunchJobKey(profileId)}`;
  await drain(HUNCH_BURST_MS + 1_000);
  expect((await job()).status).toBe('failed');
  expect(failing).toHaveBeenCalledTimes(1);
  const recovered = hunchWriter();
  await appSave('Left the car at home again.');
  expect(await job()).toMatchObject({ status: 'pending', attempts: 0 });
  await drain(HUNCH_BURST_MS + 1_000);
  expect(recovered).toHaveBeenCalledTimes(1);
  expect(recovered.mock.calls[0]![0].saves.map(save => save.id)).toContain(newest);
});

it('runs once more, a window later, after a run that a new save arrived during', async () => {
  await appSave('Took the stairs to think.');
  let late = '';
  const writeHunch = hunchWriter({ during: async () => { if (!late) late = await appSave('Walked to the station in the quiet.'); } });
  await elapse(HUNCH_BURST_MS + 1_000);
  await drain();
  expect(writeHunch).toHaveBeenCalledTimes(1);
  expect((await job()).status, 'flagged mid-run, it goes back to pending').toBe('pending');
  expect(await dueIn(), 'a window after the mid-run save, not at once').toBeGreaterThan(HUNCH_BURST_MS - 5_000);
  expect((await job()).payload).not.toHaveProperty('rerunAfter');
  await drain();
  expect(writeHunch).toHaveBeenCalledTimes(1);
  await drain(HUNCH_BURST_MS + 1_000);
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
  await drain(HUNCH_BURST_MS + 1_000);
  // Two old jobs, one run: the profile's job's.
  expect(writeHunch).toHaveBeenCalledTimes(1);
  expect((await t.sql`SELECT status::text FROM background_jobs WHERE type='generate_hunch' ORDER BY created_at`).map(row => row.status))
    .toEqual(['succeeded', 'succeeded', 'succeeded']);
  expect(await pending()).toHaveLength(1);
});
