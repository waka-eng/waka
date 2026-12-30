/** THE GUESS COMES AS SOON AS NOTHING ELSE WILL (2026-12-30).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider (the save's own line,
 * always one the checks refuse unless a case says otherwise, the guess and its
 * questions), since no model may be called. Saves, the queue and its worker,
 * the judgement, the locks and the guess are real, on disposable SQL. Time
 * passing is the job's own times moved back. How long a live model takes, and
 * the hosted worker's alarm, are not shown here. */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getDb } from './db.js';
import { setDefaultModelProviderForTests, type HunchInput, type ModelProvider } from './model-provider.js';
import { bringHunchForward, enqueueHunchAfterSave, enqueueSaveReaction, HUNCH_BURST_MS, hunchJobKey, runBackgroundJobWorker } from './queue.js';

let t: TestDatabase, originalUrl: string, profileId: string, tender: boolean | undefined, line: string, anchor: string;
const writeHunch = vi.fn(async (input: HunchInput) => ({ hunch: 'You think best while your feet are moving. Am I close?', inspirationIds: [input.saves[0]!.id] }));
const askNextQuestions = vi.fn(async () => ({ asks: [], answers: [] }));
const reactToSave = vi.fn(async () => ({ line, anchor, connectsTo: [], ...(tender === undefined ? {} : { tender }) }));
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
  await t.truncateAll(); vi.clearAllMocks();
  tender = false; anchor = 'stairs'; line = 'You saved the stairs — nice.';
  setDefaultModelProviderForTests({ writeHunch, askNextQuestions, reactToSave } as unknown as ModelProvider);
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('sooner@example.test') RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human','Reader') RETURNING id`;
  profileId = profile.id as string;
});

/** One save at the app, with the two asks of the save route that matter here, in its one transaction. */
async function appSave(text = 'Took the stairs to think.'): Promise<string> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx.execute<{ id: string }>(sql`INSERT INTO inspirations(profile_id,text) VALUES (${profileId}::uuid,${text}) RETURNING id`);
    await enqueueHunchAfterSave(profileId, tx); await enqueueSaveReaction(profileId, row!.id, tx);
    return row!.id;
  });
}
const drain = () => runBackgroundJobWorker({ limit: 25 });
const job = async () => (await t.sql`SELECT id, status::text, attempts, run_after, started_at FROM background_jobs WHERE idempotency_key=${hunchJobKey(profileId)}`)[0]!;
const dueIn = async () => new Date((await job()).run_after as string).getTime() - Date.now();
const judged = (id: string, yes: boolean | null = false) => t.sql`UPDATE inspirations SET tender=${yes},
  tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${id}) WHERE id=${id}`;
const waits = async () => { expect(await dueIn()).toBeGreaterThan(HUNCH_BURST_MS - 5_000); expect(writeHunch).not.toHaveBeenCalled(); };

it('writes the guess in the same drain when the one save has no line, for no more calls and no more jobs', async () => {
  const id = await appSave();
  await drain();
  expect(reactToSave, 'the line, and the one second asking').toHaveBeenCalledTimes(2);
  expect(writeHunch).toHaveBeenCalledTimes(1);
  expect((await t.sql`SELECT inspiration_ids FROM hunches WHERE profile_id=${profileId} AND status='pending'`).map(row => row.inspiration_ids)).toEqual([[id]]);
  await runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + 10 * HUNCH_BURST_MS) });
  expect(writeHunch, 'and not once more when the burst would have ended').toHaveBeenCalledTimes(1);
  expect(await t.sql`SELECT id FROM background_jobs WHERE type='generate_hunch'`).toHaveLength(1);
});

it('leaves the time alone when the save has a line of its own', async () => {
  line = 'The stairs are where the thinking happens.';
  await appSave(); await drain();
  expect(await t.sql`SELECT line FROM save_reactions`).toHaveLength(1);
  await waits();
});

it('and when its line is kept but not one that is said', async () => {
  await t.sql`UPDATE profiles SET preferred_locale='ko-KR' WHERE id=${profileId}`;
  line = '영화관의 그 몇 초 동안은 아무도 순서를 정하지 않네요.'; anchor = '영화관';
  await appSave('영화관 불이 켜지기 전에 아무도 안 일어나는 몇 초가 좋다');
  await drain();
  expect(await t.sql`SELECT line FROM save_reactions`).toHaveLength(1);
  expect(writeHunch).toHaveBeenCalledTimes(1);
});

it('writes one guess for ten in a row, for the last of them', async () => {
  const ids: string[] = [];
  for (let n = 0; n < 10; n += 1) ids.push(await appSave(`Took the stairs to think, day ${n}.`));
  await drain();
  expect(reactToSave.mock.calls.length).toBeGreaterThanOrEqual(10);
  expect(writeHunch).toHaveBeenCalledTimes(1);
  expect(writeHunch.mock.calls[0]![0].saves[0]!.id).toBe(ids[9]);
  await runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + 10 * HUNCH_BURST_MS) });
  expect(writeHunch).toHaveBeenCalledTimes(1);
});

it('costs one more run at most, however many follow one at a time, and is soon again after a rest', async () => {
  await appSave(); await drain();
  expect(writeHunch).toHaveBeenCalledTimes(1);
  for (let n = 0; n < 3; n += 1) { await appSave(`Walked to the station, day ${n}.`); await drain(); }
  expect(writeHunch, 'one was written a moment ago').toHaveBeenCalledTimes(1);
  expect(await dueIn()).toBeGreaterThan(HUNCH_BURST_MS - 5_000);
  await runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + HUNCH_BURST_MS + 1_000) });
  expect(writeHunch).toHaveBeenCalledTimes(2);
  await t.sql`UPDATE background_jobs SET started_at = now() - interval '1 minute' WHERE type='generate_hunch'`;
  await appSave('Left the car at home again.'); await drain();
  expect(writeHunch).toHaveBeenCalledTimes(3);
});

it('does nothing for a save that is not the newest any more', async () => {
  const first = await appSave(), second = await appSave('Walked to the station in the quiet.');
  await judged(first); await judged(second);
  expect(await bringHunchForward(profileId, first)).toBe(false);
  await waits();
  expect(await bringHunchForward(profileId, second)).toBe(true);
});

it('does nothing when a newer save asks while it waits for the row', async () => {
  const first = await appSave(); await judged(first);
  let pull: Promise<boolean> | undefined;
  await t.sql.begin(async (tx) => {
    /* The newer save, as its transaction stands before it is kept: nobody else can see it yet. */
    await tx`INSERT INTO inspirations(profile_id,text) VALUES (${profileId},'Walked to the station in the quiet.')`;
    await tx`UPDATE background_jobs SET request_version = request_version + 1 WHERE idempotency_key=${hunchJobKey(profileId)}`;
    pull = bringHunchForward(profileId, first);
    for (let n = 0; ; n += 1) {
      const [row] = await tx`SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`;
      if (row!.n) break;
      if (n > 200) throw new Error('it never waited');
      await new Promise(done => setTimeout(done, 20));
    }
  });
  expect(await pull).toBe(false);
  await waits();
});

it('never moves one that waits for a retry, a hold or the next hour', async () => {
  const id = await appSave(); await judged(id);
  const row = await job();
  for (const [name, change] of Object.entries({
    retry: t.sql`attempts = 1, last_error = 'a model did not answer', run_after = now() + interval '10 seconds'`,
    'held after a claim': t.sql`last_error = 'held', run_after = now() + interval '10 seconds'`,
    'the next hour': t.sql`run_after = now() + interval '40 minutes'`,
    'running now': t.sql`status = 'running', locked_at = now(), attempts = 1`,
  })) {
    await t.sql`UPDATE background_jobs SET status='pending', attempts=0, last_error=NULL, locked_at=NULL WHERE id=${row.id}`;
    await t.sql`UPDATE background_jobs SET ${change} WHERE id=${row.id}`;
    const before = await job();
    expect(await bringHunchForward(profileId, id), name).toBe(false);
    expect(await job(), name).toEqual(before);
  }
});

it('and one whose hour is used up is put off at the claim, not written', async () => {
  const id = await appSave(); await judged(id);
  await t.sql`UPDATE background_jobs SET status='succeeded' WHERE type='react_to_save'`;
  const [{ id: accountId }] = await t.sql`SELECT account_id AS id FROM profiles WHERE id=${profileId}` as unknown as [{ id: string }];
  await t.sql`INSERT INTO background_job_runs(account_id, job_id, request_version, attempt, started_at)
    SELECT ${accountId}, ${(await job()).id}, 1, n, now() - interval '20 minutes' + n * interval '1 second' FROM generate_series(1, 60) AS n`;
  expect(await bringHunchForward(profileId, id)).toBe(true);
  await drain();
  expect(writeHunch).not.toHaveBeenCalled();
  expect(await dueIn()).toBeGreaterThan(10 * 60_000);
});

it.each([['no reader said', undefined, 'Took the stairs to think.'], ['a reader said yes', true, 'Took the stairs to think.'], ['they do not want to live', false, 'I want to die.']] as const)('nothing comes sooner when %s', async (_name, said, text) => {
  tender = said;
  await appSave(text); await drain();
  await waits();
});

it('nor for a save judged for other words than it has now', async () => {
  const id = await appSave(); await judged(id);
  await t.sql`UPDATE inspirations SET tender_revision = tender_revision - 1 WHERE id=${id}`;
  expect(await bringHunchForward(profileId, id)).toBe(false);
  await waits();
});

it('nor while home is still, for an ordinary save made after', async () => {
  await appSave('I want to die.'); await appSave(); await drain();
  await waits();
});

it('a worker that dies after the refusal leaves the guess its old time', async () => {
  await appSave();
  const db = getDb(), execute = db.execute.bind(db);
  const spy = vi.spyOn(db, 'execute').mockImplementation(((query: { queryChunks?: unknown[] }) => {
    if (JSON.stringify(query.queryChunks ?? '').includes('AS job SET run_after = ') && JSON.stringify(query.queryChunks).includes('asked.request_version')) return Promise.reject(new Error('gone'));
    return execute(query as never);
  }) as never);
  await drain(); spy.mockRestore();
  expect((await t.sql`SELECT status::text FROM background_jobs WHERE type='react_to_save'`)[0]!.status, 'the save is answered as before').toBe('succeeded');
  await waits();
  await runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + HUNCH_BURST_MS + 1_000) });
  expect(writeHunch).toHaveBeenCalledTimes(1);
});
