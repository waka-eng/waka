/** ANY THOUGHT THAT STANDS ON HOME MAY OPEN A CHAT (2026-12-29): a line of an
 * earlier reading, and a pattern, which stand first when the reading only asks.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies an invented person.
 * The routes, the reading as home is served it, and the rows are real, on a
 * disposable Postgres. No model and no network. Every line is invented. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import { wearyBehind } from '../lib/conversation-opening.js';
import { createConversationRoutes } from './conversations.js';
import { createFeedbackForProfile } from './feedback.js';
import { getLiveTopOfMind } from './top-of-mind.js';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { vi.stubEnv('WAKA_CONVERSATION_REPLIES', '0'); await t.truncateAll(); });
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(async () => { await t?.cleanup(); });

const ASK = '네 명 앞에서 먼저 불러 보면 어때요?', OLD = '한 사람 목소리가 들릴 만큼 작은 자리를 찾고 있어요.', ALOUD = '사람이 적은 방이 제일 편해요.', NOTE = '늦은 저녁을 선호한다.';
/** Somebody whose reading today only asks, over a signal with these words, with a reading before it that stated. */
async function person(statement: string) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID() + '@example.test'}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.id},'human','Fixture') RETURNING id`;
  const app = new Hono<AuthEnv>();
  app.route('/conversations', createConversationRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account.id, email: 'fixture@example.test' }, profile: { id: profile.id, accountId: account.id, type: 'human', name: 'Fixture', preferredLocale: 'ko-KR' } }); await next();
  } }));
  const saves: string[] = [], put = async (signalId: string, text: string, days = 9) => {
    const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES(${profile.id},${text},now()-${days + ' days'}::interval) RETURNING id`;
    await t.sql`UPDATE inspiration_revisions SET updated_at=now()-${days + ' days'}::interval WHERE inspiration_id=${save.id}`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES(${profile.id},${profile.id},${signalId},${save.id})`;
    saves.push(save.id); return save.id as string;
  };
  const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES(${profile.id},${statement}) RETURNING id`;
  await put(signal.id, '작은 합창단'); await put(signal.id, '셋이 먹는 저녁');
  for (const [version, body] of [OLD, ASK].entries()) {
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason,created_at,replaced_at) VALUES(${profile.id},${version + 1},${version ? 'live' : 'superseded'},'initial',now()-${version ? '1 hour' : '3 hours'}::interval,${version ? null : new Date().toISOString()}) RETURNING id`;
    const [line] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,created_at,ground_save_ids) VALUES(${reading.id},'pattern',${body},now(),${JSON.stringify(saves)}::text::jsonb) RETURNING id`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES(${line.id},${signal.id},${profile.id})`;
  }
  const post = (path: string, body: unknown) => app.request('/conversations' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const opens = async (source: unknown, text: string) => await (await post('/opening', { locale: 'ko-KR', text, source })).json() as { opening?: { available: boolean; ask?: string; binding: unknown; sources: { id: string }[] } };
  const talks = async (binding: unknown) => { const id = randomUUID(); const made = await post('', { id, opening: binding, firstMessage: { id: randomUUID(), content: '그 방이 어디였더라' } }); expect(made.status, await made.clone().text()).toBe(200); return id; };
  const states = async () => (await getLiveTopOfMind(t.db as never, { profileId: profile.id }))!.entries[0]!.states ?? null;
  const read = async (id: string) => (await (await app.request('/conversations/' + id)).json() as { conversation: { opening: { available: boolean; ask?: string } } }).conversation.opening;
  return { profileId: profile.id as string, signalId: signal.id as string, saves, put, opens, talks, states, read };
}

it('a line of an earlier reading opens one, and is served with it from then on', async () => {
  const me = await person(NOTE), said = (await me.states())!;
  expect(said).toMatchObject({ text: OLD }); expect(said.entryId).toBeTruthy(); expect(said).not.toHaveProperty('chatId');
  const { opening } = await me.opens({ kind: 'top_of_mind_entry', id: said.entryId, why: true }, OLD);
  expect(opening).toMatchObject({ available: true, ask: OLD });
  const chat = await me.talks(opening!.binding);
  expect((await me.states())!.chatId, 'home would bring it as new again').toBe(chat);
});

it('a pattern opens one on its words and the saves home shows under it, and it stays when more is saved', async () => {
  const me = await person(ALOUD), said = (await me.states())!, under = said.groundSaves.map(save => save.inspirationId);
  expect(said).toMatchObject({ signalId: me.signalId, text: ALOUD }); expect(under.length).toBeGreaterThan(0);
  const source = { kind: 'inspiration', id: under[0], hunch: me.signalId };
  const { opening } = await me.opens(source, ALOUD);
  expect(opening).toMatchObject({ available: true, ask: ALOUD }); expect(opening!.sources.map(save => save.id)).toEqual(under);
  const chat = await me.talks(opening!.binding);
  expect((await me.states())!.chatId).toBe(chat);
  await me.put(me.signalId, '문 닫기 직전의 책방');
  expect(await me.read(chat)).toMatchObject({ available: true, ask: ALOUD });
});

it('opens none on a pattern they said no to, on other words, or on somebody else’s', async () => {
  const me = await person(ALOUD), other = await person(ALOUD), id = (await me.states())!.groundSaves[0]!.inspirationId;
  const source = { kind: 'inspiration', id, hunch: me.signalId };
  expect((await me.opens(source, '다른 말이에요.')).opening?.available ?? false).toBe(false);
  expect((await other.opens(source, ALOUD)).opening?.available ?? false).toBe(false);
  expect(await createFeedbackForProfile(t.db as never, { profileId: me.profileId, targetType: 'signal', targetId: me.signalId, value: 'not_true' })).not.toBeNull();
  expect((await me.opens(source, ALOUD)).opening?.available ?? false).toBe(false);
});

it('a pattern’s chat hears what it was seen in and home does not show', async () => {
  const me = await person(ALOUD), under = (await me.states())!.groundSaves.map(save => save.inspirationId);
  const { opening } = await me.opens({ kind: 'inspiration', id: under[0], hunch: me.signalId }, ALOUD);
  const heard = () => wearyBehind(t.db as never, me.profileId, { opening: opening!.binding });
  expect(await heard()).toBeNull();
  await me.put(me.signalId, '요즘 그냥 죽고 싶어', 0);
  expect(await heard()).not.toBeNull();
});
