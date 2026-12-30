/** THE GUESS COMES AS SOON AS NOTHING ELSE WILL (2026-12-30).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider (the save's own line,
 * always one the checks refuse unless a case says otherwise, the guess and its
 * questions), since no model may be called. Saves, the queue and its worker,
 * the judgement, the locks and the guess are real, on disposable SQL. Time
 * passing is the job's own times moved back. How long a live model takes, and
 * the hosted worker's alarm, are not shown here. */
import { sql } from 'drizzle-orm';
import { Hono, type MiddlewareHandler } from 'hono';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { enableFixtureEmbedding2 } from '../../test/helpers/embedding2.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { BackgroundJobHeldError } from './background-job-hold.js';
import { getDb } from './db.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { ensureInspirationEmbedding } from './inspiration-embeddings.js';
import { writeHunchForProfile } from './hunches.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type HunchInput, type ModelProvider } from './model-provider.js';
import { bringHunchForward, enqueueHunchAfterSave, enqueueSaveReaction, HUNCH_BURST_MS, hunchJobKey, runBackgroundJobWorker } from './queue.js';
import { anythingSaid } from './save-moment.js';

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

it('never moves one that waits for a retry, a lock or the next hour', async () => {
  const id = await appSave(); await judged(id);
  const row = await job();
  for (const [name, change] of Object.entries({
    retry: t.sql`attempts = 1, last_error = 'a model did not answer', run_after = now() + interval '10 seconds'`,
    'put off for a lock': t.sql`payload = payload || '{"lockDeferral":{"requestVersion":"1","count":1}}'::jsonb, run_after = now() + interval '10 seconds'`,
    'the next hour': t.sql`run_after = now() + interval '40 minutes'`,
    'running now': t.sql`status = 'running', locked_at = now(), attempts = 1`,
  })) {
    await t.sql`UPDATE background_jobs SET status='pending', attempts=0, last_error=NULL, locked_at=NULL, payload='{"burst":true}' WHERE id=${row.id}`;
    await t.sql`UPDATE background_jobs SET ${change} WHERE id=${row.id}`;
    const before = await job();
    expect(await bringHunchForward(profileId, id), name).toBe(false);
    expect(await job(), name).toEqual(before);
  }
});

it('may move one that is held, which costs a claim that the same reason holds again, and no call', async () => {
  const id = await appSave(); await judged(id); await t.sql`UPDATE background_jobs SET status='succeeded' WHERE type='react_to_save'`;
  const held = (seconds: number) => runBackgroundJobWorker({ limit: 1, now: new Date(Date.now() + HUNCH_BURST_MS + 1_000), onClaimed: async () => { throw new BackgroundJobHeldError(new Date(Date.now() + seconds * 1_000), 'no alarm could be set', 'support'); } });
  await held(30);
  expect(await bringHunchForward(profileId, id), 'the holds there are take thirty seconds').toBe(false);
  await t.sql`UPDATE background_jobs SET run_after = now() + interval '5 seconds' WHERE idempotency_key=${hunchJobKey(profileId)}`;
  expect(await bringHunchForward(profileId, id)).toBe(true);
  await held(30);
  expect(writeHunch).not.toHaveBeenCalled();
  expect(await job()).toMatchObject({ status: 'pending', attempts: 0 });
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

/** What the page is told of a save, by its own route. */
async function onThePage(id: string): Promise<boolean> {
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: randomUUID(), email: 'sooner@example.test' },
      profile: { id: profileId, accountId: randomUUID(), type: 'human', name: 'Reader', preferredLocale: 'en-US' } });
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const told = await (await app.request(`/api/inspirations/${id}/reaction`)).json() as { phase: string; link?: unknown; thought?: unknown; ask?: unknown };
  expect(['ready', 'none']).toContain(told.phase);
  return Boolean(told.link || told.thought || told.ask);
}

it('counts as said what the page shows, and leaves the time alone when an earlier save is shown with no line', async () => {
  await enableFixtureEmbedding2(t, profileId);
  const near = (id: string) => ensureInspirationEmbedding({ db: t.db as never, profileId, inspirationId: id,
    client: { model: EMBEDDING_2_SPACE.id, embed: async () => Array.from({ length: 768 }, (_, n) => n ? 0 : 1) } });
  const agree = async (id: string, said: boolean, name: string) => { expect(await onThePage(id), name).toBe(said); expect(await anythingSaid(getDb(), profileId, id), name).toBe(said); };
  const [old] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},'Stairs clear my head before a talk.', now() - interval '40 days') RETURNING id`;
  await judged(old!.id as string); await near(old!.id as string);
  const id = await appSave(); await near(id); await drain();
  await agree(id, true, 'the earlier save alone');
  await waits();
  await t.sql`DELETE FROM inspirations WHERE id=${old!.id}`;
  await agree(id, false, 'nothing');
  const keep = async (line: string, question: string | null) => { await t.sql`DELETE FROM save_reactions`; await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,question,options,connects_to) VALUES (${profileId},${id},${line},${question},${question ? ['The back ones', 'The front ones'] : []}::text[],'{}')`; };
  await keep('The stairs are where the thinking happens.', null); await agree(id, true, 'its line');
  await keep('The stairs came back three years later.', null); await agree(id, false, 'a line kept and not said');
  await keep('The stairs came back three years later.', 'Which stairs?'); await agree(id, true, 'a question');
});

it('waits while another worker still reads an earlier save that nobody has judged', async () => {
  const hard = await appSave('Nobody came to the table I laid for her this year either.');
  await t.sql`UPDATE background_jobs SET status='running', attempts=1, locked_at=now(), started_at=now() WHERE type='react_to_save'`;
  const id = await appSave(); await drain();
  expect((await t.sql`SELECT tender FROM inspirations WHERE id=${id}`)[0]!.tender).toBe(false);
  await waits();
  await judged(hard, true);
  expect(await bringHunchForward(profileId, id)).toBe(true);
});

it('a painful one whose reader is slower than the burst, then an ordinary one with no line: guessed from the ordinary one alone, at the reading and at the commit', async () => {
  const hard = await appSave('Nobody came to the table I laid for her this year either.');
  await t.sql`UPDATE background_jobs SET status='running', attempts=1, locked_at=now(), started_at=now() WHERE type='react_to_save'`;
  const id = await appSave(); await drain();
  /* Had it slipped into what is written from all the same, its words would not stand at the commit. */
  await writeHunchForProfile(getDb(), { writeHunch: async (input: HunchInput) => {
    await t.sql`UPDATE inspirations SET tender=NULL, tender_revision=NULL WHERE id=${id}`;
    await t.sql`UPDATE background_jobs SET status='running', locked_at=now() WHERE type='react_to_save'`;
    return writeHunch(input);
  } } as unknown as ModelProvider, { profileId });
  const guesses = async () => (await t.sql`SELECT inspiration_ids FROM hunches WHERE profile_id=${profileId} AND status='pending'`).map(row => row.inspiration_ids);
  expect(writeHunch.mock.calls.map(([input]) => input.saves.map(save => save.id))).toEqual([[id]]); expect(await guesses()).toEqual([]);
  await judged(id); await t.sql`UPDATE background_jobs SET status='succeeded', locked_at=NULL WHERE type='react_to_save' AND payload->>'inspirationId'=${id}`;
  await runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + HUNCH_BURST_MS + 1_000) });
  expect(JSON.stringify(writeHunch.mock.calls)).not.toContain(hard); expect(await guesses()).toEqual([[id]]);
});
