// @vitest-environment jsdom
/**
 * A WAKA REPLY, SEEN AS A PICTURE (founder, 2026-12-28).
 *
 * One act in words under the newest reply, only when the server offers it;
 * nothing is asked for before a press; the picture's question is asked where
 * every next question is; and nothing late is put above what they are reading.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): in `lib/api/conversations` the reads and
 * writes of a chat and of a picture: they are HTTP, and what is under test is
 * what the page does with their answers. The panel, the drawing and its layout
 * are real. The clock is faked for the looks. Every word is invented.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConversationPanel } from '../src/components/ConversationPanel';
import { askTalkDrawing, fetchConversation, fetchConversationReply, fetchTalkDrawing, listConversations, markTalkDrawingSeen, saveConversationMessage, type ApiConversation, type ApiConversationMessage, type ConversationReplyState } from '../src/lib/api/conversations';
import type { SaveDrawing } from '../src/lib/api/inspirations';

vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(), fetchConversation: vi.fn(), fetchConversationReply: vi.fn(), requestConversationReply: vi.fn(),
  stopConversationReply: vi.fn(), listConversations: vi.fn(), saveConversationMessage: vi.fn(), askTalkDrawing: vi.fn(), fetchTalkDrawing: vi.fn(), markTalkDrawingSeen: vi.fn() }));
const scope = { accountId: 'owner', profileId: 'profile' }, id = '11111111-1111-4111-8111-111111111111', at = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;
const SENTENCE = 'The one that stayed on the wall was a single line.', QUESTION = 'Can a late answer be one line too?', NEXT = 'How do I start a late answer?';
const drawing = (over: Partial<SaveDrawing> = {}): SaveDrawing => ({ sentence: SENTENCE, question: QUESTION, first: true, from: [{ thing: 'b', kind: 'inspiration', id: 'postcard', opens: true }, { thing: 'd', kind: 'principle', id: 'p1', opens: true }],
  spec: { arrange: 'meeting', things: [{ id: 'a', words: 'answers that wait' }, { id: 'b', words: 'a one-line postcard' }, { id: 'c', words: 'words sent at once' }, { id: 'd', words: 'start small, fix it daily' }], links: [{ from: 'a', how: 'leads', to: 'c' }, { from: 'b', how: 'leads', to: 'c' }, { from: 'd', how: 'holds_up', to: 'c' }], lit: 'c' } as SaveDrawing['spec'], ...over });
const message = (n: number, role: 'user' | 'assistant', content: string, over: Partial<ApiConversationMessage> = {}): ApiConversationMessage => ({ id: at(n), profileId: scope.profileId, conversationId: id, position: n, role, content, createdAt: '2026-12-28T01:00:00Z', ...over });
let root: Root, host: HTMLDivElement, stored: ApiConversation, state: ConversationReplyState;
const openSave = vi.fn(), openDrawn = vi.fn();
const talk = (picture?: ApiConversationMessage['picture'], over: Partial<ApiConversationMessage> = {}) => { stored = { id, profileId: scope.profileId, revision: 2, createdAt: '2026-12-28T00:00:00Z', updatedAt: '2026-12-28T00:00:00Z', generationEnabled: true,
  messages: [message(1, 'user', 'I answer messages so late'), message(2, 'assistant', 'The wait makes it feel like it has to be better.', { nextAsks: [NEXT], ...(picture ? { picture } : {}), ...over })] } as ApiConversation; };
beforeEach(() => {
  vi.resetAllMocks(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); localStorage.clear(); sessionStorage.clear(); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  state = { profileId: scope.profileId, conversationId: id, messageId: at(1), requestId: at(90), phase: 'ready', revision: 2, failureCode: null, retryAfter: null, runAfter: null, canRetry: false, generationEnabled: true };
  vi.mocked(listConversations).mockResolvedValue({ profileId: scope.profileId, conversations: [], generationEnabled: true });
  vi.mocked(fetchConversation).mockImplementation(async () => structuredClone(stored)); vi.mocked(fetchConversationReply).mockImplementation(async () => structuredClone(state));
  vi.mocked(markTalkDrawingSeen).mockResolvedValue(undefined);
  vi.mocked(saveConversationMessage).mockImplementation(async (_profile, _id, input) => { const n = stored.revision + 1; stored = { ...stored, revision: n, messages: [...stored.messages, message(n, 'user', input.content, { id: input.id })] };
    state = { ...state, phase: 'pending', messageId: input.id, requestId: at(90 + n), revision: n }; return structuredClone(stored); });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.useRealTimers(); });
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const mount = async () => { await act(async () => root.render(<ConversationPanel scope={scope} id={id} locale="en-US" onChoose={vi.fn()} onCreated={vi.fn()} onOpenSave={openSave} onOpenDrawn={openDrawn} onClose={vi.fn()}/>)); await tick(); await tick(); };
const reply = async (content: string, over: Partial<ApiConversationMessage> = {}) => { const n = stored.revision + 1; stored = { ...stored, revision: n, messages: [...stored.messages, message(n, 'assistant', content, over)] }; state = { ...state, phase: 'ready', revision: n }; await tick(1500); await tick(); };
const press = (button: Element | null | undefined) => act(async () => (button as HTMLButtonElement).click());
const see = () => host.querySelector('.chat-picture-ask'), asks = () => [...host.querySelectorAll('.chat-ask')].map(one => one.textContent), figure = () => host.querySelector('.waka-drawing');

it('stands one act under the newest reply, asks for nothing until it is pressed, then stands the picture in its place', async () => {
  talk({ phase: 'offered', asked: false }); vi.mocked(askTalkDrawing).mockResolvedValue({ phase: 'drawing' }); vi.mocked(fetchTalkDrawing).mockResolvedValueOnce({ phase: 'drawing' }).mockResolvedValue({ phase: 'ready', drawing: drawing() });
  await mount(); await tick(20_000);
  expect(see()!.textContent).toBe('See it as a picture'); expect(askTalkDrawing).not.toHaveBeenCalled(); expect(asks()).toEqual([NEXT]);
  (see() as HTMLButtonElement).focus(); await press(see());
  expect(document.activeElement, 'someone on a keyboard is sent back to the top').toBe(host.querySelector('.chat-picture'));
  expect(see()).toBeNull(); expect(host.querySelector('.chat-picture .chat-thinking-dots')).not.toBeNull(); expect(host.querySelector('.chat-picture [role="status"], .chat-picture[role="status"]')!.textContent).toContain('Drawing it');
  await tick(700); await tick(700);
  expect(askTalkDrawing).toHaveBeenCalledTimes(1); expect(vi.mocked(askTalkDrawing).mock.calls[0]!.slice(0, 3)).toEqual([scope.profileId, id, at(2)]);
  expect(document.activeElement).toBe(host.querySelector('.chat-picture'));
  expect(figure()!.textContent).toContain(SENTENCE); expect(host.querySelector('.waka-drawing-ask'), 'its question is asked twice').toBeNull();
  expect(asks(), 'one question, where every next question is').toEqual([QUESTION]); expect(markTalkDrawingSeen).toHaveBeenCalledTimes(1);
  const last = [...host.querySelectorAll('.chat-message')].at(-1)!; expect(last.contains(figure()), 'something of the talk stands under it').toBe(true);
});

it('says so once when there is none, and has nothing there the next time', async () => {
  talk({ phase: 'offered', asked: false }); vi.mocked(askTalkDrawing).mockResolvedValue({ phase: 'none' }); await mount(); await press(see()); await tick();
  expect(host.querySelector('.chat-picture')!.textContent).toBe('This one says more in words.'); expect(host.querySelector('.chat-picture button')).toBeNull(); expect(asks()).toEqual([NEXT]);
  await act(async () => root.unmount()); root = createRoot(host); talk(); await mount(); expect(host.querySelector('.chat-picture')).toBeNull();
});

it('lets them ask again when it did not come', async () => {
  talk({ phase: 'offered', asked: false }); vi.mocked(askTalkDrawing).mockRejectedValueOnce(new Error('down')).mockResolvedValue({ phase: 'ready', drawing: drawing({ first: false }) }); await mount(); await press(see()); await tick();
  expect(see()!.textContent).toBe('The picture did not come. Try again'); await press(see()); await tick(); expect(figure()).not.toBeNull(); expect(markTalkDrawingSeen).not.toHaveBeenCalled();
});

it('stands with the chat when it is opened again, and what it shows opens', async () => {
  talk({ phase: 'ready', drawing: drawing({ first: false }) }); await mount();
  expect(figure()).not.toBeNull(); expect(askTalkDrawing).not.toHaveBeenCalled(); expect(fetchTalkDrawing).not.toHaveBeenCalled();
  await press(host.querySelector('button[data-form="inspiration"]')); expect(openSave).toHaveBeenCalledWith('postcard');
  await press(host.querySelector('button[data-form="principle"]')); expect(openDrawn).toHaveBeenCalledWith(expect.objectContaining({ kind: 'principle', id: 'p1' }));
});

it('begins by itself only when they typed for it and the reply came while they were here', async () => {
  talk({ phase: 'offered', asked: true }); await mount(); await tick(3_000);
  expect(askTalkDrawing, 'an old ask was answered on opening').not.toHaveBeenCalled(); expect(see()).not.toBeNull();
  vi.mocked(askTalkDrawing).mockResolvedValue({ phase: 'ready', drawing: drawing() });
  await press(host.querySelector('.chat-ask')); await tick(); await tick(); expect(see(), 'the act stays under an older reply').toBeNull();
  await reply('One line gets sent, a careful one waits.', { picture: { phase: 'offered', asked: true } });
  expect(askTalkDrawing).toHaveBeenCalledTimes(1); expect(vi.mocked(askTalkDrawing).mock.calls[0]![2]).toBe(at(4)); expect(figure()).not.toBeNull();
});

it('never puts a picture that lands late above what they went on to', async () => {
  talk({ phase: 'offered', asked: false }); vi.mocked(askTalkDrawing).mockResolvedValue({ phase: 'drawing' }); vi.mocked(fetchTalkDrawing).mockResolvedValue({ phase: 'drawing' }); await mount(); await press(see());
  await press(host.querySelector('.chat-ask')); await tick(); await tick(); expect(host.querySelector('.chat-picture')).toBeNull();
  vi.mocked(fetchTalkDrawing).mockResolvedValue({ phase: 'ready', drawing: drawing() }); stored = { ...stored, messages: stored.messages.map(row => row.id === at(2) ? { ...row, picture: { phase: 'ready', drawing: drawing() } } : row) };
  await reply('Start with the thing you wanted to say.'); await tick(9_000); expect(figure()).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host); await mount(); expect(figure(), 'it is there the next time').not.toBeNull();
});

it('leaves a picture that stood where it stood when the talk goes on, and its question goes', async () => {
  talk({ phase: 'ready', drawing: drawing({ first: false }) }); await mount(); await press(host.querySelector('.chat-ask')); await tick(); await tick();
  expect(vi.mocked(saveConversationMessage).mock.calls[0]![2].content).toBe(QUESTION); expect(figure()).not.toBeNull(); expect(asks()).toEqual([]);
  expect([...host.querySelectorAll('.chat-keep-words')], 'a question WAKA wrote is offered as their own words to save').toHaveLength(0);
});
