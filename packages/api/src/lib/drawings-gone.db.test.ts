/** NOTHING IS DRAWN ANY MORE (founder, 2026-12-29: "too many things dont generate
 * a good image to view sinpirations so lets just remove that functionality").
 *
 * REPLACES `save-drawings.db.test.ts` and `conversation-drawings.db.test.ts`.
 * What is left to hold: a drawing asked for before this shipped ends quietly,
 * a page left open is told there is none, and what was drawn stays theirs: in
 * their export, under a chat begun on it, and gone with what it showed.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider, as one that fails the
 * test if it is asked anything, and the routes' `authMiddleware` (a fixture
 * owner). The rows, the triggers, the queue, the routes, the export and the
 * chat opening run on real disposable SQL. */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createConversationRoutes } from '../routes/conversations.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { prepareConversationOpening, resolveConversationOpening } from './conversation-opening.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type ModelProvider } from './model-provider.js';
import { assembleProfileExport } from './profile-export.js';
import { drainBackgroundJobs } from './queue.js';

let t: TestDatabase, originalUrl: string, sequence = 0;
const asked = vi.fn();
beforeAll(async () => {
  t = await createTestDatabase(); originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl); url.searchParams.set('options', `-c search_path=${t.schemaName}`); process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => {
  await t.truncateAll(); asked.mockReset(); vi.unstubAllEnvs(); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
  setDefaultModelProviderForTests(new Proxy({}, { get: (_, method) => method === 'then' ? undefined : (...input: unknown[]) => { asked(method, input); throw new Error('a model was asked'); } }) as ModelProvider);
});
afterAll(async () => { vi.unstubAllEnvs(); setDefaultModelProviderForTests(null); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

const SAVE = 'My grandfather never wrote recipes down. He said the pot tells you.', SENTENCE = 'Maybe the pot was the teacher.';
async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`gone-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},'human','Owner','en-US') RETURNING id`;
  const profileId = profile!.id as string, authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', { sessionId: randomUUID(), account: { id: account!.id as string, email: 'gone@example.test' },
    profile: { id: profileId, accountId: account!.id as string, type: 'human', name: 'Owner', preferredLocale: 'en-US' } } as never); await next(); };
  const app = new Hono<AuthEnv>(), of = { getDatabase: () => t.db as never, authMiddleware };
  app.route('/api/inspirations', createInspirationsRoutes(of)); app.route('/api/conversations', createConversationRoutes(of));
  const call = async (method: string, path: string) => { const back = await app.request(`/api/${path}`, { method }); return { status: back.status, body: await back.json() as { conversation?: { messages: object[] } } }; };
  const save = async (text = SAVE) => (await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${profileId},${text}) RETURNING id`)[0]!.id as string;
  const drawn = async (own: string, shows: string[] = []) => { await t.sql`INSERT INTO save_drawings(profile_id,inspiration_id,outcome,spec,sentence,question,shows) VALUES (${profileId},${own},'drawn','{}'::jsonb,${SENTENCE},'Who asked the pot?',${shows}::uuid[])`; };
  /** A chat of two messages whose reply was seen as a picture. */
  const talk = async (shows: string[] = []) => {
    const [chat] = await t.sql`INSERT INTO conversations(id,profile_id) VALUES (${randomUUID()},${profileId}) RETURNING id`, reply = randomUUID();
    await t.sql`INSERT INTO conversation_messages(profile_id,conversation_id,id,position,role,content) VALUES (${profileId},${chat!.id},${randomUUID()},1,'user','The curry came out flat'),(${profileId},${chat!.id},${reply},2,'assistant','The jars were open last time.')`;
    await t.sql`UPDATE conversations SET revision=2 WHERE id=${chat!.id}`;
    await t.sql`INSERT INTO conversation_drawings(profile_id,conversation_id,message_id,outcome,spec,sentence,question,shows) VALUES (${profileId},${chat!.id},${reply},'drawn','{}'::jsonb,'Perhaps the jars did it.','Which jar?',${shows}::uuid[])`;
    return { id: chat!.id as string, reply };
  };
  return { profileId, call, save, drawn, talk };
}

it('ends a drawing that was still waiting, or half begun, as done: no model, no retry, nothing written', async () => {
  const p = await person(), own = await p.save(), chat = await p.talk();
  await t.sql`DELETE FROM conversation_drawings`;
  await t.sql`INSERT INTO background_jobs(profile_id,type,payload,idempotency_key,max_attempts) VALUES
    (${p.profileId},'draw_save',${JSON.stringify({ inspirationId: own })}::jsonb,'one',1),
    (${p.profileId},'draw_save',${JSON.stringify({ conversationId: chat.id, messageId: chat.reply })}::jsonb,'two',1),
    (${p.profileId},'draw_save','{}'::jsonb,'three',3)`;
  await t.sql`UPDATE background_jobs SET status='running',attempts=1,max_attempts=2,started_at=now()-interval '2 hours',locked_at=now()-interval '1 hour' WHERE idempotency_key='two'`;
  await drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 1000) });
  expect((await t.sql`SELECT idempotency_key AS key,status,last_error FROM background_jobs ORDER BY 1`).map(row => ({ ...row }))).toEqual(['one', 'three', 'two'].map(key => ({ key, status: 'succeeded', last_error: null })));
  expect(asked).not.toHaveBeenCalled();
  expect(await t.sql`SELECT 1 FROM save_drawings UNION ALL SELECT 1 FROM conversation_drawings`).toHaveLength(0);
});

it('tells a page left open that there is none, even where one was drawn, and puts nothing on the queue', async () => {
  const p = await person(), own = await p.save(), chat = await p.talk(); await p.drawn(own);
  for (const at of [`inspirations/${own}/drawing`, `conversations/${chat.id}/messages/${chat.reply}/drawing`]) {
    for (const method of ['POST', 'GET']) expect(await p.call(method, at), `${method} ${at}`).toEqual({ status: 200, body: { phase: 'none' } });
    expect(await p.call('POST', `${at}/seen`)).toEqual({ status: 200, body: { seen: false } });
  }
  const read = await p.call('GET', `conversations/${chat.id}`);
  expect(read.body.conversation!.messages).toHaveLength(2);
  for (const message of read.body.conversation!.messages) expect(message).not.toHaveProperty('picture');
  expect(await t.sql`SELECT 1 FROM background_jobs`).toHaveLength(0);
});

it('keeps what was drawn in the export, until something it shows changes', async () => {
  const p = await person(), own = await p.save(), other = await p.save('Followed the recipe to the gram'); await p.drawn(own, [other]); await p.talk([other]);
  const kept = async () => { const all = await assembleProfileExport(t.db as never, p.profileId) as unknown as Record<string, Array<{ sentence: string }>>; return [all.saveDrawings, all.conversationDrawings].map(rows => rows!.map(row => row.sentence)); };
  expect(await kept()).toEqual([[SENTENCE], ['Perhaps the jars did it.']]);
  await t.sql`UPDATE inspirations SET text='Changed since' WHERE id=${other}`;
  expect(await kept()).toEqual([[], []]);
});

it('goes on opening a chat begun on a drawing with that sentence, and on the inspiration alone once it is gone', async () => {
  const p = await person(), own = await p.save(); await p.drawn(own);
  const binding = await prepareConversationOpening(t.db as never, p.profileId, { locale: 'en-US', text: SAVE, source: { kind: 'inspiration', id: own, drawing: true } });
  expect(await resolveConversationOpening(t.db as never, p.profileId, binding)).toMatchObject({ available: true, ask: SENTENCE });
  await t.sql`DELETE FROM save_drawings`;
  const after = await resolveConversationOpening(t.db as never, p.profileId, binding); expect(after).toMatchObject({ available: true }); expect(after).not.toHaveProperty('ask');
});
