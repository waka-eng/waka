/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies owned
 * sessions (the person, a keeper key, an agent) and `ModelProvider` returns
 * scripted questions (the fake model; no paid provider, no key). Real routes,
 * SQL predicates, foreign keys and gates run on a disposable local schema.
 *
 * A held principle's page leads on with the person's own next question, as a
 * line's does. Held here: only for a principle they HOLD, two at a time, once
 * for its words; a press is answered at once; the chat that stands is gone on
 * with; the words go when the principle or its save does; and NO read but the
 * owner's own ever carries them.
 *
 * NOT SHOWN HERE: what a real model writes. The questions are hand-written. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getDb } from '../lib/db.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { ConversationOpenerInput, ModelProvider, NextQuestionsResult } from '../lib/model-provider.js';
import { openingSubjectHash, OPENING_PRINCIPLES_PER_RUN, writeChatOpenings } from '../lib/chat-openings.js';
import { openerSavesFor, openerWork } from '../lib/conversation-replies.js';
import { readSharedPrinciples, sharePrinciple } from '../lib/cohort-principles.js';
import { eraseAccount } from '../lib/account-erasure.js';
import { createConversationRoutes } from './conversations.js';
import { createFeedbackRoutes } from './feedback.js';
import { createPrincipleMarkdownRoute, createPrincipleRoutes } from './principles.js';

let t: TestDatabase; const connection = process.env.DB_CONNECTION_URL!;
const RULE = 'Show the rough version before the tidy one.', SAVE = 'The rough page got the best answer of the week.', OTHER = 'Nobody asked about the parts I had tidied.';
const ASKS = ['Who should see the rough page first?', 'Which parts can stay untidy?'];
const SAID = ['The one whose answer you kept: “the best answer of the week” came from a page that was not ready.', 'The ones nobody looks at. You saved “Nobody asked about the parts”, so those can wait.'];
const quotes = [[SAVE, 'the best answer of the week'], [OTHER, 'Nobody asked about the parts']] as const;
const answered = async (input: ConversationOpenerInput): Promise<NextQuestionsResult> => ({ asks: ASKS, answers: SAID.map((answer, at) => {
  const saveNumber = input.saves.findIndex(save => save.text === quotes[at]![0]) + 1;
  return { answer, citations: saveNumber ? [{ saveNumber, quote: quotes[at]![1] }] : [] }; }) });
const next = vi.fn(answered);
beforeAll(async () => { vi.stubEnv('WAKA_DB_POOL_MAX', '1'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); t = await createTestDatabase(); const url = new URL(connection); url.searchParams.set('options', `-c search_path=${t.schemaName}`); process.env.DB_CONNECTION_URL = url.toString(); });
beforeEach(async () => { await t.truncateAll(); next.mockReset(); next.mockImplementation(answered); vi.stubEnv('WAKA_CONVERSATION_REPLIES', '1'); });
afterAll(async () => { await getDb().$client.end(); vi.unstubAllEnvs(); await t?.cleanup(); process.env.DB_CONNECTION_URL = connection; });

type As = { keyScoped?: true; profileId?: string; type?: 'human' | 'agent' };
async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID() + '@example.test'}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.id},'human','Fixture') RETURNING id`;
  const [session] = await t.sql`INSERT INTO sessions(profile_id,token_hash,expires_at) VALUES(${profile.id},${randomUUID().replaceAll('-', '').padEnd(64, '0')},now()+interval '1 day') RETURNING id`;
  const profileId = profile.id as string, accountId = account.id as string;
  const app = (as: As = {}) => {
    const auth: Parameters<typeof createPrincipleRoutes>[0] = { getDatabase: () => t.db as never, authMiddleware: async (c, go) => {
      c.set('session', { sessionId: session.id as string, account: { id: accountId, email: 'fixture@example.test' }, ...(as.keyScoped ? { keyScoped: true as const } : {}),
        profile: { id: as.profileId ?? profileId, accountId, type: as.type ?? 'human', name: 'Fixture', preferredLocale: 'en-US' } }); await go(); } };
    const hono = new Hono<AuthEnv>();
    hono.route('/principles', createPrincipleRoutes(auth)); hono.route('/principles.md', createPrincipleMarkdownRoute(auth));
    hono.route('/feedback', createFeedbackRoutes(auth)); hono.route('/conversations', createConversationRoutes(auth));
    return hono;
  };
  const send = (method: string, path: string, body?: unknown, as?: As) => app(as).request(path, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  /* A read that broke would hide everything, so none may. */
  const read = async (path = '/principles', as?: As) => { const got = await send('GET', path, undefined, as); expect(got.status, path).toBeLessThan(500); return got.text(); };
  const list = async (path = '/principles') => (JSON.parse(await read(path)) as { principles: Array<{ id: string; statement: string; asks?: string[]; chatId?: string }> }).principles;
  const save = async (text: string) => (await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${profileId},${text}) RETURNING id`)[0].id as string;
  return { profileId, accountId, send, read, list, save };
}
type Person = Awaited<ReturnType<typeof person>>;
let rank = 0;
const on = (yes?: boolean) => yes ? new Date().toISOString() : null;
/** A principle they hold: put in their own words, resting on the saves given. */
async function held(f: Person, statement = RULE, saves: string[] = [], set: { state?: string; locked?: boolean; heldSince?: boolean; unsupported?: boolean } = {}) {
  const [row] = await t.sql`INSERT INTO principles(profile_id,statement,type,origin,rank,state,locked_at,held_since,unsupported_at)
    VALUES(${f.profileId},${statement},'maxim','minted',${++rank},${set.state ?? 'held'},${on(set.locked !== false)}::timestamptz,${on(set.heldSince !== false)}::timestamptz,${on(set.unsupported)}::timestamptz) RETURNING id`;
  for (const id of saves) {
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement,status) VALUES(${f.profileId},${`Pattern ${id}`},'emerging') RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${f.profileId},${f.profileId},${signal.id},${id},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${id}`;
    await t.sql`INSERT INTO principle_signals(principle_id,signal_id,profile_id) VALUES(${row.id},${signal.id},${f.profileId})`;
  }
  return row.id as string;
}
async function one() { const f = await person(), first = await f.save(SAVE), second = await f.save(OTHER), id = await held(f, RULE, [first, second]); return { f, first, second, id }; }
const write = (f: { profileId: string }) => writeChatOpenings(t.db as never, f.profileId, { provider: { askNextQuestions: next } as unknown as ModelProvider, openerSavesFor, openerWork });
const rows = async (f: { profileId: string }) => (await t.sql`SELECT line FROM chat_openings WHERE profile_id=${f.profileId}`).map(row => row.line as string);
const press = async (f: Person, id: string, statement = RULE, content = ASKS[0]!) => {
  const opened = await f.send('POST', '/conversations/opening', { locale: 'en-US', text: statement, source: { kind: 'principle', id } });
  if (opened.status !== 200) return { status: opened.status, chat: null, conversation: null as any };
  const chat = randomUUID(), made = await f.send('POST', '/conversations', { id: chat, opening: (await opened.json() as any).opening.binding, firstMessage: { id: randomUUID(), content, requestReply: true } });
  return { status: made.status, chat, conversation: (await made.json() as any).conversation };
};

it('writes them once from the saves the principle rests on, and its own page is served them', async () => {
  const { f, id } = await one(); await f.save('Show me the rough version of the tidy one.');
  expect(await write(f)).toBe(1);
  expect(next.mock.calls[0]![0].subject).toEqual({ kind: 'principle', text: RULE });
  expect(next.mock.calls[0]![0].saves.map(save => save.text).sort(), 'a save that only shares its words was used').toEqual([OTHER, SAVE].sort());
  expect(await f.list()).toMatchObject([{ id, asks: ASKS }]); expect((await f.list())[0]!.chatId).toBeUndefined();
  expect(await write(f)).toBe(0); expect(next).toHaveBeenCalledTimes(1);
});

it('a pressed question is answered in the press, on the principle; pressed again it goes on there', async () => {
  const { f, id } = await one(); await write(f); next.mockClear();
  const { chat, conversation } = await press(f, id);
  expect(conversation.messages.map((row: any) => [row.role, row.content])).toEqual([['user', ASKS[0]], ['assistant', SAID[0]]]);
  expect(conversation.opening).toMatchObject({ available: true, ask: RULE });
  expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='generate_conversation_reply'`).toHaveLength(0); expect(next).not.toHaveBeenCalled();
  expect((await f.list())[0]).toMatchObject({ id, chatId: chat });
  /* Put in another place, it is the same sentence: the chat still opens on it. */
  await t.sql`UPDATE principles SET rank=rank+500 WHERE id=${id}`;
  expect((await (await f.send('GET', `/conversations/${chat}`)).json() as any).conversation.opening).toMatchObject({ available: true, ask: RULE });
});

it('goes on with a chat begun before questions were written, and spends nothing on a principle already talked about', async () => {
  const { f, id } = await one(), chat = randomUUID();
  await f.send('POST', '/conversations', { id: chat, principleId: id, firstMessage: { id: randomUUID(), content: 'Something of my own.' } });
  expect((await f.list())[0]).toMatchObject({ id, chatId: chat });
  expect(await write(f)).toBe(0); expect(next).not.toHaveBeenCalled();
  await t.sql`UPDATE conversations SET deleted_at=now()`;
  expect((await f.list())[0]!.chatId).toBeUndefined(); expect(await write(f)).toBe(1);
});

it('is only for what they hold: not asked about still, disputed, unsupported, unread, or an agent’s', async () => {
  const f = await person(), save = await f.save(SAVE);
  await held(f, 'Still a question.', [save], { locked: false, heldSince: false });
  await held(f, 'In dispute.', [save], { state: 'contested' });
  await held(f, 'No longer supported.', [save], { unsupported: true });
  await held(f, 'Said yes to, resting on too little.', [save], { locked: false });
  expect(await write(f)).toBe(0);
  const [agent] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${f.accountId},'agent','Helper') RETURNING id`;
  const [own] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${agent.id},${SAVE}) RETURNING id`;
  await held({ ...f, profileId: agent.id as string }, RULE, [own.id as string]);
  expect(await write({ profileId: agent.id as string })).toBe(0);
  expect(next).not.toHaveBeenCalled(); expect(await t.sql`SELECT 1 FROM chat_openings`).toHaveLength(0);
});

it('writes for two in a run and the rest in the next; one with nothing to ask from costs no place', async () => {
  const f = await person(), save = await f.save(SAVE);
  await held(f, 'Zinnias quietly outlast marigolds.');
  for (const n of ['First', 'Second', 'Third']) await held(f, `${n}: ${RULE}`, [save]);
  expect(await write(f)).toBe(OPENING_PRINCIPLES_PER_RUN); expect(next).toHaveBeenCalledTimes(2);
  expect(await write(f)).toBe(1); expect(await write(f)).toBe(0); expect(next).toHaveBeenCalledTimes(3);
});

it('asks at most once more when they break a rule, stores no stand-in, and a silent model fails nothing', async () => {
  const { f } = await one();
  next.mockImplementation(async () => ({ asks: ['Tell me more?', 'Do you want this?'] }));
  expect(await write(f)).toBe(0); expect(next).toHaveBeenCalledTimes(2); expect(await rows(f)).toEqual([]);
  expect((await f.list())[0]!.asks, 'the page keeps the act it had').toBeUndefined();
  next.mockRejectedValue(new Error('Synthetic silence')); await expect(write(f)).resolves.toBe(0);
});

it('they go at once when it is edited, disputed or deleted, and are not kept when that happens while they are written', async () => {
  for (const go of [
    (f: Person, id: string) => f.send('PATCH', `/principles/${id}`, { statement: 'Show the tidy version last.' }),
    (f: Person, id: string) => f.send('DELETE', `/principles/${id}`),
    (f: Person, id: string) => f.send('POST', '/feedback', { targetType: 'principle', targetId: id, value: 'not_true' }),
  ]) {
    const { f, id } = await one(); await write(f); expect(await rows(f)).toEqual([RULE]);
    const done = await go(f, id); expect(done.status, await done.clone().text()).toBeLessThan(300);
    expect(await rows(f)).toEqual([]); expect(await f.read()).not.toContain(ASKS[0]);
    const again = await one(); next.mockImplementationOnce(async input => { await go(again.f, again.id); return answered(input); });
    expect(await write(again.f)).toBe(0); expect(await rows(again.f)).toEqual([]);
  }
});

it('an edited one gets new ones for its new words, and a later run clears what no route did', async () => {
  const { f, id } = await one(); await write(f);
  await t.sql`UPDATE principles SET statement='The rough page goes out first.' WHERE id=${id}`;
  expect((await f.list())[0]!.asks, 'the old wording’s questions were shown').toBeUndefined();
  await write(f); expect(await rows(f)).toEqual(['The rough page goes out first.']);
  await t.sql`DELETE FROM principles WHERE id=${id}`; await write(f); expect(await rows(f)).toEqual([]);
});

it('a save it rests on, left out of memory, hides them at once and the next run removes them; deleted, they are gone', async () => {
  const { f, first, second } = await one(); await write(f);
  next.mockRejectedValue(new Error('Synthetic silence'));
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${first}`;
  expect(await f.read()).not.toContain(ASKS[0]); await write(f); expect(await rows(f)).toEqual([]);
  await t.sql`UPDATE inspirations SET memory_excluded_at=NULL WHERE id=${first}`; next.mockImplementation(answered); await write(f); expect(await rows(f)).toEqual([RULE]);
  await t.sql`DELETE FROM inspirations WHERE id=${second}`; expect(await rows(f)).toEqual([]);
});

it('a pass over a reading leaves them, and an early guess or a save’s own are not taken for one', async () => {
  const { f, first } = await one(); await write(f);
  for (const [kind, key] of [['hunch', ''], ['inspiration', first]] as const) await t.sql`INSERT INTO chat_openings(profile_id,subject_hash,line,asks,inspiration_id) VALUES(${f.profileId},${openingSubjectHash(kind, key, 'A guess.')},'A guess.',${JSON.stringify(ASKS)}::jsonb,${first})`;
  await write(f); expect((await rows(f)).sort()).toEqual(['A guess.', 'A guess.', RULE]);
});

it('erasing the account leaves none', async () => {
  const { f } = await one(), stays = await one(); await write(f); await write(stays.f);
  await eraseAccount(f.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });
  expect(await rows(f)).toEqual([]); expect(await rows(stays.f)).toEqual([RULE]);
});

it('no read but the owner’s own at their own app carries a question, an answer or the chat', async () => {
  const { f, id } = await one(); await write(f); await press(f, id); await held(f, 'Leave one line unfinished.');
  const [agent] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${f.accountId},'agent','Helper') RETURNING id`;
  const secret = (text: string) => { for (const words of [...ASKS, ...SAID, '"asks"', '"chatId"']) expect(text).not.toContain(words); };
  expect(await f.read()).toContain(ASKS[0]); expect(await f.read('/principles?proposed=1')).toContain(ASKS[0]);
  expect(await f.read(), 'the answers are served by no principle read').not.toContain(SAID[0]);
  for (const as of [{ keyScoped: true }, { profileId: agent.id as string, type: 'agent' }] as As[]) for (const path of ['/principles', '/principles?proposed=1', `/principles?profile=${f.profileId}`, '/principles.md', `/principles.md?profile=${f.profileId}`]) secret(await f.read(path, as));
  /* The key reads the same sentence, and only the sentence; an agent is not let in to it at all. */
  expect(await f.read('/principles', { keyScoped: true })).toContain(RULE); expect(await f.read('/principles.md')).toContain(RULE);
  secret(await f.read('/principles.md')); secret(await f.read(`/principles?profile=${agent.id}`));
  const order = (await f.list()).map(row => row.id).reverse();
  secret(await (await f.send('POST', '/principles/reorder', { order })).text());
});

it('a classmate it is shared with gets the sentence alone', async () => {
  const { f, id } = await one(), mate = await one(); await write(f); await write(mate.f); await press(f, id);
  const [group] = await t.sql`INSERT INTO groups(name,join_code,kind) VALUES('Fixture cohort',${'ASK' + randomUUID().slice(0, 6)},'cohort') RETURNING id`;
  for (const [who, principleId] of [[f, id], [mate.f, mate.id]] as const) {
    await t.sql`INSERT INTO group_members(group_id,profile_id,role) VALUES(${group.id},${who.profileId},'member')`;
    const [own] = await t.sql`SELECT statement_revision::text AS revision FROM principles WHERE id=${principleId}`;
    expect(await sharePrinciple(t.db as never, { groupId: group.id as string, profileId: who.profileId, principleId, statementRevision: own.revision as string, locale: 'en-US' })).toBe('ok');
  }
  const seen = JSON.stringify(await readSharedPrinciples(t.db as never, group.id as string, mate.f.profileId));
  expect(seen).toContain(RULE); for (const words of [...ASKS, ...SAID, 'chatId', 'asks']) expect(seen).not.toContain(words);
});

it('nobody is given another’s, though the principle is the same words, and theirs opens no chat of it', async () => {
  const { f, first, id } = await one(), other = await one(); await write(f); await press(f, id);
  /* The other's own key, in this person's rows: only the profile in the query tells them apart. */
  await t.sql`INSERT INTO chat_openings(profile_id,subject_hash,line,asks,inspiration_id) VALUES(${f.profileId},${openingSubjectHash('principle', other.id, RULE)},${RULE},${JSON.stringify(ASKS)}::jsonb,${first})`;
  expect((await other.f.list())[0]).not.toHaveProperty('asks'); expect((await other.f.list())[0]).not.toHaveProperty('chatId');
  expect(await other.f.read(`/principles?profile=${f.profileId}`)).not.toContain(ASKS[0]);
  expect((await press(other.f, id)).status).toBe(409);
  expect((await press(other.f, other.id)).conversation.messages, 'one person’s answer was said to another').toHaveLength(1);
});
