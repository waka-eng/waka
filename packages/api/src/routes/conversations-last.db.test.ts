/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies an invented
 * person. The routes, the transactions and the rows are real, on a disposable
 * Postgres. No model and no network. Every line is invented. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import { createConversationRoutes } from './conversations.js';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { vi.stubEnv('WAKA_CONVERSATION_REPLIES', '0'); await t.truncateAll(); });
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(async () => { await t?.cleanup(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID() + '@example.test'}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.id},'human','Fixture') RETURNING id`;
  const app = new Hono<AuthEnv>();
  app.route('/conversations', createConversationRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account.id, email: 'fixture@example.test' }, profile: { id: profile.id, accountId: account.id, type: 'human', name: 'Fixture', preferredLocale: 'ko-KR' } }); await next();
  } }));
  const says = async (content: string, days: number) => {
    const id = randomUUID();
    expect((await app.request('/conversations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, firstMessage: { id: randomUUID(), content } }) })).status).toBe(200);
    const at = new Date(Date.now() - days * 86_400_000).toISOString();
    await t.sql`UPDATE conversation_messages SET created_at=${at} WHERE conversation_id=${id}`;
    await t.sql`UPDATE conversations SET updated_at=${at} WHERE id=${id}`;
    return { id, at };
  };
  const last = async () => { const answer = await app.request('/conversations/last'); expect(answer.status).toBe(200); return (await answer.json() as { last: { id: string; at: string } | null }); };
  return { app, says, last, profileId: profile.id as string };
}

it('is the talk they last said something in, and says nothing of what was in it', async () => {
  const me = await person(), other = await person();
  expect((await me.last()).last).toBeNull();
  await me.says('버스 종점까지 가 보고 싶다', 5);
  const newest = await me.says('표를 다 고쳐 놓은 애가 자꾸 생각나', 1);
  await other.says('다른 사람 얘기', 0);
  expect(await me.last()).toEqual({ profileId: me.profileId, last: newest });
});

it('is none after a hard talk, and it does not reach past it for an older one', async () => {
  const me = await person();
  await me.says('버스 종점까지 가 보고 싶다', 5);
  const hard = await me.says('요즘 그냥 사라지고 싶어', 1);
  expect((await me.last()).last).toBeNull();
  /* The chat itself is where every chat is. */
  const listed = await (await me.app.request('/conversations')).json() as { conversations: { id: string }[] };
  expect(listed.conversations.map(row => row.id)).toContain(hard.id);
});

it('is none once that chat is deleted and nothing else was said', async () => {
  const me = await person(), only = await me.says('과방 불은 누가 끄지', 1);
  await me.app.request('/conversations/' + only.id, { method: 'DELETE' });
  expect((await me.last()).last).toBeNull();
});

it('marks what is only an answer, so nothing offers to save it', async () => {
  const me = await person(), chat = await me.says('그냥 잘래', 0), more = await me.says('나도 끝까지 남는 편인 것 같아', 0);
  const read = async (id: string) => (await (await me.app.request('/conversations/' + id)).json() as { conversation: { messages: { onlyAnswer?: true }[] } }).conversation.messages[0]!.onlyAnswer;
  expect(await read(chat.id)).toBe(true); expect(await read(more.id)).toBeUndefined();
});
