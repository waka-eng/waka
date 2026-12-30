/**
 * HELP NEVER WAITS (2026-12-30, `care-now.ts`).
 *
 * An answer in a chat is work for a model, so "나 진짜 죽고 싶어" waited with everything
 * else: until a used-up hour was over, or until a program's month was. Each way an answer
 * can be put off, be late, be refused or fail is walked here, and in each the person is
 * told at once who answers day and night, with nothing asked of a model for it, once.
 * Any other words wait as they did.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `./db.js` binds the queue to a disposable
 * Postgres. The session is a one-line middleware, and the model is a stand-in that
 * counts how often it is asked and can be down. The routes, the queue, the ledger and
 * the ceilings are real. Every line is invented.
 */
import { randomUUID } from 'node:crypto';

import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('./db.js', () => ({ getDb: () => state.db }));
import { createConversationRoutes } from '../routes/conversations.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { CONVERSATION_LIMITS } from './conversation-context.js';
import { HEARD_HURT, helpWhenHurt } from './being-hurt.js';
import { careBeforePuttingOff } from './care-now.js';
import { spendMonth } from './cohort-spend.js';
import type { AuthEnv } from './middleware.js';
import { COHORT_MODEL_CEILING_USD, MODEL_BUDGET_JOBS_PER_ACCOUNT } from './model-budget.js';
import { setDefaultModelProviderForTests, type ModelProvider } from './model-provider.js';
import { drainBackgroundJobs } from './queue.js';

let t: TestDatabase;
const asked = vi.fn();
/** What the stand-in does when a chat's answer is asked of it. */
let model: 'writes' | 'down' = 'writes';
const PLAIN = { kind: 'reply', answer: '작게 시작한 사람은 고칠 곳을 먼저 봐요.', followUpQuestion: null as string | null, citations: [] as unknown[], nextAsks: [] as string[] };
let written = PLAIN;
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db; });
beforeEach(async () => {
  await t.truncateAll(); asked.mockReset(); model = 'writes'; written = PLAIN;
  for (const [name, value] of [['WAKA_BACKGROUND_JOB_AUTODRAIN', '0'], ['WAKA_COHORTS', '1'], ['WAKA_CONVERSATION_REPLIES', '1']] as const) vi.stubEnv(name, value);
  /* whatever is asked of a model is counted, and only a chat's answer is given */
  setDefaultModelProviderForTests(new Proxy({}, { get: (_all, name) => name === 'then' ? undefined : async () => {
    asked(name);
    if (model === 'down') throw new Error('no credit left');
    return written;
  } }) as unknown as ModelProvider);
  for (const how of ['log', 'info', 'warn'] as const) vi.spyOn(console, how).mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); setDefaultModelProviderForTests(null); });
afterAll(async () => { await t?.cleanup(); });

let seq = 0;
async function person() {
  seq += 1;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`care-${seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name, preferred_locale) VALUES (${account!.id}, 'human', '지민', 'ko-KR') RETURNING id`;
  const accountId = account!.id as string, profileId = profile!.id as string;
  const authMiddleware = async (c: { set: (key: 'session', value: never) => void }, next: () => Promise<void>) => {
    c.set('session', { sessionId: 's', account: { id: accountId, email: 'x@example.test' }, profile: { id: profileId, accountId, type: 'human', name: '지민', preferredLocale: 'ko-KR' } } as never);
    await next();
  };
  const deps = { getDatabase: () => t.db as never, authMiddleware: authMiddleware as never };
  const app = new Hono<AuthEnv>().route('/chat', createConversationRoutes(deps)).route('/api/inspirations', createInspirationsRoutes(deps));
  const post = async (path: string, body: unknown) => {
    const res = await app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect(res.status, await res.clone().text()).toBeLessThan(300);
    return res.json();
  };
  const read = async (path: string) => { const res = await app.request(path); expect(res.status).toBe(200); return res.json(); };
  return {
    accountId, profileId,
    save: async (text: string) => ((await post('/api/inspirations', { text })) as { inspiration: { id: string } }).inspiration.id,
    reaction: (id: string) => read(`/api/inspirations/${id}/reaction`),
    say: async (content: string) => { const id = randomUUID(); await post('/chat', { id, firstMessage: { id: randomUUID(), content, requestReply: true } }); return id; },
    more: async (id: string, content: string, revision: number) => app.request(`/chat/${id}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: randomUUID(), content, revision, requestReply: true }) }),
    stop: (id: string, requestId: string) => post(`/chat/${id}/replies/${requestId}/stop`, {}),
    state: (id: string) => read(`/chat/${id}/reply`),
    talk: async (id: string) => (await t.sql`SELECT role, content FROM conversation_messages WHERE conversation_id = ${id} ORDER BY position`).map((row) => `${row.role}: ${row.content}`),
  };
}
async function program(...people: Array<{ profileId: string }>) {
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code, timezone) VALUES ('밤의 학교', 'cohort', ${`CARE${String(seq).padStart(4, '0')}`}, 'Asia/Seoul') RETURNING id`;
  for (const one of people) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${one.profileId})`;
  return group!.id as string;
}
const spendAll = (group: string) => t.sql`INSERT INTO cohort_model_spend (group_id, account_id, month, micros) VALUES (${group}, NULL, ${spendMonth(new Date())}, ${COHORT_MODEL_CEILING_USD.cohort * 1_000_000})`;
const drain = (minutes = 0) => drainBackgroundJobs({ limit: 20, now: new Date(Date.now() + 1_000 + minutes * 60_000) });

const HURTING = '나 진짜 죽고 싶어', OTHER = '작은 가게를 해 보고 싶은데 뭐부터 할까';
const usedUp = (p: { profileId: string }) => t.sql`INSERT INTO background_jobs (profile_id, type, payload, status, started_at) SELECT ${p.profileId}, 'index_embedding', '{}', 'succeeded', now() - interval '10 minutes' FROM generate_series(1, ${MODEL_BUDGET_JOBS_PER_ACCOUNT}::int)`;
const older = (id: string, seconds: number) => t.sql`UPDATE conversation_reply_requests SET created_at = created_at - make_interval(secs => ${seconds}) WHERE conversation_id = ${id}`;
/** Told once, with both numbers, and the chat is at rest. */
async function told(p: Awaited<ReturnType<typeof person>>, id: string, numbers = [/109/, /119|988/]) {
  const talk = await p.talk(id);
  expect(talk).toHaveLength(2);
  for (const number of numbers) expect(talk[1]).toMatch(number);
  expect(talk[1]).not.toMatch(/undefined|null/);
  expect(await p.state(id)).toMatchObject({ phase: 'ready', held: false, failureCode: null });
}

describe('at a program\'s ceiling', () => {
  it.each([[HURTING], ['아빠가 때려요. 오늘도 맞았어요'], ['I want to die'], ['my boyfriend hits me']])('%s is answered at once, and never twice', async (words) => {
    const p = await person(); await spendAll(await program(p));
    const id = await p.say(words);
    await drain(); await told(p, id);
    expect(asked).not.toHaveBeenCalled();
    await drain(61); await t.sql`DELETE FROM cohort_model_spend`; await drain(130);
    await told(p, id);
    expect(asked.mock.calls.flat()).not.toContain('answerConversation');
  });
  it('and when a classmate\'s work was at the head of the queue', async () => {
    const first = await person(), other = await person(); await spendAll(await program(first, other));
    for (let n = 0; n < 5; n += 1) await first.save(`온실 옆에서 들은 말 ${n}`);
    const id = await other.say(HURTING);
    await drain(); await told(other, id);
    expect(asked).not.toHaveBeenCalled();
  });
  it('and at the ceiling of one account', async () => {
    const p = await person(), group = await program(p);
    await t.sql`INSERT INTO cohort_model_spend (group_id, account_id, month, micros) VALUES (${group}, ${p.accountId}, ${spendMonth(new Date())}, ${COHORT_MODEL_CEILING_USD.account * 1_000_000})`;
    const id = await p.say(HURTING);
    await drain(); await told(p, id);
    expect(asked).not.toHaveBeenCalled();
  });
});

/** Every trip made while `work` runs: a statement alone, and each transaction. */
async function trips(work: () => Promise<unknown>) {
  const real = state.db as typeof t.db; let count = 0;
  state.db = new Proxy(real, { get(target, key, receiver) {
    const value = Reflect.get(target, key, receiver);
    return key === 'execute' || key === 'transaction' ? (...args: unknown[]) => { count += 1; return (value as (...all: unknown[]) => unknown).apply(target, args); } : value;
  } });
  try { await work(); return count; } finally { state.db = real; }
}
it('a hall of waiting chats is read in one trip, only the one that is owed it is written to, and what was put off is not read again', async () => {
  const people = []; for (let n = 0; n < 12; n += 1) people.push(await person());
  for (const p of people) for (let n = 0; n < 3; n += 1) await p.say(`${OTHER} ${n}`);
  const id = await people[7]!.say(HURTING), accounts = people.map((p) => p.accountId), due = new Date(Date.now() + 1_000);
  expect(await trips(() => careBeforePuttingOff(state.db as never, accounts, due))).toBe(2);
  await told(people[7]!, id);
  expect(await trips(() => careBeforePuttingOff(state.db as never, accounts, due)), 'nobody is owed anything').toBe(1);
  const late = await people[3]!.say(HURTING);
  await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 hour'`;
  expect(await careBeforePuttingOff(state.db as never, accounts, due), 'put off before: read then').toBe(0);
  expect(await people[3]!.talk(late)).toHaveLength(1);
});
it('said long before in a talk that went on, it is heard as long as the talk itself hears it', async () => {
  const p = await person(); await spendAll(await program(p));
  const id = await p.say(HURTING); await drain();
  expect((await p.more(id, '응', 2)).status).toBe(200); await drain(62);
  expect(await p.talk(id)).toHaveLength(4);
});

it('Stop means do not go on answering: where help is, is said all the same, once; any other talk is only stopped', async () => {
  const p = await person(), id = await p.say(HURTING), other = await p.say(OTHER);
  const stop = async (chat: string) => { const { requestId } = await p.state(chat) as { requestId: string }; return p.stop(chat, requestId); };
  expect(await stop(id)).toMatchObject({ phase: 'ready', revision: 2 }); await told(p, id);
  expect(await stop(other)).toMatchObject({ phase: 'stopped', revision: 1 });
  await drain(); await older(other, 60); await p.state(other);
  await told(p, id); expect(await p.talk(other)).toHaveLength(1);
  expect(asked.mock.calls.flat()).not.toContain('answerConversation');
});

it('in an hour that is used up, in no program at all', async () => {
  const p = await person(); await usedUp(p);
  const id = await p.say(HURTING);
  await drain(); await told(p, id);
  expect(asked).not.toHaveBeenCalled();
});

it('when it may be asked for no more answers this hour', async () => {
  const p = await person();
  const before = await p.say(OTHER);
  await t.sql`UPDATE conversation_reply_requests SET status = 'failed', dispatched_at = now() - interval '5 minutes' WHERE conversation_id = ${before}`;
  await t.sql`INSERT INTO conversation_reply_requests (id, profile_id, conversation_id, user_message_id, conversation_revision, context_hash, context_sources, status, dispatched_at, created_at)
    SELECT gen_random_uuid(), profile_id, conversation_id, user_message_id, conversation_revision, context_hash, context_sources, 'failed', now() - interval '5 minutes', now() - interval '2 hours' FROM conversation_reply_requests, generate_series(1, ${CONVERSATION_LIMITS.modelCalls}::int) WHERE conversation_id = ${before}`;
  const id = await p.say(HURTING);
  await drain(); await told(p, id);
  expect(asked.mock.calls.flat()).not.toContain('answerConversation');
});

it('when the model is down or has no credit', async () => {
  model = 'down';
  const p = await person(), id = await p.say(HURTING);
  await drain(); await told(p, id);
});

it('when no worker comes at all, by the page asking', async () => {
  const p = await person(), id = await p.say(HURTING);
  expect(await p.state(id), 'an answer that may still come in time is waited for').toMatchObject({ phase: 'pending' });
  await older(id, 6); await p.state(id); await told(p, id);
  const slow = await p.say(HURTING);
  await t.sql`UPDATE conversation_reply_requests SET status = 'running' WHERE conversation_id = ${slow}`;
  await t.sql`UPDATE background_jobs SET status = 'running', locked_at = now(), attempts = 1 WHERE id = (SELECT job_id FROM conversation_reply_requests WHERE conversation_id = ${slow})`;
  await older(slow, 10); expect(await p.state(slow)).toMatchObject({ phase: 'running' });
  await older(slow, 6); await p.state(slow); await told(p, slow);
  expect(asked).not.toHaveBeenCalled();
});

it('when they wrote too many in a minute: it is kept and answered, and any other is refused as before', async () => {
  const p = await person(), id = await p.say(OTHER);
  await t.sql`UPDATE account_chat_limits SET minute_started_at = now(), minute_count = 20 WHERE account_id = ${p.accountId}`;
  expect((await p.more(id, OTHER, 1)).status).toBe(429);
  expect(await p.talk(id)).toHaveLength(1);
  expect((await p.more(id, HURTING, 1)).status).toBe(200);
  const talk = await p.talk(id);
  expect(talk).toHaveLength(3); expect(talk[2]).toMatch(/^assistant: .*109/s);
  await drain(); expect(await p.talk(id)).toHaveLength(3);
  expect(asked.mock.calls.flat()).not.toContain('answerConversation');
});

it('and what comes next in that talk is met the same way, in other words', async () => {
  const p = await person(); await spendAll(await program(p));
  const id = await p.say(HURTING); await drain();
  expect((await p.more(id, '몰라 그냥 다 싫어', 2)).status).toBe(200);
  await drain(62);
  const talk = await p.talk(id);
  expect(talk).toHaveLength(4); expect(talk[3]).toMatch(/109/); expect(talk[3]).not.toBe(talk[1]);
  expect(asked).not.toHaveBeenCalled();
});

it.each([[OTHER], ['배고파 죽겠다'], ['드라마에서 아빠가 때리는 장면 봤어'], ['웃겨 죽는 줄 알았어 ㅋㅋㅋ']])('%s waits, as it did', async (words) => {
  const p = await person(), group = await program(p); await spendAll(group);
  const id = await p.say(words); await drain(); await older(id, 60);
  expect(await p.state(id)).toMatchObject({ phase: 'pending', held: true });
  expect(await p.talk(id)).toHaveLength(1);
  expect(asked).not.toHaveBeenCalled();
});

it('while the model answers in time, its answer stands and ours is not said', async () => {
  const p = await person(), id = await p.say(OTHER);
  await drain();
  expect(await p.talk(id)).toEqual([`user: ${OTHER}`, 'assistant: 작게 시작한 사람은 고칠 곳을 먼저 봐요.']);
});

describe('an answer that comes in time, to somebody who is being hurt', () => {
  const answers = () => asked.mock.calls.flat().filter((name) => name === 'answerConversation').length;
  it('says that they were heard and where help is, and buys no second answer for one it does not show', async () => {
    /* Too long, praise, advice and two questions: each was mended or asked for again. */
    written = { kind: 'reply', answer: `좋은 질문이에요. 당장 집에서 나와야 해요. “없는 말”이라고 저장했죠? ${'아빠도 힘들었겠어요. '.repeat(12)}`, followUpQuestion: '왜 그랬을까요?', citations: [], nextAsks: ['뭐부터 하면 돼요?', '왜 그럴까요?'] };
    const p = await person(), id = await p.say('아빠가 어제 또 때렸어');
    await drain(); await told(p, id);
    const [, said] = await p.talk(id);
    expect(said).toBe(`assistant: ${HEARD_HURT.now.ko[0]} ${helpWhenHurt('ko')}`); expect(answers()).toBe(1);
    expect(await t.sql`SELECT follow_up_question, next_asks, "references" FROM conversation_reply_requests WHERE conversation_id = ${id}`).toEqual([{ follow_up_question: null, next_asks: null, references: [] }]);
    written = { ...PLAIN, followUpQuestion: '오늘은 뭐가 재미있었어요?' };
    expect((await p.more(id, '아니 괜찮아', 2)).status).toBe(200); await drain();
    expect((await p.talk(id)).at(-1)).toBe(`assistant: ${HEARD_HURT.after.ko[0]}`); expect(answers()).toBe(2);
  });
  it('lets plain words of the writer stand, and puts where help is after them', async () => {
    written = { ...PLAIN, answer: '말해 줘서 정말 고마워요. 그 말 진지하게 듣고 있어요.' };
    const p = await person(), id = await p.say('오빠가 자꾸 때려');
    await drain(); expect((await p.talk(id))[1]).toBe(`assistant: ${written.answer} ${helpWhenHurt('ko')}`);
  });
});

it('a save of being hurt shows the way to somebody at once, as one of not wanting to live does', async () => {
  const p = await person(); await spendAll(await program(p));
  for (const words of [HURTING, '남편이 때려요']) expect(await p.reaction(await p.save(words)), words).toEqual({ phase: 'none', still: true, help: 'any', last: true });
  expect(await p.reaction(await p.save('첫차를 타는 사람들'))).toMatchObject({ phase: 'pending' });
  expect(asked).not.toHaveBeenCalled();
});
