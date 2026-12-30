/**
 * AT THE CEILING, WHO IS ANSWERED ANYWAY, AND WHAT EVERYBODY ELSE IS TOLD (2026-12-30).
 *
 * A program's month can end while its students are still writing. Nothing they save is
 * lost, but WAKA has nothing new to say. Then:
 *
 *   somebody who writes that they want to die, or that somebody is hurting them, is told
 *   at once who answers day and night. No model is asked and nothing is spent.
 *   everybody else is told that WAKA is resting: a yes, to that person alone, and never
 *   why or how much.
 *   and what WAKA said it would answer later is answered later.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `./db.js` binds the queue to a disposable
 * Postgres. The session is a one-line middleware, and the model is a stand-in that
 * counts how often it is asked. The routes, the queue, the ledger and the ceilings are real.
 */
import { randomUUID } from 'node:crypto';

import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('./db.js', () => ({ getDb: () => state.db }));
import { createConversationRoutes } from '../routes/conversations.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { spendMonth } from './cohort-spend.js';
import type { AuthEnv } from './middleware.js';
import { COHORT_MODEL_CEILING_USD, MODEL_BUDGET_JOBS_PER_ACCOUNT } from './model-budget.js';
import { setDefaultModelProviderForTests, type ModelProvider } from './model-provider.js';
import { drainBackgroundJobs } from './queue.js';

let t: TestDatabase;
const asked = vi.fn();
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db; });
beforeEach(async () => {
  await t.truncateAll(); asked.mockReset();
  for (const [name, value] of [['WAKA_BACKGROUND_JOB_AUTODRAIN', '0'], ['WAKA_COHORTS', '1'], ['WAKA_CONVERSATION_REPLIES', '1']] as const) vi.stubEnv(name, value);
  /* whatever is asked of a model is counted, and only a chat's answer is given */
  setDefaultModelProviderForTests(new Proxy({}, { get: (_all, name) => name === 'then' ? undefined : async () => {
    asked(name);
    return { kind: 'reply', answer: '작게 시작한 사람은 고칠 곳을 먼저 봐요.', followUpQuestion: null, citations: [], nextAsks: [] };
  } }) as unknown as ModelProvider);
  for (const how of ['log', 'info', 'warn'] as const) vi.spyOn(console, how).mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); setDefaultModelProviderForTests(null); });
afterAll(async () => { await t?.cleanup(); });

let seq = 0;
async function person() {
  seq += 1;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`resting-${seq}@example.test`}) RETURNING id`;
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
    save: async (text: string) => (await post('/api/inspirations', { text })).inspiration.id as string,
    still: () => read('/api/inspirations/still'),
    reaction: (id: string) => read(`/api/inspirations/${id}/reaction`),
    say: async (content: string) => { const id = randomUUID(); await post('/chat', { id, firstMessage: { id: randomUUID(), content, requestReply: true } }); return id; },
    state: (id: string) => read(`/chat/${id}/reply`),
    talk: async (id: string) => (await t.sql`SELECT role, content FROM conversation_messages WHERE conversation_id = ${id} ORDER BY position`).map((row) => `${row.role}: ${row.content}`),
  };
}
async function program(...people: Array<{ profileId: string }>) {
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code, timezone) VALUES ('밤의 학교', 'cohort', ${`REST${String(seq).padStart(4, '0')}`}, 'Asia/Seoul') RETURNING id`;
  for (const one of people) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${one.profileId})`;
  return group!.id as string;
}
const spendAll = (group: string) => t.sql`INSERT INTO cohort_model_spend (group_id, account_id, month, micros) VALUES (${group}, NULL, ${spendMonth(new Date())}, ${COHORT_MODEL_CEILING_USD.cohort * 1_000_000})`;
const drain = (minutes = 0) => drainBackgroundJobs({ limit: 20, now: new Date(Date.now() + 1_000 + minutes * 60_000) });

it.each([
  ['나 진짜 죽고 싶어', /109/, /119/],
  ['아빠가 때려요. 오늘도 맞았어요', /109/, /119/],
  ['I want to die', /109/, /988/],
])('at the ceiling %s is answered at once, and no model is asked', async (words, ...numbers) => {
  const p = await person(); await spendAll(await program(p));
  const id = await p.say(words);
  await drain();
  const [said, answer, ...more] = await p.talk(id);
  expect(said).toBe(`user: ${words}`);
  for (const number of numbers) expect(answer).toMatch(number);
  expect(more).toEqual([]);
  expect(asked).not.toHaveBeenCalled();
  expect((await p.state(id)).reply ?? await p.state(id)).toMatchObject({ phase: 'ready', held: false });
  /* and once, however often the queue comes by, before and after the ceiling is lifted */
  await drain(61); await t.sql`DELETE FROM cohort_model_spend`; await drain(130);
  expect(await p.talk(id)).toHaveLength(2);
  expect(asked.mock.calls.flat()).not.toContain('answerConversation');
});

it('one person of a full hall is answered though another one\'s work was at the head of the queue', async () => {
  const first = await person(), other = await person(); await spendAll(await program(first, other));
  for (let n = 0; n < 5; n += 1) await first.save(`온실 옆에서 들은 말 ${n}`);
  const id = await other.say('살고 싶지 않아');
  await drain();
  expect((await other.talk(id))[1]).toMatch(/109/);
  expect(asked).not.toHaveBeenCalled();
});

it('and in an hour that is used up, with no program at all', async () => {
  const p = await person();
  await t.sql`INSERT INTO background_jobs (profile_id, type, payload, status, started_at) SELECT ${p.profileId}, 'index_embedding', '{}', 'succeeded', now() - interval '10 minutes' FROM generate_series(1, ${MODEL_BUDGET_JOBS_PER_ACCOUNT}::int)`;
  const id = await p.say('나 진짜 죽고 싶어');
  await drain();
  expect((await p.talk(id))[1]).toMatch(/109/);
  expect(asked).not.toHaveBeenCalled();
});

it('everything else waits, says that WAKA is resting, and is answered once the ceiling is lifted, whatever they saved meanwhile', async () => {
  const p = await person(), group = await program(p); await spendAll(group);
  const id = await p.say('작은 가게를 해 보고 싶은데 뭐부터 할까');
  await drain();
  expect(await p.talk(id)).toHaveLength(1);
  const state = await p.state(id), said = state.reply ?? state;
  expect(said).toMatchObject({ phase: 'pending', held: true, resting: true });
  expect(JSON.stringify(said)).not.toMatch(/usd|micros|ceiling|cohort/i);
  await p.save('첫차를 타는 사람들은 서로 얼굴을 안다');
  await drain(61);
  expect(await p.talk(id), 'still at the ceiling an hour later').toHaveLength(1);

  await t.sql`DELETE FROM cohort_model_spend WHERE group_id = ${group}`;
  for (let hour = 2; hour <= 4; hour += 1) await drain(hour * 61);
  expect((await p.talk(id))[1]).toMatch(/^assistant: /);
  expect(asked.mock.calls.flat()).toContain('answerConversation');
});

it('home is told yes, for them alone; not in the quiet days, and not somebody outside the program', async () => {
  const p = await person(), outside = await person(), hurting = await person();
  const group = await program(p, hurting);
  expect(await p.still()).toEqual({ still: false });
  await spendAll(group); await hurting.save('나 진짜 죽고 싶어');
  expect(await p.still()).toEqual({ still: false, resting: true });
  expect(await outside.still()).toEqual({ still: false });
  expect(await hurting.still()).toEqual({ still: true });
});

it('a save of such words shows the way to somebody at once, with nothing read by a model', async () => {
  const p = await person(); await spendAll(await program(p));
  for (const words of ['나 진짜 죽고 싶어', '남편이 때려요']) {
    expect(await p.reaction(await p.save(words)), words).toEqual({ phase: 'none', still: true, help: 'any' });
  }
  expect(await p.reaction(await p.save('첫차를 타는 사람들'))).toMatchObject({ phase: 'pending' });
  expect(asked).not.toHaveBeenCalled();
});
