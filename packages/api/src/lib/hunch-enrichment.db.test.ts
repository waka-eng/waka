/** A HUNCH FOR A SAVE WITH NO TYPED WORDS, ONCE ITS READ LANDS (code review,
 * 2026-11-28; one profile job since round 4, 2026-11-29).
 *
 * WHAT THIS MOCKS, AND WHY: nothing; the enqueue runs on real disposable SQL
 * through the queue's own connection, pointed at the test schema. */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { claimReadingHarness, enqueueHunchAfterEnrichment, enqueueTopOfMindRefresh, hunchJobKey } from './queue.js';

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
  saveId = await photo(new Date(Date.now() - 24 * 60 * 60 * 1000));
});
/** An app photo saved without typed words, its reading ready. */
async function photo(at: Date): Promise<string> {
  const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES (${profileId},'','image',${at.toISOString()}::timestamptz) RETURNING id`;
  await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,enrichment_status,enrichment_kind,enrichment_text)
    VALUES (${profileId},${save.id},'image','https://example.test/a.jpg','ready','image_description','Image: a bench by the river')`;
  return save.id as string;
}
const jobs = () => t.sql`SELECT status::text, idempotency_key FROM background_jobs WHERE type='generate_hunch' AND profile_id=${profileId}`;

it("asks the profile's one hunch job once per save, never resetting a run, and nothing for a save the hunch no longer reads", async () => {
  expect(await enqueueHunchAfterEnrichment(profileId, saveId)).not.toBeNull();
  // A second read of the same save asks nothing, before or after the run.
  expect(await enqueueHunchAfterEnrichment(profileId, saveId)).toBeNull();
  await t.sql`UPDATE background_jobs SET status='succeeded' WHERE idempotency_key=${hunchJobKey(profileId)}`;
  expect(await enqueueHunchAfterEnrichment(profileId, saveId)).toBeNull();
  expect(await t.sql`SELECT status::text FROM background_jobs WHERE idempotency_key=${hunchJobKey(profileId)}`).toEqual([{ status: 'succeeded' }]);
  // Twenty newer saves with material push an old photo out of what a hunch reads.
  const old = await photo(new Date(Date.now() - 48 * 60 * 60 * 1000));
  await t.sql`INSERT INTO inspirations(profile_id,text) SELECT ${profileId}::uuid, 'a newer save ' || n FROM generate_series(1, 20) n`;
  expect(await enqueueHunchAfterEnrichment(profileId, old)).toBeNull();
  expect(await t.sql`SELECT id FROM background_jobs WHERE idempotency_key LIKE ${`%:enriched:${old}`}`).toEqual([]);
});

it('asks nothing once a reading shows something', async () => {
  const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${profileId},1,'live','initial') RETURNING id`;
  await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES (${reading!.id},'pattern','A reading.')`;
  expect(await enqueueHunchAfterEnrichment(profileId, saveId)).toBeNull();
  expect(await jobs()).toEqual([]);
});

/* A new request coalesced onto a failed pending refresh keeps that row's
   last_error; it must still get the full harness (code review, 2026-11-28). */
it('lets only a retry of the same request version skip the reading harness', async () => {
  await enqueueTopOfMindRefresh(profileId, 'signals_changed', t.db as never);
  const read = async () => {
    const [row] = await t.sql`SELECT id, request_version::text AS "requestVersion", last_error AS "lastError", payload FROM background_jobs WHERE type='refresh_top_of_mind' AND profile_id=${profileId}`;
    return row as unknown as Parameters<typeof claimReadingHarness>[0];
  };
  expect(await claimReadingHarness(await read())).toBe(true);
  await t.sql`UPDATE background_jobs SET last_error='publication checks', status='pending' WHERE type='refresh_top_of_mind'`;
  expect(await claimReadingHarness(await read())).toBe(false);
  await enqueueTopOfMindRefresh(profileId, 'signals_changed', t.db as never);
  const coalesced = await read();
  expect(coalesced.lastError).toBe('publication checks');
  expect(await claimReadingHarness(coalesced)).toBe(true);
});
