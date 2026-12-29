// @vitest-environment jsdom
/**
 * A MESSAGE THAT DID NOT GET THROUGH GOES AGAIN BY ITSELF, ONCE (2026-12-28).
 *
 * Offline, a chat said one fact in two places with two "Send again", and did
 * nothing when the network came back, though saves do.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations`, as a server
 * that keeps one message per id and answers a repeat with what it has, which
 * is what `routes/conversations.ts` does ("A replay"; run on the real one by
 * `conversations.db.test.ts`). `navigator.onLine` and `document.visibilityState`
 * are set as a phone would. Timers are fake. The real panel, its drafts and
 * its storage run.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api/conversations', async original => ({
  ...await original<typeof import('../src/lib/api/conversations')>(),
  createConversation: vi.fn(), fetchConversation: vi.fn(), fetchConversationReply: vi.fn(), listConversations: vi.fn(), saveConversationMessage: vi.fn(),
}));
import { ApiError } from '../src/lib/api';
import { createConversation, fetchConversation, fetchConversationReply, listConversations, saveConversationMessage, type ApiConversation } from '../src/lib/api/conversations';
import { ConversationPanel } from '../src/components/ConversationPanel';
import { t } from '../src/lib/locales';

const scope = { accountId: '11111111-1111-4111-8111-111111111111', profileId: '22222222-2222-4222-8222-222222222222' };
const id = '33333333-3333-4333-8333-333333333333';
const say = (key: Parameters<typeof t>[1]) => t('ko-KR', key);
let root: Root, host: HTMLDivElement, stored: ApiConversation, way: 'ok' | 'offline' | 'lost' | 'broken' | 'refuses' | 'crowded' | 'full', online: boolean, shown: DocumentVisibilityState;
const written: string[] = [];

let moved: true | null = null;
const answer = (made: { id: string; content: string; revision?: number }) => {
  if (way === 'offline') throw new ApiError({ status: 0, message: 'network unreachable' });
  if (way === 'broken') throw new ApiError({ status: 500, message: 'HTTP 500' });
  if (way === 'crowded') throw new ApiError({ status: 429, code: 'chat_rate_limited', message: 'Too many chat requests.' });
  if (way === 'full') throw new ApiError({ status: 429, code: 'conversation_full', message: 'This conversation is full.' });
  if (way === 'refuses') throw new ApiError({ status: 409, message: 'New messages arrived.' });
  if (moved !== null && !stored.messages.some(message => message.id === made.id) && made.revision !== stored.revision) throw new ApiError({ status: 409, code: 'conversation_moved', message: 'New messages arrived.' });
  if (!stored.messages.some(message => message.id === made.id)) {
    written.push(made.id);
    stored = { ...stored, revision: stored.revision + 1, messages: [...stored.messages, { id: made.id, content: made.content, role: 'user', profileId: scope.profileId, conversationId: stored.id, position: stored.revision + 1, createdAt: '2026-12-28T01:00:00Z' }] };
  }
  if (way === 'lost') throw new ApiError({ status: 0, message: 'network unreachable' });
  return structuredClone(stored);
};
beforeEach(() => {
  vi.resetAllMocks(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); localStorage.clear(); sessionStorage.clear(); written.length = 0;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  moved = null; way = 'ok'; online = true; shown = 'visible';
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => shown);
  stored = { id, profileId: scope.profileId, revision: 0, createdAt: '2026-12-28T00:00:00Z', updatedAt: '2026-12-28T00:00:00Z', messages: [] };
  const reads = () => { if (way === 'offline') throw new ApiError({ status: 0, message: 'network unreachable' }); if (way === 'broken') throw new ApiError({ status: 500, message: 'HTTP 500' }); };
  vi.mocked(fetchConversation).mockImplementation(async (_profile, asked) => { reads(); if (asked !== stored.id) throw new ApiError({ status: 404, message: 'no such chat' }); return structuredClone(stored); });
  vi.mocked(listConversations).mockImplementation(async () => { reads(); return { profileId: scope.profileId, conversations: [], generationEnabled: false }; });
  vi.mocked(fetchConversationReply).mockImplementation(async () => { throw new ApiError({ status: 0, message: 'unused' }); });
  vi.mocked(saveConversationMessage).mockImplementation(async (_profile, _id, input) => answer(input));
  vi.mocked(createConversation).mockImplementation(async (_profile, made, _signal, _principle, first) => { stored = way === 'ok' || way === 'lost' ? { ...stored, id: made } : stored; return answer(first!); });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.useRealTimers(); });

const choose = vi.fn();
const mount = (at: string | null = id) => act(async () => root.render(<ConversationPanel scope={scope} id={at} locale="ko-KR" onChoose={choose} />));
/* in steps, so what one second changed is on the page before the next */
const tick = async (ms: number) => { for (let left = ms; left >= 0; left -= 1_000) await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(left, 1_000)); }); };
const write = (words: string) => act(async () => { const area = host.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, words); area.dispatchEvent(new Event('input', { bubbles: true })); });
const send = () => act(async () => { host.querySelector<HTMLButtonElement>('.chat-send')!.click(); });
const again = () => [...host.querySelectorAll<HTMLButtonElement>('button')].filter(button => button.textContent === say('worldConversationRetry'));
const line = () => host.querySelector('.chat-sending .chat-meta')?.textContent;
const event = (name: 'online' | 'visibilitychange') => act(async () => { (name === 'online' ? window : document).dispatchEvent(new Event(name)); });
const sentIds = () => vi.mocked(saveConversationMessage).mock.calls.map(call => call[2].id);

it('offline: one line, one Send again; the network comes back and it goes, once', async () => {
  await mount(); way = 'offline'; online = false;
  await write('앞줄에 아는 사람이 없으면 어떡해'); await send(); await tick(1_600);
  expect(line()).toBe(say('worldSaveWaits'));
  expect(host.querySelector('.chat-notice'), 'the same fact is said a second time').toBeNull();
  expect(again()).toHaveLength(1);
  way = 'ok'; online = true; await event('online'); await tick(0);
  expect(host.querySelector('.chat-sending'), 'it did not go by itself').toBeNull();
  expect(new Set(sentIds()).size, 'it went under a new id').toBe(1);
  expect(written).toHaveLength(1);
  /* nothing goes on being sent */
  const calls = vi.mocked(saveConversationMessage).mock.calls.length;
  await event('online'); await event('visibilitychange'); await tick(400_000);
  expect(vi.mocked(saveConversationMessage).mock.calls).toHaveLength(calls);
});

it('it landed and only the answer was lost: every way of going again leaves one message', async () => {
  await mount(); way = 'lost';
  await write('한 번만'); await send();
  expect(written).toHaveLength(1);
  /* the network returns twice, the page is shown, and the person presses too */
  vi.mocked(fetchConversation).mockImplementation(async () => { throw new ApiError({ status: 0, message: 'network unreachable' }); });
  await event('online'); await event('visibilitychange'); if (again()[0]) await act(async () => again()[0]!.click());
  way = 'ok'; await event('online'); await tick(0);
  expect(vi.mocked(saveConversationMessage).mock.calls.length).toBeGreaterThan(2);
  expect(new Set(sentIds()).size).toBe(1);
  expect(written).toHaveLength(1);
  expect(host.querySelector('.chat-sending')).toBeNull();
  expect(host.querySelectorAll('.chat-message[data-role="user"]')).toHaveLength(1);
});

it('the server is in trouble: it does not blame the network, and goes when the server is well, with no press', async () => {
  await mount(); way = 'broken';
  await write('서버가 아파요'); await send(); await tick(0);
  expect(line()).toBe(say('worldConversationSendsAgain'));
  expect(host.querySelector('.chat-notice')).toBeNull();
  await tick(20_000);
  expect(line(), 'a later try changed what it says').toBe(say('worldConversationSendsAgain'));
  way = 'ok'; await tick(60_000);
  expect(written).toHaveLength(1);
  expect(new Set(sentIds()).size).toBe(1);
  expect(host.querySelector('.chat-sending')).toBeNull();
});

it('a first message of a new chat goes again into the same chat', async () => {
  await mount(null); way = 'offline'; online = false;
  await write('새 대화'); await send(); await tick(1_600);
  expect(line()).toBe(say('worldSaveWaits')); expect(again()).toHaveLength(1);
  way = 'ok'; online = true; await event('online'); await tick(0);
  const calls = vi.mocked(createConversation).mock.calls;
  expect(calls.length).toBeGreaterThan(1);
  expect(new Set(calls.map(call => call[1])).size, 'a second chat was asked for').toBe(1);
  expect(written).toHaveLength(1);
  expect(choose).toHaveBeenCalledWith(calls[0]![1]);
});

it('a chat opened with a message still waiting sends it, reading the chat first where it must', async () => {
  await mount(); way = 'offline'; online = false;
  await write('나갔다 왔어요'); await send();
  await act(async () => root.unmount()); root = createRoot(host);
  await mount();
  expect(host.querySelector('textarea'), 'the chat could not be read').toBeNull();
  way = 'ok'; online = true; await event('online'); await tick(0);
  expect(written).toHaveLength(1);
  expect(host.querySelector('.chat-sending')).toBeNull();
});

it('what the server refused is not sent over and over', async () => {
  await mount(); way = 'refuses';
  await write('거절'); await send();
  expect(line()).toBe(say('worldReviewPending')); expect(again()).toHaveLength(1);
  await event('online'); await tick(400_000);
  expect(saveConversationMessage).toHaveBeenCalledOnce();
});

it('a page nobody is looking at sends nothing, and goes the moment it is shown', async () => {
  await mount(); way = 'broken'; await write('주머니 속'); await send(); await tick(0);
  shown = 'hidden'; const calls = vi.mocked(saveConversationMessage).mock.calls.length;
  await tick(100_000);
  expect(vi.mocked(saveConversationMessage).mock.calls).toHaveLength(calls);
  shown = 'visible'; way = 'ok'; await event('visibilitychange'); await tick(0);
  expect(written).toHaveLength(1);
});

/* Walked on a phone with its network pulled, 2026-12-28: "goes when connected", "could not check the reply" and two buttons, for one lost network. */
it('offline with a reply watched as well: still one line and one press', async () => {
  vi.mocked(listConversations).mockImplementation(async () => ({ profileId: scope.profileId, conversations: [], generationEnabled: true }));
  const watched = { profileId: scope.profileId, conversationId: id, messageId: null, requestId: null, phase: 'idle' as const, revision: 0, failureCode: null, retryAfter: null, runAfter: null, canRetry: false, generationEnabled: true };
  vi.mocked(fetchConversationReply).mockImplementation(async () => { if (way === 'offline') throw new ApiError({ status: 0, message: 'network unreachable' }); return watched as never; });
  stored = { ...stored, generationEnabled: true };
  await mount(); await tick(0); way = 'offline'; online = false;
  await write('지하철에서 쓰는 말'); await send(); await act(async () => { window.dispatchEvent(new Event('focus')); }); await tick(4_000);
  expect(line()).toBe(say('worldSaveWaits'));
  for (const words of ['worldConversationReplyCheckFailed', 'worldConversationReplyCheckStopped'] as const) expect(host.textContent).not.toContain(say(words));
  expect([...host.querySelectorAll('button')].map(button => button.textContent)).not.toContain(say('worldReadingCheckAgain'));
  expect(again()).toHaveLength(1);
});
it('says where a long paste was cut, and only there', async () => {
  await mount(); /* REPLACES the line at the limit: the rest of a paste had been cut away by then (2026-12-29). */
  await write('가'.repeat(4_000)); expect(host.textContent).not.toContain(say('worldConversationTooLong'));
  await write('가'.repeat(4_001)); expect(host.textContent).toContain(say('worldConversationTooLong'));
});

it('too many at once: it says it goes again, and it does, with no press', async () => {
  await mount(); way = 'crowded';
  await write('다들 한꺼번에 쓰는 중'); await send(); await tick(1_600);
  expect(line()).toBe(say('worldConversationSendsAgain'));
  way = 'ok'; await tick(12_000);
  expect(host.querySelector('.chat-sending'), 'it waited for a press').toBeNull();
  expect(written).toHaveLength(1);
});

it('a chat that is full is not asked again and again', async () => {
  await mount(); way = 'full';
  await write('한 줄 더'); await send(); await tick(400_000);
  expect(vi.mocked(saveConversationMessage).mock.calls).toHaveLength(1);
});

it('the same chat went on on another device: it is read, and the message goes into it, once (2026-12-29)', async () => {
  await mount(); moved = true;
  stored = { ...stored, revision: 2, messages: [{ id: 'other-1', content: '다른 폰에서', role: 'user' as const }, { id: 'other-2', content: '네', role: 'assistant' as const }].map((message, n) => ({ ...message, profileId: scope.profileId, conversationId: id, position: n + 1, createdAt: '2026-12-28T00:00:00Z' })) };
  await write('이 폰에서'); await send(); await tick(0);
  expect(written).toHaveLength(1); expect(new Set(sentIds()).size).toBe(1);
  expect(vi.mocked(saveConversationMessage).mock.calls.map(call => call[2].revision)).toEqual([0, 2]);
  expect(host.querySelector('.chat-sending')).toBeNull();
  expect(host.textContent).toContain('다른 폰에서');
});
it('another device’s reply is still being written: the message waits its turn, says it has not gone, and goes when that is done (2026-12-29)', async () => {
  let phase: 'running' | 'ready' = 'running';
  stored = { ...stored, generationEnabled: true };
  vi.mocked(fetchConversationReply).mockImplementation(async () => ({ profileId: scope.profileId, conversationId: id, revision: stored.revision, phase: stored.revision ? phase : 'idle', messageId: stored.revision ? 'other-1' : null, requestId: stored.revision ? 'r-1' : null, canRetry: false, failureCode: null }) as never);
  await mount(); moved = true;
  stored = { ...stored, revision: 1, messages: [{ id: 'other-1', content: '다른 폰에서', role: 'user' as const, profileId: scope.profileId, conversationId: stored.id, position: 1, createdAt: '2026-12-29T00:00:00Z' }] as never };
  await write('이 폰에서'); await send(); await tick(3_000);
  expect(line()).toBe(say('worldSendsItself')); expect(written).toHaveLength(0);
  phase = 'ready'; stored = { ...stored, revision: 2, messages: [...stored.messages, { ...stored.messages[0]!, id: 'other-2', content: '네', role: 'assistant' as const, position: 2 }] };
  await tick(90_000);
  expect(written).toHaveLength(1); expect(host.querySelector('.chat-sending')).toBeNull();
});
