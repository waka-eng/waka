/**
 * WHAT THIS MOCKS, AND WHY (gate G6): the session, through `authMiddleware`; the two calls to a model, with invented
 * answers; and `onceMore` is the real one with a count of the deadlocks it met, so that a good order and a good second
 * try are told apart. The doors, triggers, locks, database and what judges a save are real, on two connections.
 *
 * THE PERSON ALWAYS GETS THEIR ANSWER (2026-12-30). A job claims its work, which holds this person's revision, and then
 * waited for the save; an edit held the save and waited for the revision. Postgres ended one of the two: theirs.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { Hono, type MiddlewareHandler } from 'hono';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import { enqueueDeriveSignals } from '../lib/queue.js';
import { writeSaveReaction } from '../lib/save-reactions.js';
import { deriveSignalsForInspiration } from '../lib/signal-derivation.js';
import { keepLeftAlone } from '../lib/tender-in-reading.js';
import { createInspirationsRoutes } from './inspirations.js';

const met = vi.hoisted(() => ({ deadlocks: 0 }));
vi.mock('../lib/while-busy.js', async (original) => {
  const real = await original<typeof import('../lib/while-busy.js')>();
  return { ...real, onceMore: <T>(run: () => Promise<T>) => real.onceMore(async () => {
    try { return await run(); } catch (error) { if (JSON.stringify([(error as { code?: string }).code, (error as { cause?: { code?: string } }).cause?.code]).includes('40P01')) met.deadlocks += 1; throw error; }
  }) };
});

let t: TestDatabase, other: postgres.Sql, job: ReturnType<typeof drizzle>, originalUrl: string;
beforeAll(async () => {
  vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
  t = await createTestDatabase(); originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl); url.searchParams.set('options', `-c search_path=${t.schemaName}`); process.env.DB_CONNECTION_URL = url.toString();
  other = postgres(url.toString(), { max: 3, prepare: false }); job = drizzle(other);
});
beforeEach(async () => { await t.truncateAll(); met.deadlocks = 0; });
afterAll(async () => { process.env.DB_CONNECTION_URL = originalUrl; vi.unstubAllEnvs(); await other?.end(); await t?.cleanup(); });

const DOORS = ['edit', 'answer', 'take an answer back', 'delete'] as const;
type Tx = Parameters<Parameters<ReturnType<typeof drizzle>['transaction']>[0]>[0];
async function setUp(stood: boolean | null) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES(${`${randomUUID()}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES(${account!.id},'human','Owner','en-US') RETURNING id`;
  const profileId = profile!.id as string;
  const [save] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${profileId},'a chair nobody moves') RETURNING id`, id = save!.id as string;
  const [answer] = await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES(${profileId},${id},'Which chair?','the oak one') RETURNING id`;
  await enqueueDeriveSignals(profileId, id, 'created', t.db as never);
  const revision = (await t.sql`SELECT personal_revision::text AS r FROM inspiration_revisions WHERE inspiration_id=${id}`)[0]!.r as string;
  if (stood !== null) await t.sql`UPDATE inspirations SET tender=${stood}, tender_revision=${revision}::bigint, tender_text_hash=evidence_text_hash WHERE id=${id}`;
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', { sessionId: randomUUID(), account: { id: account!.id, email: 'x@example.test' }, profile: { id: profileId, accountId: account!.id, type: 'human', name: 'Owner', preferredLocale: 'en-US' } } as never); await next(); };
  const app = new Hono<AuthEnv>().route('/s', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware })).onError((error, c) => c.text(error.message, 500));
  const json = (method: string, body?: unknown) => ({ method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const press = { edit: () => app.request(`/s/${id}`, json('PATCH', { text: 'a new lamp' })), answer: () => app.request(`/s/${id}/reflections`, json('POST', { question: 'And why?', answer: 'my own answer' })),
    'take an answer back': () => app.request(`/s/${id}/reflections/${answer!.id}`, json('DELETE')), delete: () => app.request(`/s/${id}`, json('DELETE')) };
  const stands = async (door: typeof DOORS[number]) => {
    const [now] = await t.sql`SELECT text FROM inspirations WHERE id=${id}`, said = (await t.sql`SELECT answer FROM reflections WHERE inspiration_id=${id} ORDER BY created_at`).map(row => row.answer);
    if (door === 'edit') expect(now!.text).toBe('a new lamp'); else if (door === 'answer') expect(said).toContain('my own answer');
    else if (door === 'delete') expect(now).toBeUndefined(); else expect(said).toEqual([]);
  };
  return { profileId, id, revision, press, stands };
}
/** As the queue's own claim does it (`assertBackgroundJobOwnership`). */
async function claim(tx: Tx, profileId: string) {
  await tx.execute(sql`SELECT profile_id FROM generation_revisions WHERE profile_id=${profileId}::uuid FOR UPDATE NOWAIT`);
  await tx.execute(sql`SELECT id FROM background_jobs WHERE profile_id=${profileId}::uuid AND type='derive_signals' FOR UPDATE NOWAIT`);
}
/** They press while this transaction holds what it holds. Comes back once they wait for it, with the answer still to come. */
async function pressed(tx: Tx, press: () => Response | Promise<Response>): Promise<{ status: Promise<number> }> {
  let done = false; const status = Promise.resolve(press()).then(answer => { done = true; return answer.status; });
  await vi.waitFor(async () => {
    const [row] = await tx.execute(sql`SELECT count(*)::int AS n FROM pg_locks l WHERE NOT l.granted AND pg_backend_pid() = ANY(pg_blocking_pids(l.pid))`);
    expect(done || Number(row!.n) > 0).toBe(true);
  }, { timeout: 5_000, interval: 20 });
  return { status };
}

const LINE = { line: 'Maybe the chair waits for somebody.', anchor: 'chair', connectsTo: [] };
type At = { profileId: string; id: string; revision: string };
type Hook = Parameters<typeof keepLeftAlone>[3] & {};
const code = (error: unknown) => (error as { cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code;
const read = (id: string, beforeCommit: Hook, tender: boolean) => deriveSignalsForInspiration({ inspirationId: id } as never, { db: job as never, beforeCommit,
  modelProvider: { extractSignalCandidates: async () => ({ statements: [{ statement: 'I keep one chair by the window', quote: 'chair' }], category: 'home', tender }) } as never,
  embeddingClient: { model: 'test-embedding', embed: async () => Array.from({ length: 768 }, (_, at) => Number(at === 0)) } as never });
/** Every place that judges a save behind a claim, and the last write of the line after one. */
const JOBS: Record<string, (at: At, hook: Hook) => Promise<unknown>> = {
  'reading it for patterns, saying yes': ({ id }, beforeCommit) => read(id, beforeCommit, true),
  'reading it for patterns, saying no': ({ id }, beforeCommit) => read(id, beforeCommit, false),
  'keeping what it drew from it': ({ id }, beforeCommit) => { let at = 0; return read(id, async tx => { if (++at > 1) await beforeCommit(tx); }, false); },
  'the call that writes its line, saying yes': ({ profileId, id }, beforeCommit) => writeSaveReaction(job as never, { reactToSave: async () => ({ ...LINE, tender: true }) } as never, { profileId, inspirationId: id, beforeCommit }),
  'the call that writes its line, saying no': ({ profileId, id }, beforeCommit) => writeSaveReaction(job as never, { reactToSave: async () => ({ ...LINE, tender: false }) } as never, { profileId, inspirationId: id, beforeCommit }),
  'the last write of that line': ({ profileId, id }, beforeCommit) => writeSaveReaction(job as never, { reactToSave: async () => LINE } as never, { profileId, inspirationId: id, beforeCommit }),
  'a reading that names it': ({ profileId, id, revision }, guard) => keepLeftAlone(job as never, profileId, [{ save: { id } as never, revision }], guard),
};

describe.each(Object.keys(JOBS))('%s', name => {
  it.each(DOORS.flatMap(door => [[door, null], [door, false]] as const))('they %s at that moment, and it is there (judged: %s)', async (door, stood) => {
    const at = await setUp(stood); let theirs: { status: Promise<number> } | undefined;
    const ended = await JOBS[name]!(at, async tx => { await claim(tx as never, at.profileId); theirs ??= await pressed(tx as never, at.press[door]); }).catch(error => { if (!theirs) throw error; return code(error); });
    expect(theirs, 'it was pressed').toBeDefined();
    expect(await theirs!.status).toBe(door === 'answer' ? 201 : 200);
    await at.stands(door);
    expect(met.deadlocks, 'by the order, not by a second try').toBe(0); expect(ended).not.toBe('40P01');
  });
});

/* Something nobody thought of: it holds the revision, they press, and then it wants the save. Postgres ends theirs. */
it.each(DOORS)('a deadlock all the same: they %s, once more by itself', async door => {
  const at = await setUp(false); let theirs: { status: Promise<number> } | undefined;
  await job.transaction(async tx => {
    await claim(tx, at.profileId); theirs = await pressed(tx, at.press[door]);
    await tx.execute(sql`SELECT id FROM inspirations WHERE id=${at.id}::uuid FOR UPDATE`);
  });
  expect(await theirs!.status).toBe(door === 'answer' ? 201 : 200); await at.stands(door); expect(met.deadlocks).toBe(1);
});
it('and only once, and only for that', async () => {
  const { onceMore } = await import('../lib/while-busy.js'), fail = (state: string) => vi.fn(async () => { throw Object.assign(new Error(state), { cause: Object.assign(new Error(state), { code: state }) }); });
  const always = fail('40P01'), not = fail('23503');
  await expect(onceMore(always)).rejects.toThrow('40P01'); expect(always).toHaveBeenCalledTimes(2);
  await expect(onceMore(not)).rejects.toThrow('23503'); expect(not).toHaveBeenCalledTimes(1);
});
