/** WHAT THIS MOCKS, AND WHY (gate G6): global `fetch` accepts only the fixed
 * OpenRouter embedding endpoint and returns synthetic vectors, and
 * `ModelProvider` gives one grounded statement; what a recording says is given
 * by `heard`, so no sound is stored or sent. The queue, its settlement, the
 * locks, the ledger of requests and the daily sweep are the real ones. */
import { randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getDb } from './db.js';
import { drainBackgroundJobs, enqueueDeriveSignals, settleAbandonedExhaustedLeases } from './queue.js';
import { createReviewSession } from './review-sessions.js';
import { bringBackUnread } from './unread-sweep.js';
import { whileBusy } from './while-busy.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { EMBEDDING_2_CANDIDATE_POLICY } from './embedding-policy.js';
import { setDefaultModelProviderForTests, type ModelProvider } from './model-provider.js';
import { OpenRouterHttpError } from './openrouter-http.js';

vi.mock('./audio-enrichment.js', () => ({ enrichAudioAttachment: () => heard() }));
let t: TestDatabase;
const originalUrl = process.env.DB_CONNECTION_URL!, asked = vi.fn<typeof fetch>(), reacted = vi.fn(), judged = vi.fn(), extracted = vi.fn(), heard = vi.fn(), text = 'A little room for something unplanned.';
const answer = async () => Response.json({ model: EMBEDDING_2_SPACE.wireModel, data: [{ index: 0, embedding: [1, ...Array<number>(767).fill(0)] }] });
const draws = (statement: string) => ({ statements: [{ statement, quote: text, reason: null, relatedEvidence: [] }], category: null });
beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(originalUrl); url.searchParams.set('options', '-c search_path=' + t.schemaName); process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => {
  await t.truncateAll();
  vi.stubEnv('OPENROUTER_API_KEY', 'SYNTHETIC_EMBEDDING_TEST_CREDENTIAL'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); vi.stubEnv('WAKA_DB_POOL_MAX', '1');
  asked.mockReset(); asked.mockImplementation(async url => { if (!String(url).endsWith('/embeddings')) throw Error('Unexpected request'); return answer(); });
  vi.stubGlobal('fetch', asked);
  judged.mockReset(); judged.mockResolvedValue({ relation: 'independent' }); reacted.mockReset(); extracted.mockReset(); heard.mockReset();
  extracted.mockImplementation(async () => draws('I leave room to reconsider plans.'));
  setDefaultModelProviderForTests({ name: 'synthetic', reactToSave: reacted, judgeSignalMatch: judged, extractSignalCandidates: extracted,
    deriveReviewAnswer: async (input: { discover: boolean; answer: string }) => ({ assessments: [], statements: input.discover ? [{ statement: 'I leave room to reconsider plans.', quote: input.answer }] : [] }) } as unknown as ModelProvider);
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

const day = (n: number) => new Date(Date.now() + n * 86_400_000);
/** Another job of the same person takes the row they share while the next vector is asked for. */
function holdDuringNext(profileId: string, ms: number, moves = false) {
  const peer = postgres(process.env.DB_CONNECTION_URL!, { max: 1, onnotice: () => {} }); let done: Promise<unknown> = Promise.resolve();
  asked.mockImplementationOnce(async () => {
    await new Promise<void>(holds => { done = peer.begin(async tx => {
      await tx`SELECT 1 FROM generation_revisions WHERE profile_id=${profileId} FOR UPDATE`;
      if (moves) await tx`UPDATE generation_revisions SET revision=revision+1 WHERE profile_id=${profileId}`;
      holds(); await new Promise(resolve => setTimeout(resolve, ms));
    }); });
    return answer();
  });
  return async () => { await done; await peer.end(); };
}
async function answered(save: { profileId: string; sourceId: string }) {
  const session = (await createReviewSession(t.db as never, save.profileId, { id: randomUUID(), inspirationIds: [save.sourceId] }))!, id = randomUUID();
  await t.sql`INSERT INTO review_answers(id,profile_id,session_id,question_job_id,input_hash,context_hash,question,answer,source_count) VALUES(${id},${save.profileId},${session.id},${randomUUID()},'f','f','What stayed with you?','I leave room to change my plans.',1)`;
  await t.sql`INSERT INTO review_answer_sources(profile_id,session_id,answer_id,inspiration_id,source_revision,referenced) VALUES(${save.profileId},${session.id},${id},${save.sourceId},1,true)`;
  return (await t.sql`SELECT id FROM background_jobs WHERE type='derive_review_answer' AND profile_id=${save.profileId}`)[0]!.id as string;
}
const outage = () => asked.mockImplementation(async () => Response.json({ error: { code: 503, message: 'x' } }, { status: 503 }));
async function untilItEnds(id: string, type: string) { for (let i = 0; i < 4 && (await job(id))!.status === 'pending'; i++) await read(type, new Date(Date.now() + i * 7_200_000)); await t.sql`UPDATE background_jobs SET updated_at=now() WHERE id=${id}`; }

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
  await t.sql`UPDATE background_jobs SET status='failed', last_error='provider_http_400', updated_at=now()-interval '2 days' WHERE id=${other.jobId}`;
  lost(); expect(await read('derive_signals')).toMatchObject({ failed: 1 });
  expect(await job(save.jobId)).toEqual({ status: 'failed', last_error: 'embedding_outcome_unknown' });
  expect(await bringBackUnread(getDb())).toBe(0); // Its request may still be under way.
  expect((await Promise.all([bringBackUnread(getDb(), day(1)), bringBackUnread(getDb(), day(1))])).reduce((a, b) => a + b)).toBe(1);
  lost(); await read('derive_signals', day(1)); expect(await signs(save.profileId)).toHaveLength(0);
  await t.sql`UPDATE background_jobs SET updated_at=now() WHERE id=${save.jobId}`;
  expect(await bringBackUnread(getDb(), day(2))).toBe(1);
  expect(await read('derive_signals', day(2))).toMatchObject({ succeeded: 1 });
  expect(await signs(save.profileId)).toHaveLength(1); expect(await requests(save.sourceId)).toEqual(['stale', 'stale', 'committed']);
  expect(await bringBackUnread(getDb(), day(3))).toBe(0);
  expect(await job(other.jobId)).toEqual({ status: 'failed', last_error: 'provider_http_400' }); // A refusal is not this.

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
  expect(await bringBackUnread(getDb(), new Date(), 10_000)).toBe(1);
  expect([(await job(old.jobId))!.status, (await job(older.jobId))!.status]).toEqual(['pending', 'failed']);
  asked.mockRejectedValueOnce(Error('Synthetic lost answer')); await read('derive_signals');
  expect(await bringBackUnread(getDb())).toBe(1); await read('derive_signals');
  expect(await signs(older.profileId)).toHaveLength(1);
  const tomorrow = new Date(Date.now() + 86_400_000);
  expect(await bringBackUnread(getDb(), tomorrow)).toBe(0); expect((await job(tooOld.jobId))!.status).toBe('failed');
  expect(await lines()).toEqual(before); expect(reacted).not.toHaveBeenCalled();
}, 30_000);

it('brings back a save\'s place in the index alone, and a refusal is left', async () => {
  const save = await saved(true);
  await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version WHERE id=${save.jobId}`;
  for (const n of [1, 2]) { expect(await bringBackUnread(getDb(), day(n))).toBe(1); if (n === 1) asked.mockRejectedValueOnce(Error('Synthetic lost answer')); await read('index_embedding', day(n)); }
  expect((await t.sql`SELECT completed_version=requested_version AS done FROM embedding_index_work WHERE source_id=${save.sourceId}`)[0]).toEqual({ done: true });
  expect(await bringBackUnread(getDb(), day(3))).toBe(0);
  const refused = await saved();
  asked.mockResolvedValueOnce(Response.json({ error: { code: 400, message: 'no' } }, { status: 400 })); await read('derive_signals');
  expect((await job(refused.jobId))!.status).toBe('failed'); expect(await bringBackUnread(getDb(), day(1))).toBe(0);
}, 30_000);

it.each(['derive_signals', 'derive_review_answer'])('after an outage %s is brought back and read, the full limit of refusals given up', async type => {
  const save = await saved(), id = type === 'derive_signals' ? save.jobId : await answered(save);
  outage(); await untilItEnds(id, type);
  expect(await job(id)).toEqual({ status: 'failed', last_error: 'provider_http_503' });
  extracted.mockClear(); expect(await bringBackUnread(getDb(), day(1))).toBe(1);
  await read(type, day(1)); expect((await job(id))!.status).toBe('failed'); expect(extracted.mock.calls.length).toBeLessThan(2); // One reading a day, no more.
  await t.sql`UPDATE background_jobs SET updated_at=now() WHERE id=${id}`;
  asked.mockImplementation(answer);
  expect(await bringBackUnread(getDb(), day(2))).toBe(1); expect(await read(type, day(2))).toMatchObject({ succeeded: 1 });
  expect(await signs(save.profileId)).toHaveLength(1);
}, 40_000);

/** It ended so, on that day, whatever it was brought back for. */
const ends = (id: string, error: string, disposition: string, n = 0) => t.sql`UPDATE background_jobs SET status='failed', last_error=${error}, locked_at=NULL, updated_at=${new Date(day(n).getTime() + 60_000).toISOString()}::timestamptz,
  payload=payload||jsonb_build_object('failureDisposition',${disposition}::text) WHERE id=${id}`;
const everyDay = Array.from({ length: 14 }, (_, n) => n + 1);

it.each([
  ['no credit', 'provider_credit_refused', 'permanent', everyDay], ['over its limit', 'provider_http_429', 'exhausted', everyDay], ['down', 'provider_http_503', 'exhausted', everyDay],
  ['nobody there', '{"category":"transport","code":"ECONNREFUSED"}', 'ambiguous', everyDay], ['our key', 'provider_http_401', 'permanent', everyDay],
  ['malformed twice', 'malformed_model_output', 'exhausted', [1]], ['its last try', 'model_unusable_output', 'exhausted', [1]],
  ['refused', 'provider_http_400', 'permanent', []], ['refused, or a key at its limit', 'provider_http_403', 'permanent', []], ['nobody knows', 'embedding_outcome_unknown', 'ambiguous', [1, 2, 3]],
])('is asked for again by why it was not read: %s', async (_, error, disposition, wanted) => {
  const save = await saved(), days: number[] = []; await ends(save.jobId, error, disposition);
  for (let n = 1; n <= 17; n++) if (await bringBackUnread(getDb(), day(n))) { days.push(n); await ends(save.jobId, error, disposition, n); }
  expect(days).toEqual(wanted);
}, 40_000);

it('counts only the days the provider answered against its one more try', async () => {
  const down = ['provider_http_503', 'exhausted'] as const, bad = ['malformed_model_output', 'exhausted'] as const;
  /* Whichever came first, one more try after an answer that could not be used, and no second. */
  for (const [order, tries] of [[[bad, down, bad], [1, 1, 0]], [[down, bad, bad], [1, 1, 0]]] as const) {
    const save = await saved(), back: number[] = [];
    for (const [n, how] of order.entries()) { await ends(save.jobId, how[0], how[1], n); back.push(await bringBackUnread(getDb(), day(n + 1))); }
    expect(back).toEqual(tries);
  }
});

it.each(['the reader', 'the index'])('is read once there is credit again, refused by %s before', async who => {
  const save = await saved();
  if (who === 'the reader') extracted.mockRejectedValueOnce(new OpenRouterHttpError('Synthetic refusal', 402));
  else asked.mockResolvedValueOnce(Response.json({ error: { code: 402, message: 'x' } }, { status: 402 }));
  expect(await read('derive_signals')).toMatchObject({ failed: 1 });
  expect((await job(save.jobId))!.last_error).toBe(who === 'the reader' ? 'provider_credit_refused' : 'embedding_provider_refused');
  expect(await bringBackUnread(getDb(), day(1))).toBe(1); expect(await read('derive_signals', day(1))).toMatchObject({ succeeded: 1 });
  expect(await signs(save.profileId)).toHaveLength(1);
}, 30_000);

it('three a day ask whether the provider answers, and the rest come when it does', async () => {
  const saves: { jobId: string }[] = []; for (let n = 0; n < 5; n++) saves.push(await saved());
  const all = async (n: number) => { for (const save of saves) await ends(save.jobId, 'provider_credit_refused', 'permanent', n); };
  await all(0); expect(await bringBackUnread(getDb(), day(1))).toBe(3); await all(1);
  await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version, updated_at=${new Date(day(1).getTime() + 3_600_000).toISOString()}::timestamptz WHERE id=${saves[0]!.jobId}`;
  expect(await bringBackUnread(getDb(), day(2))).toBe(4);
}, 30_000);

it.each(['same pattern', 'taken back'])('asks each question once, however often it has to wait: %s', async kind => {
  const save = await saved(); await read('derive_signals'); expect(await signs(save.profileId)).toHaveLength(1);
  if (kind === 'taken back') await t.sql`UPDATE signals SET status='retired', dismissed_at=now() WHERE profile_id=${save.profileId}`;
  const [next] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${save.profileId},${text + ' Again.'}) RETURNING id`;
  for (let i = 0; i < 4; i++) await read('index_embedding'); // This save's, and the pattern's.
  await enqueueDeriveSignals(save.profileId, next!.id, 'created');
  extracted.mockImplementation(async () => draws('I keep an hour open for a change of plan.')); judged.mockClear();
  const free = holdDuringNext(save.profileId, 2_500);
  try { expect(await read('derive_signals')).toMatchObject({ succeeded: 1 }); } finally { await free(); }
  expect(judged).toHaveBeenCalledOnce();
}, 30_000);

it('reads a review answer again by itself when the other job changed what it had read', async () => {
  const save = await saved(), id = await answered(save), free = holdDuringNext(save.profileId, 1_000, true);
  try { expect(await read('derive_review_answer')).toMatchObject({ retried: 1, failed: 0 }); } finally { await free(); }
  expect(await job(id)).toEqual({ status: 'pending', last_error: 'inputs_moved' });
  expect(await read('derive_review_answer')).toMatchObject({ succeeded: 1 }); expect(await signs(save.profileId)).toHaveLength(1);
}, 30_000);

it.each([null, 'retryable', 'permanent'])('brings back what a worker died on, on its last try, whatever was written of it before: %s', async disposition => {
  const save = await saved();
  await t.sql`UPDATE background_jobs SET status='running', attempts=3, locked_at=now()-interval '3 days', payload=payload||${JSON.stringify(disposition ? { failureDisposition: disposition } : {})}::text::jsonb WHERE id=${save.jobId}`;
  expect(await settleAbandonedExhaustedLeases(getDb(), new Date())).toBe(1); expect((await job(save.jobId))!.status).toBe('failed');
  expect(await bringBackUnread(getDb())).toBe(1); expect(await read('derive_signals')).toMatchObject({ succeeded: 1 });
});

it('takes at most ten of one person a day, and stops when the day\'s money is used', async () => {
  const many = await saved(), one = await saved(); await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version`;
  await t.sql`INSERT INTO inspirations(profile_id,text) SELECT ${many.profileId}, ${text}||g FROM generate_series(1,24) g`;
  for (const row of await t.sql`SELECT id FROM inspirations WHERE profile_id=${many.profileId} AND id<>${many.sourceId}`) await enqueueDeriveSignals(many.profileId, row.id, 'created');
  await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version WHERE type='index_embedding'`;
  await t.sql`UPDATE background_jobs SET status='failed', completed_version=0, last_error='embedding_outcome_unknown', created_at=CASE WHEN profile_id=${one.profileId} THEN now()-interval '2 days' ELSE created_at END,
    updated_at=now()-interval '1 day' WHERE type='derive_signals' AND (status='pending' OR profile_id=${one.profileId})`;
  const waiting = async (id: string) => (await t.sql`SELECT count(*)::int n FROM background_jobs WHERE type='derive_signals' AND status='pending' AND profile_id=${id}`)[0]!.n;
  expect(await bringBackUnread(getDb(), new Date(), 45_000)).toBe(4); // The newest four, and the day's money is used.
  expect(await bringBackUnread(getDb(), new Date(), 45_000)).toBe(0); // Also when the same day asks again.
  expect(await bringBackUnread(getDb())).toBe(7); expect([await waiting(many.profileId), await waiting(one.profileId)]).toEqual([10, 1]);
  expect(await bringBackUnread(getDb())).toBe(0);
  await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version WHERE status='pending'`;
  expect(await bringBackUnread(getDb(), day(1))).toBe(10);
}, 60_000);

it('after an outage gives everybody their newest before anybody a second', async () => {
  const people = [await saved(), await saved(), await saved()];
  await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version WHERE type='index_embedding'`;
  /* The first of them made all of theirs last. */
  for (const [at, one] of people.entries()) for (let n = 0; n < 2; n++) {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${one.profileId},${`${text} ${n}`}) RETURNING id`;
    const { jobId } = await enqueueDeriveSignals(one.profileId, row!.id, 'created');
    await t.sql`UPDATE background_jobs SET created_at=now()-${at * 10 - n}*interval '1 minute' WHERE id=${jobId}`;
  }
  await t.sql`UPDATE background_jobs SET status='failed', last_error='embedding_outcome_unknown', updated_at=now()-interval '1 hour' WHERE type='derive_signals'`;
  const had = async () => (await t.sql`SELECT count(*) FILTER (WHERE payload ? 'sweptAgain')::int AS n FROM background_jobs WHERE type='derive_signals' GROUP BY profile_id ORDER BY n`).map(row => row.n);
  expect(await bringBackUnread(getDb(), new Date(), 20_000)).toBe(2); expect(await had()).toEqual([0, 1, 1]);
  await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version WHERE status='pending'`;
  expect(await bringBackUnread(getDb(), day(1), 20_000)).toBe(2); expect(await had()).toEqual([1, 1, 2]);
}, 30_000);

it('spends one day when three sweeps start at once, and a run that finds another at it leaves', async () => {
  const people = [await saved(), await saved()]; await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version`;
  for (const { profileId, sourceId } of people) {
    await t.sql`INSERT INTO inspirations(profile_id,text) SELECT ${profileId}, ${text}||g FROM generate_series(1,20) g`;
    for (const row of await t.sql`SELECT id FROM inspirations WHERE profile_id=${profileId} AND id<>${sourceId}`) await enqueueDeriveSignals(profileId, row.id, 'created');
  }
  await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version WHERE type='index_embedding'`;
  await t.sql`UPDATE background_jobs SET status='failed', last_error='embedding_outcome_unknown', updated_at=now()-interval '1 day' WHERE type='derive_signals' AND status='pending'`;
  const waiting = async () => (await t.sql`SELECT count(*)::int n FROM background_jobs WHERE type='derive_signals' AND status='pending' GROUP BY profile_id`).map(row => row.n);
  const wide = postgres(process.env.DB_CONNECTION_URL!, { max: 4, onnotice: () => {} }), db = drizzle(wide) as unknown as ReturnType<typeof getDb>;
  try {
    await wide.begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended('waka.unread-sweep', 0))`;
      expect(await bringBackUnread(getDb())).toBe(0); expect(await waiting()).toEqual([]);
    });
    const three = (money?: number) => Promise.all([1, 2, 3].map(() => bringBackUnread(db, new Date(), money))).then(all => all.reduce((sum, n) => sum + n, 0));
    expect(await three(70_000)).toBe(7); expect((await waiting()).reduce((sum, n) => sum + n, 0)).toBe(7);
    expect(await three()).toBe(13); expect(await waiting()).toEqual([10, 10]); expect(await three()).toBe(0);
  } finally { await wide.end(); }
}, 60_000);

it('counts a save and its place in the index together: three days, then no more', async () => {
  const save = await saved(true); asked.mockImplementation(async () => { throw Error('Synthetic lost answer'); }); await read('derive_signals');
  const days: number[] = [];
  for (let n = 1; n <= 7; n++) {
    const back = await bringBackUnread(getDb(), day(n)); asked.mockClear();
    if (back) { await read('index_embedding', day(n)); await read('derive_signals', day(n)); }
    if (asked.mock.calls.length) days.push(n);
    await t.sql`UPDATE background_jobs SET updated_at=now() WHERE status='failed'`;
  }
  expect(days).toEqual([1, 2, 3]); expect((await job(save.jobId))!.status).toBe('failed');
}, 40_000);

/** A recording of their own that met a voice model that was gone, as production has them. */
async function recorded(profileId: string, change: Record<string, unknown> = {}, daysAgo = 20) {
  const [source] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES(${profileId},'',now()-${daysAgo}*interval '1 day') RETURNING id`;
  const [file] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status,enrichment_error_reason,created_at)
    VALUES(${profileId},${source!.id},'audio','',${'attachments/' + randomUUID() + '.webm'},'audio/webm','unavailable','transcription_http_404',now()-${daysAgo}*interval '1 day') RETURNING id`;
  if (Object.keys(change).length) await t.sql`UPDATE attachments SET ${t.sql(change)} WHERE id=${file!.id}`;
  return { id: file!.id as string, sourceId: source!.id as string };
}
const recording = async (id: string) => (await t.sql`SELECT a.enrichment_status::text status, j.status::text job FROM attachments a LEFT JOIN background_jobs j ON j.idempotency_key='enrich_attachment:'||a.id::text WHERE a.id=${id}`)[0];

it('writes out a recording that met a voice model that was gone, once, and says nothing new about it', async () => {
  const { profileId } = await saved(); await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version`;
  const lost = await recorded(profileId), gone410 = await recorded(profileId, { enrichment_error_reason: 'transcription_http_410' }, 21);
  const left = [await recorded(profileId, { transcript_correction: 'My own words.' }), await recorded(profileId, { enrichment_error_reason: 'transcription_http_400' }),
    await recorded(profileId, { enrichment_error_reason: 'audio_no_speech' }), await recorded(profileId, {}, 61), await recorded(profileId)];
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${left[4]!.sourceId}`;
  expect(await bringBackUnread(getDb())).toBe(2); expect(await bringBackUnread(getDb())).toBe(0);
  expect([await recording(lost.id), await recording(gone410.id)]).toEqual([{ status: 'pending', job: 'pending' }, { status: 'pending', job: 'pending' }]);
  for (const row of left) expect(await recording(row.id)).toEqual({ status: 'unavailable', job: null });
  heard.mockResolvedValueOnce({ status: 'ready', kind: 'audio_transcription', reason: null, text }).mockResolvedValueOnce({ status: 'unavailable', reason: 'transcription_http_404' });
  expect(await read('enrich_attachment')).toMatchObject({ succeeded: 1 }); expect(await read('enrich_attachment')).toMatchObject({ succeeded: 1 });
  expect((await recording(lost.id))!.status).toBe('ready');
  const asks = (await t.sql`SELECT DISTINCT type::text FROM background_jobs WHERE status='pending'`).map(row => row.type);
  expect(asks).toContain('derive_signals'); expect(asks).not.toContain('react_to_save'); expect(asks).not.toContain('generate_hunch');
  await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version WHERE status='pending'`;
  for (const n of [1, 2]) expect(await bringBackUnread(getDb(), day(n))).toBe(0); // Gone again: told, not tried for ever.
}, 40_000);

it('tries a recording another day only when nobody answered, three days at most', async () => {
  const { profileId } = await saved(); await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version`;
  const lost = await recorded(profileId); heard.mockResolvedValue({ status: 'failed', reason: 'transcription_http_503' });
  for (const n of [1, 2, 3, 4]) {
    expect(await bringBackUnread(getDb(), day(n)), `day ${n}`).toBe(n < 4 ? 1 : 0);
    if (n < 4) { expect(await read('enrich_attachment', day(n))).toMatchObject({ failed: 1 }); expect(heard).toHaveBeenCalledTimes(n); }
  }
  expect((await recording(lost.id))!.status).toBe('failed');
}, 40_000);

it('takes at most five recordings of one person a day, inside the same money', async () => {
  const { profileId } = await saved(), other = await saved(); await t.sql`UPDATE background_jobs SET status='succeeded', completed_version=request_version`;
  for (let n = 0; n < 7; n++) await recorded(profileId, {}, 10 + n);
  await recorded(other.profileId, {}, 30);
  expect(await bringBackUnread(getDb(), new Date(), 130_000)).toBe(3); expect(await bringBackUnread(getDb(), new Date(), 130_000)).toBe(0);
  expect(await bringBackUnread(getDb())).toBe(3); // Two more of theirs, and the other person's.
  expect((await t.sql`SELECT count(*)::int n FROM background_jobs WHERE type='enrich_attachment' AND status='pending' AND profile_id=${profileId}`)[0]!.n).toBe(5);
}, 40_000);

it('waits only for a held row, and only so often', async () => {
  const busy = Object.assign(Error('held'), { code: '55P03' }), run = vi.fn(async () => { throw busy; }), other = vi.fn(async () => { throw Error('other'); });
  await expect(whileBusy(run, [1, 1])).rejects.toBe(busy); expect(run).toHaveBeenCalledTimes(3);
  await expect(whileBusy(other, [1, 1])).rejects.toThrow('other'); expect(other).toHaveBeenCalledOnce();
});
