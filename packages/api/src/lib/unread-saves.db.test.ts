/** WHAT THIS MOCKS, AND WHY (gate G6): global `fetch` accepts only the fixed
 * OpenRouter embedding endpoint and returns synthetic vectors, and
 * `ModelProvider` gives one grounded statement. The queue, its settlement, the
 * locks, the ledger of requests and the daily sweep are the real ones. */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getDb } from './db.js';
import { drainBackgroundJobs, enqueueDeriveSignals } from './queue.js';
import { bringBackUnread } from './job-failure-recovery.js';
import { whileBusy } from './while-busy.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { EMBEDDING_2_CANDIDATE_POLICY } from './embedding-policy.js';
import { setDefaultModelProviderForTests, type ModelProvider } from './model-provider.js';

let t: TestDatabase;
const originalUrl = process.env.DB_CONNECTION_URL!, asked = vi.fn<typeof fetch>(), reacted = vi.fn(), text = 'A little room for something unplanned.';
const answer = async () => Response.json({ model: EMBEDDING_2_SPACE.wireModel, data: [{ index: 0, embedding: [1, ...Array<number>(767).fill(0)] }] });
beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(originalUrl); url.searchParams.set('options', '-c search_path=' + t.schemaName); process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => {
  await t.truncateAll();
  vi.stubEnv('OPENROUTER_API_KEY', 'SYNTHETIC_EMBEDDING_TEST_CREDENTIAL'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); vi.stubEnv('WAKA_DB_POOL_MAX', '1');
  asked.mockReset(); asked.mockImplementation(async url => { if (!String(url).endsWith('/embeddings')) throw Error('Unexpected request'); return answer(); });
  vi.stubGlobal('fetch', asked);
  setDefaultModelProviderForTests({ name: 'synthetic', reactToSave: reacted, extractSignalCandidates: async () => ({ statements: [{ statement: 'I leave room to reconsider plans.', quote: text, reason: null, relatedEvidence: [] }], category: null }) } as unknown as ModelProvider);
});
afterAll(async () => { setDefaultModelProviderForTests(null); await getDb().$client.end(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

/** One save, its own place in the index asked for, its reading next. */
async function saved(lost = false) {
  const [a] = await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID() + '@example.test'}) RETURNING id`;
  const [p] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${a.id},'human','Synthetic') RETURNING id`;
  await t.sql`INSERT INTO profile_embedding_indexes(profile_id,active_space,active_epoch,active_threshold_policy) VALUES(${p.id},${EMBEDDING_2_SPACE.id},1,${EMBEDDING_2_CANDIDATE_POLICY})`;
  const [source] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${p.id},${text}) RETURNING id`;
  if (lost) asked.mockRejectedValueOnce(Error('Synthetic lost answer'));
  await read('index_embedding');
  const job = await enqueueDeriveSignals(p.id, source.id, 'created');
  return { profileId: p.id as string, sourceId: source.id as string, jobId: job.jobId };
}
async function read(type: string, now = new Date()) {
  await t.sql`UPDATE background_jobs SET run_after=CASE WHEN type::text=${type} THEN ${new Date(now.getTime() - 1000).toISOString()}::timestamptz ELSE now()+interval '9 days' END WHERE status='pending'`;
  return drainBackgroundJobs({ limit: 1, now });
}
const job = async (id: string) => (await t.sql`SELECT status::text, last_error FROM background_jobs WHERE id=${id}`)[0];
const signs = (profileId: string) => t.sql`SELECT statement FROM signals WHERE profile_id=${profileId}`;
const requests = async (sourceId: string) => (await t.sql`SELECT status FROM embedding_index_attempts WHERE source_id=${sourceId} AND dispatch_family='discovery' ORDER BY started_at`).map(row => row.status);

it('waits for another job of the same person and is read, with nothing paid twice', async () => {
  const save = await saved(), peer = postgres(process.env.DB_CONNECTION_URL!, { max: 1, onnotice: () => {} });
  let done!: () => void; const released = new Promise<void>(resolve => { done = resolve; });
  asked.mockImplementationOnce(async () => {
    let held!: () => void; const holds = new Promise<void>(resolve => { held = resolve; });
    void peer.begin(async tx => { await tx`SELECT 1 FROM generation_revisions WHERE profile_id=${save.profileId} FOR UPDATE`; held(); await new Promise(resolve => setTimeout(resolve, 1_000)); }).then(done);
    await holds; return answer();
  });
  try {
    expect(await read('derive_signals')).toMatchObject({ succeeded: 1, failed: 0, held: 0 });
    await released;
  } finally { await peer.end(); }
  expect(await signs(save.profileId)).toHaveLength(1);
  expect(await requests(save.sourceId)).toEqual(['committed']);
  expect(asked).toHaveBeenCalledTimes(2); // The save's own place in the index, and the one statement.
}, 30_000);

it('comes back by itself when the row stays held for longer than it waits', async () => {
  const save = await saved();
  await t.sql.unsafe(`CREATE TABLE "${t.schemaName}".held_row(id int); INSERT INTO "${t.schemaName}".held_row VALUES(1);
    CREATE FUNCTION "${t.schemaName}".refuse_sign() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM "${t.schemaName}".held_row) THEN RAISE EXCEPTION 'held' USING ERRCODE='55P03'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER refuse_sign BEFORE INSERT ON "${t.schemaName}".signals FOR EACH ROW EXECUTE FUNCTION "${t.schemaName}".refuse_sign();`);
  try {
    expect(await read('derive_signals')).toMatchObject({ succeeded: 0, failed: 0, held: 1 });
    expect(await requests(save.sourceId)).toEqual(['stale']);
    await t.sql.unsafe(`DELETE FROM "${t.schemaName}".held_row`);
    expect(await read('derive_signals')).toMatchObject({ succeeded: 1 });
  } finally { await t.sql.unsafe(`DROP TRIGGER refuse_sign ON "${t.schemaName}".signals; DROP FUNCTION "${t.schemaName}".refuse_sign(); DROP TABLE "${t.schemaName}".held_row;`); }
  expect(await signs(save.profileId)).toHaveLength(1);
  expect(await requests(save.sourceId)).toEqual(['stale', 'committed']);
}, 40_000);

it('is brought back by the daily sweep when nobody knows how its request ended, three days at most', async () => {
  const save = await saved(), other = await saved();
  const lost = () => asked.mockRejectedValueOnce(Error('Synthetic lost answer'));
  await t.sql`UPDATE background_jobs SET status='failed', last_error='provider_http_402', updated_at=now()-interval '2 days' WHERE id=${other.jobId}`;
  lost(); expect(await read('derive_signals')).toMatchObject({ failed: 1 });
  expect(await job(save.jobId)).toEqual({ status: 'failed', last_error: 'embedding_outcome_unknown' });
  expect(await bringBackUnread(getDb())).toBe(0); // Its request may still be under way.
  const day = (n: number) => new Date(Date.now() + n * 86_400_000);
  expect((await Promise.all([bringBackUnread(getDb(), day(1)), bringBackUnread(getDb(), day(1))])).reduce((a, b) => a + b)).toBe(1);
  lost(); await read('derive_signals', day(1)); expect(await signs(save.profileId)).toHaveLength(0);
  await t.sql`UPDATE background_jobs SET updated_at=now() WHERE id=${save.jobId}`;
  expect(await bringBackUnread(getDb(), day(2))).toBe(1);
  expect(await read('derive_signals', day(2))).toMatchObject({ succeeded: 1 });
  expect(await signs(save.profileId)).toHaveLength(1); expect(await requests(save.sourceId)).toEqual(['stale', 'stale', 'committed']);
  expect(await bringBackUnread(getDb(), day(3))).toBe(0);
  expect(await job(other.jobId)).toEqual({ status: 'failed', last_error: 'provider_http_402' }); // A refusal is not this.

  const never = await saved(); lost(); await read('derive_signals');
  for (const n of [1, 2, 3, 4]) {
    expect(await bringBackUnread(getDb(), day(n)), `day ${n}`).toBe(n < 4 ? 1 : 0);
    if (n < 4) { lost(); await read('derive_signals', day(n)); await t.sql`UPDATE background_jobs SET updated_at=now() WHERE id=${never.jobId}`; }
  }
}, 60_000);

it('asks for the save\'s own place in the index again too, when that is what was lost', async () => {
  const save = await saved(true);
  await read('derive_signals'); expect((await job(save.jobId))!.last_error).toBe('embedding_outcome_unknown');
  const later = new Date(Date.now() + 86_400_000);
  expect(await bringBackUnread(getDb(), later)).toBe(1);
  await read('index_embedding', later); expect(await read('derive_signals', later)).toMatchObject({ succeeded: 1 });
  expect((await t.sql`SELECT completed_version=requested_version AS done FROM embedding_index_work WHERE source_id=${save.sourceId}`)[0]).toEqual({ done: true });
}, 30_000);

it('gives an old one a single try, the newest first, and nobody\'s line is asked for again', async () => {
  const saves = [await saved(), await saved(), await saved()] as const, [old, older, tooOld] = saves;
  const unknown = async (id: string, days: number) => t.sql`UPDATE background_jobs SET status='failed', attempts=1, last_error='embedding_outcome_unknown', payload=payload||'{"failureDisposition":"ambiguous"}'::jsonb,
    created_at=now()-${days}*interval '1 day', updated_at=now()-${days}*interval '1 day' WHERE id=${id}`;
  await unknown(old.jobId, 12); await unknown(older.jobId, 20); await unknown(tooOld.jobId, 40);
  await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,last_error,updated_at) SELECT ${old.profileId}, kind::background_job_type, jsonb_build_object('inspirationId',${old.sourceId}::text,'failureDisposition','ambiguous'),
    'failed', 'embedding_outcome_unknown', now()-interval '1 day' FROM unnest(ARRAY['react_to_save','generate_conversation_reply','refresh_top_of_mind']) kind`;
  const lines = () => t.sql`SELECT id, status::text, updated_at FROM background_jobs WHERE last_error='embedding_outcome_unknown' AND type IN ('react_to_save','generate_conversation_reply','refresh_top_of_mind') ORDER BY id`, before = await lines();
  expect(before).toHaveLength(3);
  expect(await bringBackUnread(getDb(), new Date(), 1)).toBe(1);
  expect([(await job(old.jobId))!.status, (await job(older.jobId))!.status]).toEqual(['pending', 'failed']);
  asked.mockRejectedValueOnce(Error('Synthetic lost answer')); await read('derive_signals');
  expect(await bringBackUnread(getDb())).toBe(1); await read('derive_signals');
  expect(await signs(older.profileId)).toHaveLength(1);
  const tomorrow = new Date(Date.now() + 86_400_000);
  expect(await bringBackUnread(getDb(), tomorrow)).toBe(0); expect((await job(tooOld.jobId))!.status).toBe('failed');
  expect(await lines()).toEqual(before); expect(reacted).not.toHaveBeenCalled();
}, 30_000);

it('brings back a save\'s place in the index alone, and a refusal is left', async () => {
  const save = await saved(true), day = (n: number) => new Date(Date.now() + n * 86_400_000);
  await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version WHERE id=${save.jobId}`;
  for (const n of [1, 2]) { expect(await bringBackUnread(getDb(), day(n))).toBe(1); if (n === 1) asked.mockRejectedValueOnce(Error('Synthetic lost answer')); await read('index_embedding', day(n)); }
  expect((await t.sql`SELECT completed_version=requested_version AS done FROM embedding_index_work WHERE source_id=${save.sourceId}`)[0]).toEqual({ done: true });
  expect(await bringBackUnread(getDb(), day(3))).toBe(0);
  const refused = await saved();
  asked.mockResolvedValueOnce(Response.json({ error: { code: 400, message: 'no' } }, { status: 400 })); await read('derive_signals');
  expect((await job(refused.jobId))!.status).toBe('failed'); expect(await bringBackUnread(getDb(), day(1))).toBe(0);
}, 30_000);

it('waits only for a held row, and only so often', async () => {
  const busy = Object.assign(Error('held'), { code: '55P03' }), run = vi.fn(async () => { throw busy; }), other = vi.fn(async () => { throw Error('other'); });
  await expect(whileBusy(run, [1, 1])).rejects.toBe(busy); expect(run).toHaveBeenCalledTimes(3);
  await expect(whileBusy(other, [1, 1])).rejects.toThrow('other'); expect(other).toHaveBeenCalledOnce();
});
