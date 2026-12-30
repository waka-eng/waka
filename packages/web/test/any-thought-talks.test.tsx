// @vitest-environment jsdom
/**
 * ANY THOUGHT THAT STANDS ON HOME MAY OPEN A CHAT, AND ITS PAGE HAS A WAY ON
 * (2026-12-29). Home said three thoughts, Chat opened on a silent WAKA, and the page of
 * the first of them had only the way back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data` (a
 * reading that only asks, with what stands in for it), `lib/api` and `lib/api/principles`
 * (nothing else to say), `lib/api/conversations` (no talk before), `lib/auth-context` (a
 * signed-in owner), the canvas (`helpers/canvas-stub`), and `components/ConversationPanel` (a stand-in that keeps
 * what home hands the chat). Timers are faked so home can be stepped.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { forgetChatSubjects } from '../src/lib/chat-subjects';
import { forgetStill, heardStill } from '../src/lib/still-days';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'bench', text: 'A bench by the canal, one other person on it.', daysAgo: 1 }] }));
const STATE = vi.hoisted(() => ({ states: {} as object, asked: null as string | null, body: 'What if you sang to four people first?', opener: undefined as undefined | null | { ask?: string; empty?: boolean; selection?: { source: object } } }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS), loadSignals: async () => [],
  loadTopOfMind: async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [{ id: 'asks', type: 'pattern', body: STATE.body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder: 0,
    citedSignals: [], groundSaves: [], asks: [], chatId: STATE.asked, createdMs: Date.now(), states: STATE.states }] }) }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(), fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPrinciples: vi.fn(async () => []) }));
vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(), fetchLastTalk: vi.fn(async () => null) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' }, profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: (props: { opener?: never }) => { STATE.opener = props.opener ?? null; return <main className="chat-page" />; } }));

const SAID = 'You are after rooms small enough to hear one person.', CHAT = '11111111-1111-4111-8111-111111111111';
const ground = { inspirationId: 'bench', preview: 'A bench by the canal, one other person on it.', quote: null, attachments: [], savedAt: '2026-12-20T10:00:00.000Z' };
const EARLIER = { entryId: 'old-line', text: SAID, groundSaves: [ground] }, PATTERN = { signalId: 'signal-room', text: SAID, groundSaves: [ground] };
const FROM = { earlier: { kind: 'top_of_mind_entry', id: 'old-line', why: true }, pattern: { kind: 'inspiration', id: 'bench', hunch: 'signal-room' } };
let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); forgetChatSubjects(); STATE.asked = '22222222-2222-4222-8222-222222222222'; STATE.body = 'What if you sang to four people first?'; STATE.opener = undefined; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); });
async function settle(turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); } }
/** The one question of the reading has its chat already, so nothing of this reading is fresh. */
const open = async (states: object) => { STATE.states = states; world = await mountWorld(FACTS); await settle(); };
const press = async (what: string) => { await act(async () => document.querySelector<HTMLButtonElement>(what)!.click()); await settle(); };
const page = () => document.querySelector<HTMLElement>('.waka-over--line')!;

it.each([['a line of an earlier reading', EARLIER, FROM.earlier], ['a pattern', PATTERN, FROM.pattern]])('Chat opens on %s that stands on home, never on silence', async (_name, states, source) => {
  await open(states);
  await press('.waka-home-bar-chat');
  expect(STATE.opener).toMatchObject({ ask: SAID, selection: { text: SAID, source } });
});

it.each([['a line of an earlier reading', EARLIER, FROM.earlier], ['a pattern', PATTERN, FROM.pattern]])('the page of %s has one way on, to a chat about it', async (_name, states, source) => {
  await open(states);
  await press('.jar-char-bubble-reading');
  const ways = [...page().querySelectorAll<HTMLButtonElement>('button')].filter(one => one.textContent === 'Tell me more');
  expect(ways).toHaveLength(1);
  await act(async () => ways[0]!.click()); await settle();
  expect(STATE.opener).toMatchObject({ ask: SAID, selection: { source } });
});

it('one that has its chat goes on there, and is not brought as new', async () => {
  await open({ ...EARLIER, chatId: CHAT });
  await press('.jar-char-bubble-reading');
  expect(page().textContent).toContain('Keep talking'); expect(page().textContent).not.toContain('Tell me more');
  world!.unmount(); await open({ ...EARLIER, chatId: CHAT });
  await press('.waka-home-bar-chat');
  expect(STATE.opener?.ask).toBeUndefined();
});

it('a line of this reading with no question written for it has a way on too', async () => {
  STATE.asked = null; STATE.body = SAID; await open(null as never);
  await press('.jar-char-bubble-reading');
  expect(page().textContent).toContain('Tell me more');
});

it('that day and the next, after words of not going on, WAKA brings nothing and is there', async () => {
  onTestFinished(forgetStill);
  await open(EARLIER); await act(async () => { heardStill(VIEWER_ID, true); }); await settle(2);
  await press('.waka-home-bar-chat');
  expect(document.querySelector('.chat-page')).not.toBeNull(); expect(STATE.opener?.ask).toBeUndefined();
});
