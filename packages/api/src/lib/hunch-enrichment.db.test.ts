/** A HUNCH FOR A SAVE WITH NO TYPED WORDS, ASKED ONCE (code review, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY: nothing; the enqueue runs on real disposable SQL
 * through the queue's own connection, pointed at the test schema. */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { enqueueHunchAfterEnrichment } from './queue.js';

let t: TestDatabase, originalUrl: string, profileId: string, saveId: string;
beforeAll(async () => {
  t = await createTestDatabase();
  originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
});
afterAll(async () => { process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });
beforeEach(async () => {
  await t.truncateAll();
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('enriched@example.test') RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human','Reader') RETURNING id`;
  profileId = profile.id as string;
  const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind) VALUES (${profileId},'','image') RETURNING id`;
  saveId = save.id as string;
});
const jobs = () => t.sql`SELECT status::text, idempotency_key FROM background_jobs WHERE type='generate_hunch' AND profile_id=${profileId}`;

it('asks once per save, and never resets a hunch job that already ran', async () => {
  expect(await enqueueHunchAfterEnrichment(profileId, saveId)).not.toBeNull();
  expect(await enqueueHunchAfterEnrichment(profileId, saveId)).toBeNull();
  await t.sql`UPDATE background_jobs SET status='succeeded' WHERE type='generate_hunch'`;
  expect(await enqueueHunchAfterEnrichment(profileId, saveId)).toBeNull();
  expect(await jobs()).toEqual([{ status: 'succeeded', idempotency_key: `generate_hunch:${profileId}:enriched:${saveId}` }]);
});

it('asks nothing once a reading shows something', async () => {
  const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${profileId},1,'live','initial') RETURNING id`;
  await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES (${reading!.id},'pattern','A reading.')`;
  expect(await enqueueHunchAfterEnrichment(profileId, saveId)).toBeNull();
  expect(await jobs()).toEqual([]);
});
