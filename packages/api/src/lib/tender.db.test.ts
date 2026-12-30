/** WHAT WAKA LEAVES ALONE (2026-12-29, `tender.ts`): the judgement in the
 * calls already made, what is kept, and that the answer which says yes is quiet.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider (`reactToSave`,
 * `extractSignalCandidates`: scripted answers, no live model) and the route's
 * `authMiddleware` (a fixture owner). The columns, the triggers, the queue, the
 * gates, the routes and the stored lines run on real disposable SQL. */
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { Hono, type MiddlewareHandler } from 'hono';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type ModelProvider, type SaveReactionInput, type SaveReactionResult } from './model-provider.js';
import { drainBackgroundJobs } from './queue.js';
import { recordSaveMoment } from './save-moment.js';
import { readSaveReaction, writeSaveReaction } from './save-reactions.js';
import { deriveSignalsForInspiration } from './signal-derivation.js';
import { keepTender, tenderAmong, letGoOfListed } from './tender.js';

let t: TestDatabase, originalUrl: string, sequence = 0;
const react = vi.fn<(input: SaveReactionInput) => Promise<SaveReactionResult>>();
const LINE = { line: 'Maybe the shed needs a stool before it needs shelves.', anchor: 'shed', connectsTo: [] };

beforeAll(async () => {
  t = await createTestDatabase();
  originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => { await t.truncateAll(); react.mockReset(); setDefaultModelProviderForTests({ reactToSave: react } as unknown as ModelProvider); });
afterAll(async () => { setDefaultModelProviderForTests(null); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`tender-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Owner','en-US') RETURNING id`;
  const profileId = profile.id as string;
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account.id as string, email: 'tender@example.test' },
      profile: { id: profileId, accountId: account.id as string, type: 'human', name: 'Owner', preferredLocale: 'en-US' } });
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  return { profileId, app };
}
async function save(profileId: string, text: string, at = new Date().toISOString()) {
  const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${at}::timestamptz) RETURNING id`;
  return row.id as string;
}
const kept = async (id: string) => (await t.sql`SELECT tender, tender_revision::text AS revision FROM inspirations WHERE id=${id}`)[0] as { tender: boolean | null; revision: string | null };
const revision = async (id: string) => (await t.sql`SELECT personal_revision::text AS r FROM inspiration_revisions WHERE inspiration_id=${id}`)[0]!.r as string;
const write = (profileId: string, id: string) => writeSaveReaction(t.db as never, { reactToSave: react }, { profileId, inspirationId: id });
const extracting = (tender: boolean | undefined, statements = [{ statement: 'I keep one chair by the window', quote: 'chair' }]) => vi.fn(async () => ({ statements, category: null, ...(tender === undefined ? {} : { tender }) }));
const derive = (_profileId: string, id: string, extract: ReturnType<typeof extracting>) => deriveSignalsForInspiration({ inspirationId: id } as never, {
  db: t.db as never, modelProvider: { extractSignalCandidates: extract } as never,
  embeddingClient: { model: 'test-embedding', embed: async () => Array.from({ length: 768 }, (_, at) => Number(at === 0)) } as never });

describe('the line after a save', () => {
  it('is not written, and nothing is asked, when the same answer says yes', async () => {
    const { profileId, app } = await person(), id = await save(profileId, 'there were so many shoes by the door that day');
    /* What came with the yes is not read, however well it would have passed. */
    react.mockResolvedValue({ ...LINE, anchor: 'shoes', line: 'Maybe the shoes by the door say more than the talk did.', tender: true });
    expect(await write(profileId, id)).toBe('left_alone');
    expect(react).toHaveBeenCalledTimes(1);
    expect(await readSaveReaction(t.db as never, profileId, id)).toBeNull();
    expect((await kept(id)).tender).toBe(true);
    /* The bubble: "Saved", and quiet. Nothing is looked for and nothing called the first of its kind. */
    expect(await recordSaveMoment(t.db as never, profileId, id)).toEqual({ outcome: null, link: null });
    expect(await (await app.request(`/api/inspirations/${id}/reaction`)).json()).toEqual({ phase: 'none', still: true });
    /* And it is not asked about again. */
    expect(await write(profileId, id)).toBe('left_alone');
    expect(react).toHaveBeenCalledTimes(1);
  });

  it('is written as before when the answer says no, and that is kept', async () => {
    const { profileId } = await person(), id = await save(profileId, 'cleared out the shed this morning');
    react.mockResolvedValue({ ...LINE, tender: false });
    expect(await write(profileId, id)).toBe('written');
    expect(await kept(id)).toEqual({ tender: false, revision: await revision(id) });
  });

  it('keeps the judgement when the line itself is refused twice', async () => {
    const { profileId } = await person(), id = await save(profileId, 'cleared out the shed this morning');
    react.mockResolvedValue({ line: 'Nice find.', anchor: 'nowhere', connectsTo: [], tender: false });
    expect(await write(profileId, id)).toBe('refused');
    expect((await kept(id)).tender).toBe(false);
  });

  it('is quiet when only the second ask says yes', async () => {
    const { profileId } = await person(), id = await save(profileId, 'cleared out the shed this morning');
    react.mockResolvedValueOnce({ line: 'Nice find.', anchor: 'nowhere', connectsTo: [], tender: false }).mockResolvedValueOnce({ ...LINE, tender: true });
    expect(await write(profileId, id)).toBe('left_alone');
    expect((await kept(id)).tender).toBe(true);
  });

  it('asks no model at all when our own list already says yes', async () => {
    const { profileId } = await person(), id = await save(profileId, 'my dog died');
    expect(await write(profileId, id)).toBe('left_alone');
    expect(react).not.toHaveBeenCalled();
    expect((await kept(id)).tender).toBe(true);
  });

  it('stays not judged when the answer leaves the field out', async () => {
    const { profileId } = await person(), id = await save(profileId, 'cleared out the shed this morning');
    react.mockResolvedValue(LINE);
    expect(await write(profileId, id)).toBe('written');
    expect((await kept(id)).tender).toBeNull();
  });

  it('is not offered an earlier one of those, and one judged while it writes takes the line with it', async () => {
    const { profileId } = await person(), old = await save(profileId, 'his chair by the window', '2026-12-01'), other = await save(profileId, 'a stool for the porch', '2026-12-02');
    await keepTender(t.db as never, { profileId, inspirationId: old, read: true, listed: false, revision: await revision(old), whole: true });
    const id = await save(profileId, 'cleared out the shed this morning');
    react.mockImplementation(async (input) => {
      expect(input.recent.map(row => row.id)).toEqual([other]);
      await keepTender(t.db as never, { profileId, inspirationId: other, read: true, listed: false, revision: await revision(other), whole: true });
      return { ...LINE, line: 'Maybe the shed wants the porch stool before shelves.', connectsTo: [other], tender: false };
    });
    expect(await write(profileId, id)).toBe('skipped');
    expect(await readSaveReaction(t.db as never, profileId, id)).toBeNull();
  });
});

describe('what is kept', () => {
  const judge = async (profileId: string, id: string, read: boolean | null, more: { whole?: boolean; listed?: boolean; revision?: string } = {}) =>
    keepTender(t.db as never, { profileId, inspirationId: id, read, listed: more.listed ?? false, revision: more.revision ?? await revision(id), whole: more.whole ?? true });

  it('is yes when either says yes, and a yes for the same words is not taken back', async () => {
    const { profileId } = await person(), id = await save(profileId, 'the room is still as it was');
    expect(await judge(profileId, id, true)).toEqual({ yes: true, turned: true });
    expect(await judge(profileId, id, false)).toEqual({ yes: true, turned: false });
    expect(await judge(profileId, id, false, { listed: true })).toEqual({ yes: true, turned: false });
    expect(await judge(profileId, id, false), 'a list that heard it too makes it no less the reader\'s').toEqual({ yes: true, turned: false });
    expect((await kept(id)).tender).toBe(true);
    expect(await tenderAmong(t.db as never, profileId, [id])).toEqual(new Set([id]));
    expect(await tenderAmong(t.db as never, randomUUID(), [id])).toEqual(new Set());
  });

  it('is a yes to everybody while only the list says so, and the reader\'s answer again once the list is put right', async () => {
    const { profileId } = await person(), words = '회의 중간에 좋은 생각이 나면 바로 적어 두자';
    const said = await save(profileId, words), unread = await save(profileId, words), ill = await save(profileId, 'My mom has cancer'), dying = await save(profileId, '나 진짜 죽고 싶어'), reader = await save(profileId, words);
    await judge(profileId, said, false, { listed: true }); await judge(profileId, said, null, { listed: true });
    for (const id of [unread, ill, dying]) await judge(profileId, id, null, { listed: true });
    await judge(profileId, reader, true, { listed: true });
    expect(await tenderAmong(t.db as never, profileId, [said, unread, ill, dying, reader])).toEqual(new Set([said, unread, ill, dying, reader]));
    expect(await letGoOfListed(t.db as never)).toBe(2); expect(react).not.toHaveBeenCalled();
    expect([(await kept(said)).tender, (await kept(unread)).tender], 'what the reader had answered, and not judged').toEqual([false, null]);
    expect(await tenderAmong(t.db as never, profileId, [said, unread, ill, dying, reader]), 'still heard, or the reader\'s own').toEqual(new Set([ill, dying, reader]));
    expect(await letGoOfListed(t.db as never)).toBe(0);
    /* And at its next read, whichever comes first. */
    const again = await save(profileId, words); await judge(profileId, again, false, { listed: true });
    expect(await judge(profileId, again, false)).toEqual({ yes: false, turned: false }); expect((await kept(again)).tender).toBe(false);
    /* An answer given for other words is not brought back. */
    const other = await save(profileId, words); await judge(profileId, other, false, { listed: true });
    await t.sql`UPDATE inspirations SET text='다른 말' WHERE id=${other}`; await letGoOfListed(t.db as never); expect((await kept(other)).tender).toBeNull();
  });

  it('is judged again when the words change: a yes stands until then, and then goes', async () => {
    const { profileId } = await person(), id = await save(profileId, 'the room is still as it was');
    await judge(profileId, id, true);
    await t.sql`UPDATE inspirations SET text='the room gets a new lamp' WHERE id=${id}`;
    expect((await kept(id)).tender).toBe(true);
    expect(await judge(profileId, id, false)).toEqual({ yes: false, turned: false });
    expect(await kept(id)).toEqual({ tender: false, revision: await revision(id) });
  });

  it('of words since changed is not kept, and a no is not settled by half of what was saved', async () => {
    const { profileId } = await person(), id = await save(profileId, 'the room is still as it was'), before = await revision(id);
    await t.sql`UPDATE inspirations SET text='the room gets a new lamp' WHERE id=${id}`;
    await judge(profileId, id, true, { revision: before });
    expect((await kept(id)).tender).toBeNull();
    await judge(profileId, id, false, { whole: false });
    expect((await kept(id)).tender).toBeNull();
    await judge(profileId, id, null);
    expect((await kept(id)).tender).toBeNull();
  });

  it('is in no answer about the save, by any name', async () => {
    const { profileId, app } = await person(), id = await save(profileId, 'the room is still as it was');
    await judge(profileId, id, true);
    for (const path of ['', `/${id}`, `/${id}/reaction`, `/${id}/close`, `/${id}/themes`]) {
      const said = await (await app.request(`/api/inspirations${path}`)).text();
      expect(said, path).not.toMatch(/tender|leftAlone|left_alone/iu);
    }
  });
});

describe('reading a save for patterns', () => {
  it('judges it too, and draws nothing from a yes', async () => {
    const { profileId } = await person(), id = await save(profileId, 'a chair nobody moves');
    const extract = extracting(true);
    expect((await derive(profileId, id, extract)).candidateCount).toBe(0);
    expect((await kept(id)).tender).toBe(true);
    expect(await t.sql`SELECT 1 FROM signals WHERE profile_id=${profileId}`).toHaveLength(0);
  });

  it('marks one that our own lists hear, whatever the reader said, and one that says they do not want to live, which no reader is handed', async () => {
    const { profileId } = await person();
    for (const words of ['My mom has cancer', '아빠가 술만 마시면 때려', '나 진짜 죽고 싶어']) {
      const id = await save(profileId, words); await derive(profileId, id, extracting(false)); expect((await kept(id)).tender, words).toBe(true);
    }
    const exam = await save(profileId, '이 시험 때문에 죽겠다'); await derive(profileId, exam, extracting(false, [])); expect((await kept(exam)).tender).toBe(false);
  });

  it('keeps a no, and an answer without the field leaves it not judged', async () => {
    const { profileId } = await person(), one = await save(profileId, 'a chair by the window'), two = await save(profileId, 'another chair by the window');
    await derive(profileId, one, extracting(false));
    expect((await kept(one)).tender).toBe(false);
    await derive(profileId, two, extracting(undefined, []));
    expect((await kept(two)).tender).toBeNull();
  });

  it('draws nothing when the line after the save had already said yes', async () => {
    const { profileId } = await person(), id = await save(profileId, 'a chair nobody moves');
    await keepTender(t.db as never, { profileId, inspirationId: id, read: true, listed: false, revision: await revision(id), whole: true });
    expect((await derive(profileId, id, extracting(false))).candidateCount).toBe(0);
    expect((await kept(id)).tender).toBe(true);
  });
});

it('the whole way, from the door to the bubble', async () => {
  const { app } = await person();
  react.mockResolvedValue({ ...LINE, tender: true });
  const made = await app.request('/api/inspirations', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() }, body: JSON.stringify({ text: 'so many shoes by the door that day' }) });
  const id = ((await made.json()) as { inspiration: { id: string } }).inspiration.id;
  await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day' WHERE type <> 'react_to_save'`;
  await drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 1000) });
  expect(react).toHaveBeenCalledTimes(1);
  expect(await (await app.request(`/api/inspirations/${id}/reaction`)).json()).toEqual({ phase: 'none', still: true });
  expect((await kept(id)).tender).toBe(true);
});

/* The second connection begins while the first has written and not yet let go, and has to wait for it. */
describe('two at the same moment', () => {
  async function together(first: (tx: never) => Promise<unknown>, second: (db: never) => Promise<unknown>) {
    const name = `tender-${t.schemaName}`, other = postgres(process.env.DB_CONNECTION_URL!, { max: 1, prepare: false, connection: { search_path: t.schemaName, application_name: name } });
    let later: Promise<unknown> | undefined;
    try {
      await t.db.transaction(async tx => {
        await first(tx as never); later = second(drizzle(other) as never); later.catch(() => undefined);
        await vi.waitFor(async () => {
          await tx.execute(sql`SELECT pg_stat_clear_snapshot()`);
          expect((await tx.execute(sql`SELECT wait_event_type AS at FROM pg_stat_activity WHERE application_name=${name}`))[0]?.at).toBe('Lock');
        }, { timeout: 5_000, interval: 20 });
      });
      return await later;
    } finally { await other.end(); }
  }
  const words = async (id: string) => (await t.sql`SELECT tender_text_hash = evidence_text_hash AS own FROM inspirations WHERE id=${id}`)[0]!.own as boolean | null;
  const setUp = async (text: string) => { const { profileId } = await person(), id = await save(profileId, text); return { id, of: { profileId, inspirationId: id, revision: await revision(id), whole: true } }; };

  it("a reader's yes is not written over by the daily sweep", async () => {
    const { id, of } = await setUp('회의 중간에 혹시 좋은 생각이 나면');
    await keepTender(t.db as never, { ...of, read: false, listed: true });
    expect(await together(tx => keepTender(tx, { ...of, read: true, listed: false }), db => letGoOfListed(db))).toBe(0);
    expect((await kept(id)).tender).toBe(true); expect(await words(id), "the reader's, not the list's").toBe(true);
  });
  it.each([['no', false, false], ['no, and the list', false, true], ['nothing, and the list', null, true]] as const)("nor by another reader who says %s", async (_name, read, listed) => {
    const { id, of } = await setUp('a chair nobody moves');
    expect(await together(tx => keepTender(tx, { ...of, read: true, listed: false }), db => keepTender(db, { ...of, read, listed }))).toEqual({ yes: true, turned: false });
    expect((await kept(id)).tender).toBe(true); expect(await words(id), "the reader's, not the list's").toBe(true);
  });
  it('and a yes that comes while a no is being kept still wins', async () => {
    const { id, of } = await setUp('a chair nobody moves');
    expect(await together(tx => keepTender(tx, { ...of, read: false, listed: false }), db => keepTender(db, { ...of, read: true, listed: false }))).toEqual({ yes: true, turned: true });
    expect((await kept(id)).tender).toBe(true);
  });
  it.each([true, false])('an answer (%s) about words being changed at that moment is not kept for the new ones', async read => {
    const { id, of } = await setUp('a chair nobody moves');
    await together(async tx => { await (tx as typeof t.db).execute(sql`UPDATE inspirations SET text='a new lamp' WHERE id=${id}::uuid`); }, db => keepTender(db, { ...of, read, listed: false }));
    expect((await kept(id)).tender).toBeNull();
  });
});
