/**
 * WHAT A PERSON IS TOLD WHILE THEIR PROGRAM'S MONTH IS USED UP (2026-12-30).
 *
 * Nothing they save is lost, but WAKA has nothing new to say. The server says that it
 * is resting: a yes, to that person alone, and never why or how much. And what WAKA
 * says it will answer when it wakes is answered: once the ceiling is lifted, and once
 * the month turns. (Who is answered anyway: `care-now.db.test.ts`.)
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
import { COHORT_MODEL_CEILING_USD } from './model-budget.js';
import { setDefaultModelProviderForTests, type ModelProvider } from './model-provider.js';
import { drainBackgroundJobs, enqueueAnotherHunch } from './queue.js';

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
    save: async (text: string) => ((await post('/api/inspirations', { text })) as { inspiration: { id: string } }).inspiration.id,
    still: () => read('/api/inspirations/still'),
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

it('what they wrote waits, says that WAKA is resting, and is answered once the ceiling is lifted, whatever they saved meanwhile', async () => {
  const p = await person(), group = await program(p); await spendAll(group);
  const id = await p.say('작은 가게를 해 보고 싶은데 뭐부터 할까');
  await drain();
  expect(await p.talk(id)).toHaveLength(1);
  const said = await p.state(id);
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

it('and is answered when the month turns, with nothing lifted by anybody', async () => {
  const p = await person(); await spendAll(await program(p));
  const id = await p.say('작은 가게를 해 보고 싶은데 뭐부터 할까');
  await drain(); expect(await p.talk(id)).toHaveLength(1);
  await drain(32 * 24 * 60);
  expect((await p.talk(id))[1]).toMatch(/^assistant: /);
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

it('no further guess is started while WAKA rests, nor counted, so it is asked for once WAKA is back', async () => {
  const p = await person(), group = await program(p), jobs = () => t.sql`SELECT id FROM background_jobs WHERE type = 'generate_hunch' AND profile_id = ${p.profileId}`;
  await spendAll(group);
  expect(await enqueueAnotherHunch(p.profileId, t.db as never)).toBeNull(); expect(await jobs()).toHaveLength(0);
  await t.sql`DELETE FROM cohort_model_spend WHERE group_id = ${group}`;
  expect(await enqueueAnotherHunch(p.profileId, t.db as never)).not.toBeNull(); expect(await jobs()).toHaveLength(1);
});
