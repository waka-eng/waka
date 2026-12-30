// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations`, so the real chat panel can be
 * driven without a server; `prepareConversationOpening` answers a binding with the words it
 * names, as the route does, and refuses one whose line is gone. The drafts, the panel and
 * the device's storage are the real ones.
 *
 * WORDS TYPED IN A CHAT ARE THERE WHEN IT IS OPENED AGAIN (an audit of a student's first week,
 * 2026-12-28): the phone closed the app, the new chat has no address of its own, and it came
 * back empty, without the words or the thought they answered. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConversationPanel } from '../src/components/ConversationPanel';
import { listConversations, prepareConversationOpening } from '../src/lib/api/conversations';
import { ApiError } from '../src/lib/api/http';
import { leftUnsent } from '../src/lib/conversation-drafts';
import type { OpeningSelection } from '../src/lib/conversation-opening';
import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import { dropOldTyped, keepTyped, readTyped } from '../src/lib/typed-answers';
vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(), listConversations: vi.fn(), prepareConversationOpening: vi.fn(), openConversationWithQuestion: vi.fn(async () => { throw new Error('nothing is asked for'); }) }));

const scope = { accountId: 'owner', profileId: 'profile' }, other = { accountId: 'other', profileId: 'profile' };
const ENTRY = '33333333-3333-4333-8333-333333333333', LINE = '고르고 남은 쪽을 아직 아끼는지도 몰라요.', WORDS = '아끼는 게 아니라 후회할까 봐';
const selection: OpeningSelection = { locale: 'ko-KR', text: LINE, source: { kind: 'top_of_mind_entry', id: ENTRY, why: true } };
const binding = { version: 1 as const, locale: 'ko-KR' as const, hash: 'a'.repeat(64), kind: 'source' as const, source: { kind: 'top_of_mind_entry' as const, id: ENTRY, hash: 'h' }, why: true, supports: [] };
let root: Root, host: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); sessionStorage.clear();
  vi.mocked(listConversations).mockResolvedValue({ profileId: scope.profileId, conversations: [], generationEnabled: true });
  vi.mocked(prepareConversationOpening).mockReset().mockResolvedValue({ binding, available: true, provenance: 'application', ask: LINE, sources: [] });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const open = async (from?: OpeningSelection, who = scope, principleId?: string) => { await act(async () => root.unmount()); root = createRoot(host);
  await act(async () => root.render(<ConversationPanel scope={who} id={null} locale="ko-KR" onChoose={vi.fn()} onClose={vi.fn()} initialPrincipleId={principleId} opener={from ? { selection: from, ask: LINE, turn: true } : undefined} />));
  await act(async () => { await new Promise(done => setTimeout(done, 0)); }); };
const field = () => host.querySelector('textarea')!;
const type = (words: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), words); field().dispatchEvent(new Event('input', { bubbles: true })); });

it('a new chat opened with nothing to open on brings back the words, and the thought they answer', async () => {
  await open(selection); await type(WORDS);
  await open();
  expect(field().value).toBe(WORDS);
  expect(host.textContent, 'the thought they answered is not on the page').toContain(LINE);
  expect(vi.mocked(prepareConversationOpening)).toHaveBeenLastCalledWith(scope.profileId, { binding }, expect.anything());
  /* and the thought's own words were never written to the device */
  expect(Object.values(localStorage).join(), 'the line was copied to the device').not.toContain(LINE);
});
it('put away or gone old, it is an empty chat again', async () => {
  await open(selection); await type(WORDS); await type('');
  await open(); expect(field().value).toBe(''); expect(host.textContent).not.toContain(LINE);
  await open(selection); await type(WORDS);
  expect(leftUnsent(scope)!.value.content).toBe(WORDS); expect(leftUnsent(scope, undefined, Date.now() + 8 * 86_400_000)).toBeNull();
});
it('another account on the same phone sees none of it, and signing out takes it', async () => {
  await open(selection); await type(WORDS);
  await open(undefined, other); expect(field().value).toBe(''); expect(host.textContent).not.toContain(LINE);
  keepTyped(scope, 'line:x', { text: WORDS }); keepTyped(other, 'line:x', { text: 'theirs' });
  await clearUnsentDrafts(scope);
  expect([leftUnsent(scope), readTyped(scope, 'line:x'), readTyped(other, 'line:x')?.text]).toEqual([null, null, 'theirs']);
});
it('the line was deleted meanwhile: the words are still theirs, and WAKA says what is gone', async () => {
  await open(selection); await type(WORDS);
  vi.mocked(prepareConversationOpening).mockRejectedValue(new ApiError({ status: 409, code: 'conversation_opening_unavailable', message: 'gone' }));
  await open();
  expect(field().value).toBe(WORDS); expect(host.textContent).not.toContain(LINE);
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-under-flow button')!.click());
  expect(field().value).toBe(WORDS); expect(host.querySelector('.chat-gone')).toBeNull();
});
it('a chat about a principle brings back only what was written about it', async () => {
  await open(selection); await type(WORDS);
  expect(leftUnsent(scope, '44444444-4444-4444-8444-444444444444')).toBeNull();
});
it('a correction half typed is kept a week under what it answers', () => {
  keepTyped(scope, 'line:x', { text: WORDS }); expect(readTyped(scope, 'line:x')).toEqual({ text: WORDS });
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 8 * 86_400_000 }); dropOldTyped(scope); vi.useRealTimers();
  expect(readTyped(scope, 'line:x')).toBeNull();
  keepTyped(scope, 'line:x', { text: WORDS }); keepTyped(scope, 'line:x', { text: ' ' }); expect(readTyped(scope, 'line:x')).toBeNull();
});
