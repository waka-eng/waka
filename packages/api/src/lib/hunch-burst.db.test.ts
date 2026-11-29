/** ONE HUNCH PER BURST OF SAVES (code review, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY: the model provider's `writeHunch` (the one
 * outside call). The jobs run through the real queue worker on real
 * disposable SQL, so claiming, holding and settling are the code under test. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getDb } from './db.js';
import { ModelDidNotAnswerError, setDefaultModelProviderForTests, type HunchInput, type ModelProvider } from './model-provider.js';
import { enqueueHunchAfterSave, runBackgroundJobWorker } from './queue.js';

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

/** Three app saves that each ask for a hunch, then an agent's save that asks nothing. */
async function burst(): Promise<string[]> {
  const ids: string[] = [];
  for (const [index, text] of ['Took the stairs to think.', 'Walked to the station in the quiet.', 'Left the car at home again.'].entries()) {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${new Date(Date.now() - (4 - index) * 1000).toISOString()}::timestamptz) RETURNING id`;
    ids.push(row.id as string);
    await enqueueHunchAfterSave(profileId, row.id as string);
  }
  await t.sql`INSERT INTO inspirations(profile_id,text,source) VALUES (${profileId},'The agent saw a walking pattern.','agent')`;
  return ids;
}
const hunchWriter = (fail = 0) => {
  let calls = 0;
  const writeHunch = vi.fn(async (input: HunchInput) => {
    if (++calls <= fail) throw new ModelDidNotAnswerError('hunch');
    return { hunch: 'You think best while your feet are moving. Am I close?', inspirationIds: [input.saves[1]!.id] };
  });
  setDefaultModelProviderForTests({ writeHunch } as unknown as ModelProvider);
  return writeHunch;
};
const drain = (aheadMs = 0) => runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + aheadMs) });
const pending = () => t.sql`SELECT id FROM hunches WHERE profile_id=${profileId} AND status='pending'`;

it('writes one hunch for a burst of saves: the newest save that asked is the writer', async () => {
  await burst();
  const writeHunch = hunchWriter();
  for (const ahead of [0, 60_000, 120_000]) await drain(ahead);
  expect(writeHunch).toHaveBeenCalledTimes(1);
  expect(await pending()).toHaveLength(1);
  expect((await t.sql`SELECT status::text FROM background_jobs WHERE type='generate_hunch'`).map(row => row.status)).toEqual(['succeeded', 'succeeded', 'succeeded']);
});

it('still writes a hunch when the newest job fails for good', async () => {
  const ids = await burst();
  await t.sql`UPDATE background_jobs SET max_attempts=1 WHERE payload->>'inspirationId'=${ids[2]!}`;
  const writeHunch = hunchWriter(1);
  for (const ahead of [0, 60_000, 120_000, 180_000]) await drain(ahead);
  expect(writeHunch).toHaveBeenCalledTimes(2);
  expect(await pending()).toHaveLength(1);
  const [newest] = await t.sql`SELECT status::text FROM background_jobs WHERE payload->>'inspirationId'=${ids[2]!}`;
  expect(newest!.status).toBe('failed');
});
