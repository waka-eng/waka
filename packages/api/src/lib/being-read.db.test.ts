/** A GUESS NEVER READS WHAT A READER STILL HAS (2026-12-30, `beingRead`). A reading that takes longer than the burst
 * had let an earlier save that spoke of pain, in words no list knows, be written from and shown until its yes came.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider, since no model may be called: the reader of the first save
 * answers when the test lets it, which is the whole case. Saves, triggers, the queue and two workers at once, the
 * judgement, the locks and every reader of saves run on disposable SQL. Not shown: how often a live reader is slow. */
import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createConversationRoutes } from '../routes/conversations.js';
import { requestConversationReplyInTransaction } from './conversation-replies.js';
import { inspirations } from '../db/index.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { mayComeBack } from './brought-back.js';
import { getDb } from './db.js';
import { embeddingInputHash } from './embedding-provider.js';
import { loadDistantPool } from './distant-pairs.js';
import { loadOwnedReadingOriginals } from './reading-originals.js';
import { loadHunchInput, writeHunchForProfile } from './hunches.js';
import { buildCanonicalInspirationEmbeddingInput } from './inspiration-embedding-source.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type HunchInput, type ModelProvider, type SaveReactionInput } from './model-provider.js';
import { enqueueHunchAfterSave, enqueueSaveReaction, HUNCH_BURST_MS, hunchJobKey, runBackgroundJobWorker } from './queue.js';
import { loadSaveReactionInput } from './save-reactions.js';
import { findRelatedInspirations } from './signal-derivation.js';
import { loadLiftable, loadLiftableRead } from './tender.js';
import { stillKept } from './tonight-line.js';

const MODEL = EMBEDDING_2_SPACE.id;
const HARD = 'Nobody came to the table I laid for her this year either.', STAIRS = 'Took the stairs to think.';
let t: TestDatabase, originalUrl: string, profileId: string, letGo: (tender: boolean | undefined) => void, begun: Promise<void>;
const writeHunch = vi.fn(async (input: HunchInput) => ({ hunch: 'You think best while your feet are moving. Am I close?', inspirationIds: [input.saves[0]!.id] }));
beforeAll(async () => {
  vi.stubEnv('WAKA_CONVERSATION_REPLIES', '1'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
  t = await createTestDatabase(); originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl); url.searchParams.set('options', `-c search_path=${t.schemaName}`); process.env.DB_CONNECTION_URL = url.toString();
});
afterAll(async () => { setDefaultModelProviderForTests(null); vi.unstubAllEnvs(); await getDb().$client.end(); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });
beforeEach(async () => {
  await t.truncateAll(); vi.clearAllMocks();
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('being-read@example.test') RETURNING id`;
  profileId = (await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account!.id},'human','Reader') RETURNING id`)[0]!.id as string;
  let start: () => void; begun = new Promise(done => { start = done; });
  const answered = new Promise<boolean | undefined>(done => { letGo = done; });
  /* Its line is one the checks refuse, so the guess is all there is. */
  setDefaultModelProviderForTests({ writeHunch, reactToSave: async (input: SaveReactionInput) => {
    let tender: boolean | undefined = false;
    if (input.save.material.includes('the table')) { start(); tender = await answered; }
    return { line: 'You saved this — nice.', anchor: 'this', connectsTo: [], ...(tender === undefined ? {} : { tender }) };
  } } as unknown as ModelProvider);
});
async function appSave(text: string): Promise<string> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx.execute<{ id: string }>(sql`INSERT INTO inspirations(profile_id,text) VALUES (${profileId}::uuid,${text}) RETURNING id`);
    await enqueueHunchAfterSave(profileId, tx); await enqueueSaveReaction(profileId, row!.id, tx);
    return row!.id;
  });
}
const afterBurst = () => runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + HUNCH_BURST_MS + 1_000) });
const guesses = async () => (await t.sql`SELECT inspiration_ids FROM hunches WHERE profile_id=${profileId} AND status='pending'`).map(row => row.inspiration_ids as string[]);
const read = () => writeHunch.mock.calls.map(([input]) => input.saves.map(save => save.id));

describe('a reading that takes longer than the burst', () => {
  it.each([['yes', true], ['no', false], ['nothing', undefined]] as const)('alone: no guess while it is read; and when it answers %s', async (_name, tender) => {
    const hard = await appSave(HARD), slow = runBackgroundJobWorker({ limit: 25 }); await begun;
    await afterBurst();
    expect(writeHunch, 'nothing is left, so no call').not.toHaveBeenCalled(); expect(await guesses()).toEqual([]);
    letGo(tender); await slow;
    await afterBurst();
    /* With no judgement it goes by the lists, as it did before. */
    expect(read()).toEqual(tender ? [] : [[hard]]); expect(await guesses()).toEqual(tender ? [] : [[hard]]);
  });

  it.each([['yes', true], ['no', false]] as const)('beside another: only that one is read; and when it answers %s', async (_name, tender) => {
    const hard = await appSave(HARD), slow = runBackgroundJobWorker({ limit: 25 }); await begun;
    const stairs = await appSave(STAIRS);
    await afterBurst();
    expect(read()).toEqual([[stairs]]); expect(await guesses()).toEqual([[stairs]]);
    letGo(tender); await slow; await afterBurst(); await afterBurst();
    expect(read(), 'once more at most').toEqual(tender ? [[stairs]] : [[stairs], [stairs, hard]]);
  });

  it('that ends while the guess is being written asks for one more, and no more', async () => {
    const hard = await appSave(HARD), slow = runBackgroundJobWorker({ limit: 25 }); await begun;
    const stairs = await appSave(STAIRS);
    writeHunch.mockImplementationOnce(async input => { letGo(false); await slow; return { hunch: 'You think best while your feet are moving. Am I close?', inspirationIds: [input.saves[0]!.id] }; });
    await afterBurst(); await afterBurst(); await afterBurst();
    expect(read()).toEqual([[stairs], [stairs, hard]]);
    expect((await t.sql`SELECT payload FROM background_jobs WHERE idempotency_key=${hunchJobKey(profileId)}`)[0]!.payload).not.toHaveProperty('leftOut');
  });

  it('that ends between the two looks is in this guess', async () => {
    const hard = await save(HARD, 5); await reading(hard);
    const told: unknown[] = [];
    await writeHunchForProfile(getDb(), { writeHunch } as unknown as ModelProvider, { profileId, leavesOut: async (ids, nothingElse) => {
      told.push(ids, nothingElse);
      await t.sql`UPDATE inspirations SET tender=false, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${hard}) WHERE id=${hard}`;
    } });
    expect(told, 'and it is taken off again, so its end asks for nothing').toEqual([[hard], true, [], false]); expect(read()).toEqual([[hard]]);
  });

  it('and fails: nothing is said from it until the daily sweep has had it read, and then the guess comes', async () => {
    const hard = await appSave(HARD);
    await t.sql`UPDATE background_jobs SET status='succeeded' WHERE type='react_to_save'`; await reading(hard, 'failed');
    await afterBurst(); await afterBurst();
    expect(writeHunch).not.toHaveBeenCalled(); expect(await guesses()).toEqual([]);
    /* Asked for again, and answered: the last thing any reader's job does. */
    await t.sql`UPDATE inspirations SET tender=false, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${hard}) WHERE id=${hard}`;
    await t.sql`UPDATE background_jobs SET status='pending', attempts=0, run_after=now(), created_at=now() WHERE type='derive_signals'`;
    await afterBurst(); await afterBurst();
    expect(read()).toEqual([[hard]]);
  });

  it('of many brought in, leaves the ones read before them to guess from', async () => {
    const before = await save(STAIRS, 90), many: string[] = [];
    for (let n = 0; n < 25; n += 1) { const id = await save(`A note brought in, number ${n}.`, 30 - n); await reading(id, 'pending'); many.push(id); }
    const leftOut: string[] = [];
    expect((await loadHunchInput(t.db as never, profileId, false, leftOut))?.saves.map(row => row.id)).toEqual([before]);
    expect(leftOut).toEqual(many.slice(-10).reverse());
  });

  it('and words changed while a guess is written from them are not guessed from', async () => {
    const stairs = await appSave(STAIRS); await t.sql`UPDATE background_jobs SET status='succeeded' WHERE type='react_to_save'`;
    writeHunch.mockImplementationOnce(async () => {
      await t.sql`UPDATE inspirations SET text=${HARD} WHERE id=${stairs}`; await reading(stairs);
      return { hunch: 'You think best while your feet are moving. Am I close?', inspirationIds: [stairs] };
    });
    await afterBurst();
    expect(await guesses()).toEqual([]);
  });
});

const reading = (id: string, status = 'running') => t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,idempotency_key,locked_at,run_after)
  VALUES (${profileId},'derive_signals',${JSON.stringify({ inspirationId: id })}::text::jsonb,${status}::background_job_status,${`derive_signals:${id}`},${status === 'running' ? new Date().toISOString() : null}::timestamptz, now() + interval '1 hour')`;
const save = async (text: string, minutes: number) => (await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},now() - ${minutes} * interval '1 minute') RETURNING id`)[0]!.id as string;

/** What a reply to these words would stand on, as the press writes it down. */
async function replyInput(words: string): Promise<string> {
  const [conversation, message] = [randomUUID(), randomUUID()];
  await t.sql`DELETE FROM conversations`;
  await t.sql`INSERT INTO conversations(id,profile_id,revision) VALUES (${conversation},${profileId},1)`;
  await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content,created_at) VALUES (${message},${profileId},${conversation},1,'user',${words},${new Date().toISOString()}::timestamptz)`;
  await t.db.transaction(tx => requestConversationReplyInTransaction(tx as never, profileId, conversation, { messageId: message, afterRequestId: null }));
  return JSON.stringify((await t.sql`SELECT context_sources FROM conversation_reply_requests WHERE conversation_id=${conversation}`)[0]!.context_sources);
}
/** Every other place that writes from saves with nobody asking. */
const PLACES: Record<string, (id: string) => Promise<boolean>> = {
  'the early thought': async id => Boolean((await loadHunchInput(t.db as never, profileId))?.saves.some(row => row.id === id)),
  'the line of a save made after it': async id => {
    const own = await save('Walked to the station in the quiet.', 0);
    const input = (await loadSaveReactionInput(t.db as never, profileId, own, async () => ({ older: [], near: [{ id, createdAt: new Date(Date.now() - 60_000), similarity: 1 }] }) as never))!;
    return JSON.stringify([input.input, input.candidates]).includes(id);
  },
  'brought into a chat after a nod': async id => (await replyInput('Yeah.')).includes(id),
  'a line across many, a principle, and the week': async id => (await loadLiftableRead(t.db as never, profileId, [id])).has(id),
  'brought back at home': async id => (await t.db.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.id, id), mayComeBack(profileId)))).length > 0,
  'beside another while signals are read': async id => {
    const vector = Array.from({ length: 768 }, (_, at) => at ? 0 : 1), rows = await t.sql`SELECT text, kind FROM inspirations WHERE id=${id}`;
    const hash = embeddingInputHash(MODEL, buildCanonicalInspirationEmbeddingInput({ text: rows[0]!.text as string, kind: rows[0]!.kind as never, reflections: [], attachments: [] }));
    await t.sql`INSERT INTO inspiration_embeddings(profile_id,inspiration_id,model,input_scope,dimensions,input_hash,embedding) VALUES (${profileId},${id},${MODEL},'personal',768,${hash},${JSON.stringify(vector)}::text::jsonb) ON CONFLICT DO NOTHING`;
    return (await findRelatedInspirations(t.db as never, { profileId, inspirationId: randomUUID(), model: MODEL, embedding: vector } as never)).some(row => row.id === id);
  },
  'put beside a far one': async id => (await loadDistantPool(t.db as never, profileId)).saves.some(row => row.id === id),
  'under a principle': async id => (await loadOwnedReadingOriginals(t.db as never, profileId, [id])).length > 0,
  'under the line of an evening, or of a week': id => stillKept(t.db as never, profileId, [id]),
  'a question that opens the chat': async id => {
    const [account] = await t.sql`SELECT account_id AS id FROM profiles WHERE id=${profileId}`, app = new Hono<AuthEnv>(), chat = randomUUID();
    app.route('/chats', createConversationRoutes({ getDatabase: () => t.db as never, now: () => new Date(), authMiddleware: (async (c: { set: (key: string, value: unknown) => void }, next: () => Promise<void>) => {
      c.set('session', { sessionId: randomUUID(), account: { id: account!.id, email: 'being-read@example.test' }, profile: { id: profileId, accountId: account!.id, type: 'human', name: 'Reader', preferredLocale: 'en-US' } }); await next();
    }) as never } as never));
    /* The same thing opened twice goes on with the first chat. */
    await t.sql`DELETE FROM conversations`;
    const made = await app.request('/chats', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: chat, inspirationId: id, requestOpener: true }) });
    expect([200, 409]).toContain(made.status);
    return made.status === 200 && (await t.sql`SELECT 1 FROM conversation_reply_requests WHERE conversation_id=${chat}`).length > 0;
  },
};
it.each(Object.entries(PLACES))('%s: not while it is read, and as before when that is over or was never begun', async (_name, lifted) => {
  const id = await save(HARD, 5);
  expect(await lifted(id), 'nobody reads it: the lists decide').toBe(true);
  for (const status of ['pending', 'running', 'failed']) {
    await t.sql`DELETE FROM background_jobs WHERE type='derive_signals'`; await reading(id, status);
    expect(await lifted(id), status).toBe(false);
  }
  await t.sql`UPDATE inspirations SET tender=false, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${id}) WHERE id=${id}`;
  expect(await lifted(id), 'judged no, read once more').toBe(true);
  await t.sql`UPDATE inspirations SET tender=NULL, tender_revision=NULL WHERE id=${id}`;
  expect(await lifted(id)).toBe(false);
  await t.sql`UPDATE background_jobs SET status='succeeded', locked_at=NULL WHERE type='derive_signals'`;
  expect(await lifted(id), 'it ended, and its answer did not say').toBe(true);
  await t.sql`UPDATE background_jobs SET status='failed', updated_at='2026-12-20' WHERE type='derive_signals'`;
  expect(await lifted(id), 'one that failed before anybody was asked').toBe(true);
  expect((await loadLiftable(t.db as never, profileId, [id])).has(id), 'its own page is another matter').toBe(true);
});
