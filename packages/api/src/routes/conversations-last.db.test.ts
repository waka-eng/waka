/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies an invented
 * person. The routes, the transactions and the rows are real, on a disposable
 * Postgres. No model and no network. Every line is invented. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import { tooTender } from '../lib/asked-before-gates.js';
import { WHICH_IS_IT } from '../lib/weary-words.js';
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

/* The words are a list and miss some; the writer heard it, and what WAKA said then is there to read. */
it.each([
  ['다 접고 어디 멀리 가려고', '말해 줘서 고마워요. 지금 109에 전화해요. 언제든 받아요.'],
  ['다 접고 어디 멀리 가려고', `많이 지친 말로 들려요. ${WHICH_IS_IT.ko}`],
  ['i gave my plants away today', 'I am glad you said it. Please call 988, they answer day and night.'],
  ['i gave my plants away today', `That sounds like a lot to carry. ${WHICH_IS_IT.en}`],
])('is none when only WAKA heard that it was hard: %s', async (words, reply) => {
  expect(tooTender(words), 'the list knows it, so this proves nothing').toBe(false);
  const me = await person(), chat = await me.says(words, 1);
  expect((await me.last()).last).toEqual(chat);
  const answers = (content: string, position: number) => t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content,created_at) VALUES(${randomUUID()},${me.profileId},${chat.id},${position},'assistant',${content},${chat.at})`;
  await answers(reply, 2);
  expect((await me.last()).last).toBeNull();
  /* Nor when the talk went on lightly after it. */
  await answers('1091년에도 그랬대요.', 3);
  expect((await me.last()).last).toBeNull();
});

it('an ordinary answer of WAKA leaves the talk to go on with', async () => {
  const me = await person(), chat = await me.says('과방 불은 누가 끄지', 1);
  await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content,created_at) VALUES(${randomUUID()},${me.profileId},${chat.id},2,'assistant','1988년에는 1109호가 껐대요.',${chat.at})`;
  expect((await me.last()).last).toEqual(chat);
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
