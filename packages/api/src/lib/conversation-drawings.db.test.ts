/** A WAKA REPLY, SEEN AS A PICTURE (founder, 2026-12-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider's `answerConversation`
 * and `drawSave` (the outside calls: recorded fakes, never a live model) and
 * the route's `authMiddleware` (a fixture owner). The rows, the triggers, the
 * queue, the reply's own gates and citations, the drawing's gates, the routes,
 * the day's limit and the export run on real disposable SQL. */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createConversationRoutes } from '../routes/conversations.js';
import { loadTalkDrawingInput, writeTalkDrawing } from './conversation-drawings.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type ConversationReplyInput, type ConversationReplyResult, type ModelProvider, type RawDrawing, type SaveDrawingInput, type SaveDrawingResult } from './model-provider.js';
import { assembleProfileExport } from './profile-export.js';
import { drainBackgroundJobs } from './queue.js';
import { SAVE_DRAWINGS_PER_DAY } from './save-drawings.js';

let t: TestDatabase, originalUrl: string, sequence = 0;
const draw = vi.fn<(input: SaveDrawingInput) => Promise<SaveDrawingResult>>(), reply = vi.fn<(input: ConversationReplyInput) => Promise<ConversationReplyResult>>();
beforeAll(async () => {
  t = await createTestDatabase(); originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl); url.searchParams.set('options', `-c search_path=${t.schemaName}`); process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => {
  await t.truncateAll(); draw.mockReset(); reply.mockReset(); vi.unstubAllEnvs(); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); vi.stubEnv('WAKA_CONVERSATION_REPLIES', '1');
  setDefaultModelProviderForTests({ drawSave: draw, answerConversation: reply } as unknown as ModelProvider);
  reply.mockImplementation(async input => { const at = input.sources.findIndex(row => row.text.includes('spice jars')); return { kind: 'reply', answer: THOUGHT, followUpQuestion: null, citations: at < 0 ? [] : [{ sourceNumber: at + 1, quote: 'left the spice jars open' }] } as never; });
  draw.mockImplementation(async input => answer(input));
});
afterAll(async () => { vi.unstubAllEnvs(); setDefaultModelProviderForTests(null); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

const JARS = 'left the spice jars open and dinner tasted better than any recipe', SAID = 'I followed the curry recipe to the gram again and it came out flat';
const THOUGHT = 'The better dinner came from open jars instead of the recipe.', RULE = 'taste before the recipe says so';
type Message = { id: string; role: string; content: string; picture?: { phase: string; asked?: boolean; drawing?: { first: boolean; sentence: string; from: Array<{ kind: string; id: string; opens: boolean }> } } };
type Body = { phase?: string; seen?: boolean; drawing?: NonNullable<Message['picture']>['drawing']; conversation?: { revision: number; messages: Message[] } };
async function person(type: 'human' | 'agent' = 'human', session: Record<string, unknown> = {}) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`talk-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},${type},'Owner','en-US') RETURNING id`;
  const profileId = profile!.id as string, authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', { sessionId: randomUUID(), account: { id: account!.id as string, email: 'talk@example.test' },
    profile: { id: profileId, accountId: account!.id as string, type, name: 'Owner', preferredLocale: 'en-US' }, ...session } as never); await next(); };
  const app = new Hono<AuthEnv>(); app.route('/api/conversations', createConversationRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const call = async (method: string, path: string, body?: unknown) => { const back = await app.request(`/api/conversations${path}`, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }); return { status: back.status, body: await back.json() as Body }; };
  const save = async (text: string) => (await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},'2026-12-01T00:00:00Z') RETURNING id`)[0]!.id as string;
  const principle = async (statement: string) => (await t.sql`INSERT INTO principles(profile_id,statement,rank,origin,locked_at,created_at) VALUES (${profileId},${statement},${++sequence},'declared','2026-12-02T00:00:00Z','2026-12-02T00:00:00Z') RETURNING id`)[0]!.id as string;
  /** Says one thing in a chat and has it answered. */
  const say = async (content: string, chat?: string) => {
    const id = chat ?? randomUUID(), revision = chat ? (await call('GET', `/${id}`)).body.conversation!.revision : 0;
    if (!chat) await call('POST', '', { id });
    expect((await call('POST', `/${id}/messages`, { id: randomUUID(), content, revision, requestReply: true })).status).toBeLessThan(300);
    await run();
    const messages = (await call('GET', `/${id}`)).body.conversation!.messages;
    return { id, last: messages.at(-1)!, messages, at: `/${id}/messages/${messages.at(-1)!.id}/drawing` };
  };
  return { profileId, accountId: account!.id as string, call, save, principle, say };
}
const run = () => drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 1000) });
const answer = (input: SaveDrawingInput): SaveDrawingResult => {
  const jars = input.known.find(row => row.kind === 'inspiration')?.n, rule = input.known.find(row => row.kind === 'principle')?.n;
  const things: RawDrawing['things'] = [{ id: 'a', words: 'the recipe to the gram' }, ...(jars ? [{ id: 'b', words: 'spice jars left open', n: jars, because: { here: 'recipe', there: 'better than any recipe', fits: 5 } }] : [{ id: 'b', words: 'a flat curry' }]), { id: 'c', words: 'a dinner tasted' },
    ...(rule ? [{ id: 'd', words: 'taste before the recipe', n: rule, because: { here: 'curry recipe', there: 'before the recipe', fits: 5 } }] : [])];
  return { drawing: { arrange: 'meeting', things, links: [{ a: 'a', how: 'leads', b: 'c' }, { a: 'b', how: 'leads', b: 'c' }, ...(rule ? [{ a: 'd', how: 'holds_up' as const, b: 'c' }] : [])], lit: 'c',
    sentence: 'Maybe the gram was exact and nobody had put a spoon in the curry.', question: 'What changes if the curry gets a spoon halfway?' } };
};

it('offers the act under the newest reply, draws it when it is pressed, once, and stands with the chat from then on', async () => {
  const p = await person(), jars = await p.save(JARS), rule = await p.principle(RULE), talk = await p.say(SAID);
  expect(talk.last).toMatchObject({ role: 'assistant', content: THOUGHT, picture: { phase: 'offered', asked: false } });
  expect((await p.call('GET', talk.at)).body).toEqual({ phase: 'none' });
  await run(); expect(draw).not.toHaveBeenCalled();
  expect((await p.call('POST', talk.at)).body).toEqual({ phase: 'drawing' }); expect((await p.call('POST', talk.at)).body).toEqual({ phase: 'drawing' });
  expect((await p.call('GET', `/${talk.id}`)).body.conversation!.messages.at(-1)!.picture).toEqual({ phase: 'drawing' });
  await run(); expect(draw).toHaveBeenCalledTimes(1);
  expect(draw.mock.calls[0]![0]).toMatchObject({ preferredLocale: 'en-US', material: SAID, thought: THOUGHT, known: [{ n: 1, kind: 'inspiration', words: JARS }, { n: 2, kind: 'principle', words: RULE }] });
  const ready = (await p.call('GET', talk.at)).body;
  expect(ready).toMatchObject({ phase: 'ready', drawing: { first: true, from: [{ kind: 'inspiration', id: jars, opens: true }, { kind: 'principle', id: rule, opens: true }] } });
  expect((await p.call('GET', `/${talk.id}`)).body.conversation!.messages.at(-1)!.picture).toEqual(ready);
  expect((await p.call('POST', `${talk.at}/seen`)).body).toEqual({ seen: true });
  expect((await p.call('POST', talk.at)).body.drawing!.first).toBe(false);
  await run(); expect(draw).toHaveBeenCalledTimes(1);
  const exported = await assembleProfileExport(t.db as never, p.profileId) as unknown as { conversationDrawings: Array<{ sentence: string }> };
  expect(exported.conversationDrawings.map(row => row.sentence)).toEqual([ready.drawing!.sentence]);
  /* The next reply reads the same as it would have: a picture is never part of what the writer is told. */
  const next = await p.say('And what about the rice, which I never measure at all', talk.id);
  expect(JSON.stringify(reply.mock.calls.at(-1)![0])).not.toContain('spoon');
  expect(next.last.picture, 'one at a time: nothing is offered right after a picture').toBeUndefined();
  expect(next.messages[1]!.picture!.phase).toBe('ready');
});

it('is asked for by typing it, says so, and only then may follow another picture', async () => {
  const p = await person(); await p.save(JARS); const talk = await p.say(SAID); await p.call('POST', talk.at); await run();
  const next = await p.say('can you draw this?', talk.id);
  expect(next.last.picture).toEqual({ phase: 'offered', asked: true });
  expect(JSON.stringify(reply.mock.calls.at(-1)![0])).toContain('can you draw this?');
  await p.call('POST', next.at); await run();
  expect(draw.mock.calls.at(-1)![0].material).toBe(SAID);
});

it('offers nothing to a goodbye, a nod, a no, a hard day, or a reply that stands on nothing of theirs', async () => {
  const p = await person(); await p.save(JARS);
  for (const said of ['thanks, good night!', 'yeah', 'no', 'my grandmother died and I keep making the curry recipe she liked', 'I had a panic attack over the curry recipe again tonight']) {
    const talk = await p.say(said);
    expect(talk.last.picture, said).toBeUndefined();
    if (talk.last.role !== 'assistant') continue;
    expect((await p.call('POST', talk.at)).body, said).toEqual({ phase: 'none' });
  }
  reply.mockResolvedValue({ kind: 'reply', answer: 'Flat curry usually wants salt instead of more spice.', followUpQuestion: null, citations: [] } as never);
  expect((await p.say(SAID)).last.picture).toBeUndefined();
  await run(); expect(draw).not.toHaveBeenCalled();
  expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='draw_save'`).toHaveLength(0);
});

it('keeps that there is none, or that nothing passed, never offers it again and never pays again', async () => {
  const p = await person(); await p.save(JARS);
  draw.mockResolvedValueOnce({ drawing: null });
  const none = await p.say(SAID); await p.call('POST', none.at); await run();
  draw.mockImplementation(async input => { const said = answer(input); said.drawing!.sentence = THOUGHT; return said; });
  const bad = await p.say(SAID); await p.call('POST', bad.at); await run();
  expect(draw).toHaveBeenCalledTimes(3); expect(draw.mock.calls[2]![0].refused).toBe('said_already');
  for (const talk of [none, bad]) { expect((await p.call('POST', talk.at)).body).toEqual({ phase: 'none' }); expect((await p.call('GET', `/${talk.id}`)).body.conversation!.messages.at(-1)!.picture).toBeUndefined(); }
  await run(); expect(draw).toHaveBeenCalledTimes(3);
  expect(await t.sql`SELECT outcome, sentence, spec FROM conversation_drawings ORDER BY outcome`).toEqual([{ outcome: 'none', sentence: null, spec: null }, { outcome: 'refused', sentence: null, spec: null }]);
});

it('goes with its chat, with any inspiration it was made from, and with a principle it shows', async () => {
  const acts: Array<[string, (jars: string, rule: string, p: Awaited<ReturnType<typeof person>>, chat: string) => Promise<unknown>]> = [
    ['the chat is deleted', (_jars, _rule, p, chat) => p.call('DELETE', `/${chat}`)],
    ['the inspiration changes', jars => t.sql`UPDATE inspirations SET text='other words' WHERE id=${jars}`],
    ['the inspiration leaves memory', jars => t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${jars}`],
    ['the inspiration is deleted', jars => t.sql`DELETE FROM inspirations WHERE id=${jars}`],
    ['an answer is added to it', (jars, _rule, p) => t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p.profileId},${jars},'Q','A')`],
    ['the principle is rewritten', (_jars, rule) => t.sql`UPDATE principles SET statement='another rule' WHERE id=${rule}`],
    ['the principle is disputed', (_jars, rule) => t.sql`UPDATE principles SET state='contested' WHERE id=${rule}`],
    ['the principle is deleted', (_jars, rule) => t.sql`DELETE FROM principles WHERE id=${rule}`],
    ['the account is erased', (_jars, _rule, p) => t.sql`DELETE FROM profiles WHERE id=${p.profileId}`]];
  for (const [why, act] of acts) {
    const p = await person(), jars = await p.save(JARS), rule = await p.principle(RULE), talk = await p.say(SAID); await p.call('POST', talk.at); await run();
    expect(await t.sql`SELECT 1 FROM conversation_drawings WHERE profile_id=${p.profileId}`, why).toHaveLength(1);
    await act(jars, rule, p, talk.id);
    expect(await t.sql`SELECT 1 FROM conversation_drawings WHERE profile_id=${p.profileId}`, why).toHaveLength(0);
  }
});

it("another person's id gives nothing, and the writer is never given another person's things", async () => {
  const p = await person(), other = await person(); await p.save(JARS); await other.save('the spice jars of somebody else entirely, all left open'); await other.principle(RULE);
  const talk = await p.say(SAID), theirs = await other.say(SAID);
  for (const method of ['GET', 'POST']) { expect((await other.call(method, talk.at)).status).toBe(404); expect((await p.call(method, `/${talk.id}/messages/${theirs.last.id}/drawing`)).status).toBe(404); }
  expect((await other.call('POST', `${talk.at}/seen`)).status).toBe(404);
  expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='draw_save'`).toHaveLength(0);
  expect(await loadTalkDrawingInput(t.db as never, other.profileId, talk.id, talk.last.id)).toBeNull();
  expect(await loadTalkDrawingInput(t.db as never, p.profileId, talk.id, theirs.last.id)).toBeNull();
  expect(JSON.stringify((await loadTalkDrawingInput(t.db as never, p.profileId, talk.id, talk.last.id))!.input)).not.toMatch(/somebody else|taste before/u);
  await p.call('POST', talk.at); await run();
  expect((await other.call('GET', talk.at)).body).toEqual({ error: 'Message not found' });
  expect((await other.call('GET', `/${talk.id}`)).status).toBe(404);
  await expect(t.sql`INSERT INTO conversation_drawings(profile_id,conversation_id,message_id,outcome) VALUES (${other.profileId},${talk.id},${talk.last.id},'none')`).rejects.toThrow(/conversation_drawings_message_fk/u);
});

it('never costs a call for an agent, a keeper key, a guest, or with the switch off', async () => {
  const p = await person(); await p.save(JARS); const talk = await p.say(SAID);
  for (const session of [{ keyScoped: true }, { guest: true }]) {
    const app = await person('human', session); expect((await app.call('POST', talk.at)).status).toBeGreaterThanOrEqual(400);
  }
  expect((await (await person('agent')).call('POST', talk.at)).status).toBeGreaterThanOrEqual(400);
  /* A person looking at their agent's own chat is offered nothing there. */
  const [agent] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${p.accountId},'agent','Helper') RETURNING id`;
  await t.sql`UPDATE conversations SET perspective='both', agent_profile_id=${agent!.id} WHERE id=${talk.id}`;
  expect((await p.call('GET', `/${talk.id}`)).body.conversation!.messages.at(-1)!.picture).toBeUndefined(); expect((await p.call('POST', talk.at)).body).toEqual({ phase: 'none' });
  await t.sql`UPDATE conversations SET perspective='mine', agent_profile_id=NULL WHERE id=${talk.id}`;
  vi.stubEnv('WAKA_PICTURES', '0');
  expect((await p.call('GET', `/${talk.id}`)).body.conversation!.messages.at(-1)!.picture).toBeUndefined(); expect((await p.call('POST', talk.at)).body).toEqual({ phase: 'none' });
  expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='draw_save'`).toHaveLength(0);
});

it('shares one limit a day with opened inspirations, offers nothing past it, and a failed call may be asked for again', async () => {
  const p = await person(); await p.save(JARS); const talk = await p.say(SAID);
  draw.mockRejectedValue(new Error('down')); await p.call('POST', talk.at); await run();
  expect((await p.call('GET', talk.at)).body).toEqual({ phase: 'failed' });
  expect((await p.call('GET', `/${talk.id}`)).body.conversation!.messages.at(-1)!.picture).toEqual({ phase: 'offered', asked: false });
  const [job] = await t.sql`SELECT id FROM background_jobs WHERE type='draw_save'`;
  await t.sql`UPDATE background_jobs SET payload=${JSON.stringify({ inspirationId: randomUUID() })}::text::jsonb, idempotency_key='of-an-opened-one' WHERE id=${job!.id}`;
  await t.sql`INSERT INTO background_job_runs(account_id,job_id,attempt,started_at) SELECT ${p.accountId},${job!.id},1,now() - interval '2 hours' FROM generate_series(1,${SAVE_DRAWINGS_PER_DAY - 1})`;
  expect((await p.call('GET', `/${talk.id}`)).body.conversation!.messages.at(-1)!.picture).toBeUndefined();
  const calls = draw.mock.calls.length; expect((await p.call('POST', talk.at)).body).toEqual({ phase: 'none' }); await run(); expect(draw.mock.calls.length).toBe(calls);
});

it('does not store a picture of words that changed, or of a chat deleted, while it was being drawn', async () => {
  for (const change of [(jars: string) => t.sql`UPDATE inspirations SET text='changed meanwhile' WHERE id=${jars}`, (_: string, chat: string) => t.sql`UPDATE conversations SET deleted_at=now() WHERE id=${chat}`]) {
    const p = await person(), jars = await p.save(JARS), talk = await p.say(SAID);
    expect(await writeTalkDrawing(t.db as never, { drawSave: async input => { await change(jars, talk.id); return answer(input); } }, { profileId: p.profileId, conversationId: talk.id, messageId: talk.last.id })).toBe('skipped');
    expect(await t.sql`SELECT 1 FROM conversation_drawings`).toHaveLength(0);
  }
});
