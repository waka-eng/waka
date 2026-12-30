// @vitest-environment jsdom
/**
 * REACTING TO THE TOP OF MIND, IN THE REAL HOME (founder, 2026-12-29: "so reacting is so
 * easy"): one press, what WAKA says and offers, the way back, and when it is not there.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data` (three
 * saves and one reading over them), `lib/api` (what a mounted home asks for on boot),
 * `lib/api/principles` (none, so nothing stands before the line), `lib/auth-context` (a
 * signed-in owner), the canvas (`helpers/canvas-stub`), `components/ConversationPanel` (a
 * stand-in that records what home hands the chat), and `lib/api/top-of-mind`, for the one
 * request a press makes, so that one that fails can be held here, and `useBroadcastFeed` of
 * `lib/use-together-door` (what somebody shared, which stands over the line; what is set
 * aside is the real one). The rules of a press are `line-reactions.test.tsx`; jsdom lays nothing out, so which of the two places
 * the five stand in is in the pictures.
 */
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { forgetStill, markStill } from '../src/lib/still-days';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'six', text: 'I want evenings where nobody needs me after six', daysAgo: 1 },
  { id: 'founders', text: 'The founders who gave up their evenings to answer at 2am were the ones I trusted', daysAgo: 9 },
  { id: 'other', text: 'Something unrelated.', daysAgo: 30 },
] }));
const STATE = vi.hoisted(() => ({ reading: true, hunch: null as null | { id: string; body: string; inspirationIds: string[]; status: 'pending'; asks?: string[]; chatId?: string | null }, opener: null as unknown, shared: [] as unknown[] }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadSignals: async () => [{ id: 'sig', inspirationIds: ['six', 'founders'], statement: 'Evenings', status: 'active',
    confidence: 60, evidenceCount: 2, lastEvidenceMs: Date.now(), createdMs: Date.now(), locked: false, unsupported: false }],
  loadTopOfMind: async () => STATE.reading ? ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [{
    id: 'entry', type: 'tension', body: 'You ask for evenings nobody can touch.', belief: null, prompt: null, locked: false, pinned: false,
    dismissed: false, sortOrder: 0, citedSignals: [{ id: 'sig', statement: 'Evenings' }], createdMs: Date.now(),
    /* as `packages/api/src/lib/shared-words.ts` serves them: spans of `preview` */
    asks: ['What would one more free evening change?'], groundSaves: [
      { inspirationId: 'six', preview: 'I want evenings where nobody needs me after six', quote: null, attachments: [], savedAt: '2026-12-26T10:00:00.000Z', lit: [{ start: 7, end: 15, text: 'evenings' }], litFrom: 'overlap' },
      { inspirationId: 'founders', preview: 'The founders who gave up their evenings to answer at 2am were the ones I trusted', quote: null, attachments: [], savedAt: '2026-12-18T10:00:00.000Z', lit: [{ start: 31, end: 39, text: 'evenings' }], litFrom: 'overlap' },
    ] }] }) : null,
}));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchPrinciples: vi.fn(async () => []), fetchHunch: vi.fn(async () => STATE.hunch) }));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: (props: { opener?: unknown }) => { STATE.opener = props.opener ?? null; return <main className="chat-page" />; } }));

vi.mock('../src/lib/use-together-door', async original => ({ ...await original<typeof import('../src/lib/use-together-door')>(),
  useBroadcastFeed: () => ({ shared: STATE.shared, archived: [], settled: true, refresh: () => undefined, markSavedLocally: () => undefined, markArchivedLocally: () => undefined }) }));

const API = vi.hoisted(() => ({ react: vi.fn() }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reactToLine: API.react, reportReactionDay: async () => undefined, fetchPastThoughts: async () => ({ thoughts: [], next: null }) }));

let world: MountedWorld | undefined;
const hadAnimate = 'animate' in Element.prototype;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!hadAnimate) (Element.prototype as unknown as { animate: () => void }).animate = () => undefined; });
afterAll(() => { if (!hadAnimate) delete (Element.prototype as unknown as { animate?: unknown }).animate; });
beforeEach(() => { localStorage.clear(); STATE.reading = true; STATE.hunch = null; STATE.opener = null; STATE.shared = []; API.react.mockReset().mockImplementation(async (_id: string, _line: string, kind: string | null) => kind && { kind, at: new Date().toISOString(), days: [] }); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); });
async function settle(turns = 10) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(200); }); } }

const all = (selector: string) => [...world!.container.querySelectorAll<HTMLElement>(selector)];
const five = () => all('.waka-feel--under .waka-feel-one'), mark = () => all('.waka-felt')[0], says = () => all('.waka-feel-says')[0]?.textContent, row = () => all('.jar-char-bubble .jar-char-bubble-act')[0]!;
const LINE = 'You ask for evenings nobody can touch.', line = () => all('.jar-char-bubble .jar-char-bubble-reading')[0]?.textContent;
const press = async (node: HTMLElement) => { await act(async () => node.click()); await settle(1); };
const feel = (kind: string) => press(five().find(node => node.dataset.feel === kind)!);

it('one press: it is on the corner, WAKA says what it will do, and nothing else moved; pressed there, it is gone', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(five()).toHaveLength(5); expect(five()[0]!.textContent, 'not named the first time').toContain('Love it');
  await feel('moved');
  expect(API.react).toHaveBeenLastCalledWith('entry', LINE, 'moved', expect.anything());
  expect(five()).toHaveLength(0); expect(mark()!.dataset.felt).toBe('moved'); expect(document.activeElement).toBe(mark());
  expect(says()).toBe('I’ll keep this one around longer.'); expect(line()).toBe(LINE); expect(row().textContent).toBe('See where this came from');
  await press(mark()!);
  expect(API.react).toHaveBeenLastCalledWith('entry', LINE, null, []);
  expect(mark()).toBeUndefined(); expect(five()).toHaveLength(5); expect(says()).toBe('');
  expect(five()[0]!.textContent, 'named after they have pressed one').toBe('\u{1F493}');
});
it('🔥: the row is one small thing to do, and only a press of it begins a chat', async () => {
  world = await mountWorld(FACTS); await settle();
  await feel('try');
  expect(row().textContent).toBe('Pick one thing for today'); expect(STATE.opener, 'a chat began at the emoji').toBeNull();
  await press(row()); await settle(2);
  expect(STATE.opener).toMatchObject({ say: 'Help me pick one small thing I can do today with this thought.', selection: { source: { kind: 'top_of_mind_entry', id: 'entry' } } });
});
it('🔥 pressed, and then they wrote of not going on: the thought stands with nothing under it, and nothing to press', async () => {
  onTestFinished(forgetStill);
  world = await mountWorld(FACTS); await settle(); await feel('try'); expect(row().textContent).toBe('Pick one thing for today');
  await act(async () => { markStill(VIEWER_ID); }); await settle(1);
  expect(line()).toBe(LINE); expect(all('.jar-char-bubble-act, .waka-feel-one, .waka-feel-open')).toHaveLength(0);
});
it('and with no thought yet WAKA is simply there: no early question, no screenshots asked for', async () => {
  onTestFinished(forgetStill); STATE.reading = false; STATE.hunch = { id: 'h', body: 'Do you want the evening back?', inspirationIds: ['six'], status: 'pending' };
  world = await mountWorld(FACTS); await settle(); expect(all('.jar-char-bubble')).not.toHaveLength(0);
  await act(async () => { markStill(VIEWER_ID); }); await settle(1);
  expect(all('.jar-char-bubble')).toHaveLength(0);
});
it('a new chat brings the thought; after they wrote of not going on it opens empty, and nothing is said of why', async () => {
  onTestFinished(forgetStill);
  const newChat = async () => { STATE.opener = null; await press(all('.waka-home-bar-chat')[0]!); await settle(2); };
  world = await mountWorld(FACTS); await settle(); await newChat();
  expect(STATE.opener).toMatchObject({ ask: LINE });
  world.unmount(); await act(async () => { history.replaceState(null, '', '/'); });
  world = await mountWorld(FACTS); await settle(); await act(async () => { markStill(VIEWER_ID); }); await newChat();
  expect(STATE.opener).toEqual(expect.objectContaining({ empty: true })); expect(STATE.opener).toMatchObject({ ask: undefined, greets: undefined, selection: undefined, asks: undefined });
});
it('🙅: the line stays under their eyes until they leave, and is not said when they come back; taken back first, it is', async () => {
  world = await mountWorld(FACTS); await settle();
  const leave = async () => { await press(row()); await settle(2); await act(async () => { document.querySelector('.waka-over--line')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle(3); };
  await feel('no'); await settle(5);
  expect(line()).toBe(LINE); expect(says()).toBe('Got it. I won’t say this again.');
  await press(mark()!); await leave();
  expect(line()).toBe(LINE);
  await feel('no'); await leave();
  expect(line()).not.toBe(LINE);
});
it('one that did not arrive is taken off, and said, and can be pressed again', async () => {
  API.react.mockRejectedValue(new Error('down'));
  world = await mountWorld(FACTS); await settle();
  await feel('me');
  expect(mark()).toBeUndefined(); expect(five()).toHaveLength(5); expect(says()).toBe('That didn’t reach me. Press it again.');
});
it('where nothing fits under WAKA, a mark in the row opens the five in the row\'s place', async () => {
  world = await mountWorld(FACTS); await settle();
  const open = all('.waka-feel-open')[0]!;
  expect([open.getAttribute('aria-label'), open.getAttribute('aria-expanded')]).toEqual(['React', 'false']);
  await press(open);
  expect(open.getAttribute('aria-expanded')).toBe('true'); expect(all('.waka-feel--row .waka-feel-one')).toHaveLength(5);
  await press(all('.waka-feel--row [data-feel=think]')[0]!);
  expect(mark()!.dataset.felt).toBe('think'); expect(row().textContent).toBe('See where this came from');
});
it('offline there is nothing to press, and before there is a thought there is nothing to feel at', async () => {
  world = await mountWorld(FACTS); await settle();
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await act(async () => { window.dispatchEvent(new Event('offline')); }); await settle(1);
  expect(all('.waka-feel-one, .waka-feel-open')).toHaveLength(0);
  online.mockRestore(); await act(async () => { window.dispatchEvent(new Event('online')); });
  world.unmount(); STATE.reading = false;
  world = await mountWorld(FACTS); await settle();
  expect(all('.waka-feel-one, .waka-feel-open')).toHaveLength(0);
});
it('while something shared is asked about there are no emoji anywhere; past it, on the line, they are back', async () => {
  STATE.shared = [{ id: 'shared-1', listId: 'list-1', listTitle: 'Shared', groupId: 'group-1', groupName: 'Tuesday group', position: 0, kind: 'text', body: 'A quiet hour before the day begins', secondaryText: null, attribution: null, url: null, revision: 1, saveTimes: 0, publishedAt: new Date().toISOString(), dismissedAt: null }];
  world = await mountWorld(FACTS); await settle();
  expect(all('[data-broadcast-bubble]')).toHaveLength(1);
  expect(all('.waka-feel-one, .waka-feel-open, .waka-felt')).toHaveLength(0);
  const dots = all('.jar-char-line-go'), now = dots.findIndex(dot => dot.getAttribute('aria-current') === 'true');
  await press(dots[now + 1]!); await settle(4);
  expect(all('[data-broadcast-bubble]')).toHaveLength(0);
  expect(line()).toBe(LINE); expect(five()).toHaveLength(5);
});
