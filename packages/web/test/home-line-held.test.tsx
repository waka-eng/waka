// @vitest-environment jsdom
/**
 * WHAT IS BEING READ STAYS, AND EVERY LINE CAN BE ANSWERED (review, 2026-12-28).
 *
 * A reading that lands is of the next visit home: it changes neither the
 * first line, nor the dots behind it, nor the page a line was opened on, and
 * what is pressed on that page acts on the line it shows. A line that asks
 * has the same page, so it can be corrected like any other.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`,
 * `lib/data` (the reading, which this file changes while home stands), `lib/api` (the verbs a mounted world asks for on
 * boot, and `createFeedback`, the answer's one write), `lib/api/top-of-mind`
 * (`reportLineMet`, what is sent when a line is opened), `lib/api/principles`
 * (one principle), `lib/auth-context` (a signed-in owner), `lib/platform`,
 * `@capacitor/core` and `@capacitor/app` (a phone's own back button, only in
 * the test that presses it), the canvas (`helpers/canvas-stub`), and
 * `components/ConversationPanel`, a stand-in that records what home hands the
 * chat. The page, the bar and the bubble are the shipped ones.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { actName, wayOn } from './helpers/under-waka';
import { lineMark } from '../src/lib/line-mark';
import { act } from 'react';
import { useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { createFeedback } from '../src/lib/api';
import { reportLineMet } from '../src/lib/api/top-of-mind';
import { forgetChatSubjects, noteChatOn } from '../src/lib/chat-subjects';
import { dropConversationDrafts, storeConversationDraft } from '../src/lib/conversation-drafts';

const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'six', text: 'I want evenings where nobody needs me after six', daysAgo: 1 },
  { id: 'founders', text: 'The founders answered at 2am and I trusted them', daysAgo: 9 },
  { id: 'other', text: 'Something unrelated.', daysAgo: 30 },
] }));
const SAVE = vi.hoisted(() => (id: string, preview: string) => ({ inspirationId: id, preview, quote: null, attachments: [], savedAt: '2026-12-20T10:00:00.000Z', lit: [], litFrom: null }));
const STATE = vi.hoisted(() => ({ version: 1, lines: [] as Array<{ id: string; body: string; asks?: string[]; old?: string; earlier?: { id: string; body: string } }>, opener: null as unknown, said: {} as Record<string, unknown>,
  device: { native: false, back: null as null | (() => void) } }));
const reading = vi.hoisted(() => () => ({ id: `reading-${STATE.version}`, version: STATE.version, reason: 'initial', createdMs: Date.now(), lineReports: true,
  entries: STATE.lines.map((row, sortOrder) => ({ id: row.id, type: 'pattern', body: row.body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder,
    citedSignals: [], createdMs: Date.now(), asks: row.asks ?? [], ...(row.old ? { old: row.old } : {}), ...(row.earlier ? { notBehind: true, states: { entryId: row.earlier.id, text: row.earlier.body, groundSaves: [SAVE('six', 'I want evenings where nobody needs me after six')] } } : {}),
    groundSaves: [SAVE('six', 'I want evenings where nobody needs me after six'), SAVE('founders', 'The founders answered at 2am and I trusted them')] })) }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  /* as the server has it: each reading has an id, and an earlier one still says what it said */
  loadTopOfMindVersion: async (id: string) => { const now = reading(); if (id === now.id) { STATE.said[id] = now; return now; } return STATE.said[id] ?? now; },
  loadTopOfMind: async () => { const now = reading(); STATE.said[now.id] = now; return now; } }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reportLineMet: vi.fn(async () => undefined) }));
const PRINCIPLES = vi.hoisted(() => [{ id: 'principle-one', statement: 'Leave room for thought.', type: 'maxim', state: 'held', origin: 'declared', rank: 0, locked: true, heldSince: '2026-10-03T12:00:00Z',
  conflictsWithId: null, createdAt: '2026-10-03T12:00:00Z', citedSignals: [] }]);
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: PRINCIPLES, status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchPrinciples: vi.fn(async () => PRINCIPLES), fetchHunch: vi.fn(async () => null), createFeedback: vi.fn(async () => ({ id: 'f' })) }));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/lib/platform', async original => ({ ...await original<typeof import('../src/lib/platform')>(), get isMobileBuild() { return STATE.device.native; } }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true }, registerPlugin: () => ({}) }));
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(async (_name: string, callback: () => void) => { if (_name === 'backButton') STATE.device.back = callback;
  return { remove: async () => { if (STATE.device.back === callback) STATE.device.back = null; } }; }) } }));
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: (props: { opener?: unknown }) => { STATE.opener = props.opener ?? null; return <main className="chat-page" />; } }));

let world: MountedWorld | undefined, location: ReturnType<typeof useLocation>, navigate: NavigateFunction;
function Where() { location = useLocation(); navigate = useNavigate(); return null; }
const hadAnimate = 'animate' in Element.prototype;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!hadAnimate) (Element.prototype as unknown as { animate: () => void }).animate = () => undefined; });
afterAll(() => { if (!hadAnimate) delete (Element.prototype as unknown as { animate?: unknown }).animate; });
const FIRST = { id: 'a1', body: 'You guard your evenings.', asks: ['Who gets the mornings?'] };
/** The first line, said by an earlier reading in the place of a question: what "Not quite" corrects, now that a line of this reading has Edit alone (2026-12-31). */
const EARLIER = { id: 'q1', body: 'Who gets your evenings?', earlier: FIRST };
const SECOND = { id: 'a2', body: 'What would one more free evening change?' };
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); forgetChatSubjects(); vi.mocked(createFeedback).mockReset().mockResolvedValue({ id: 'f' } as never); vi.mocked(reportLineMet).mockClear();
  Object.assign(STATE, { said: {}, version: 1, lines: [FIRST, SECOND], opener: null }); STATE.device.native = false; STATE.device.back = null;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.restoreAllMocks(); vi.useRealTimers(); });
async function settle(turns = 8, ms = 100) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
const mount = async () => { world = await mountWorld(FACTS, { routerTools: <Where /> }); await settle(); };
const go = async (to: string) => { await act(async () => navigate(to)); await settle(3); };

const sentence = () => world!.container.querySelector<HTMLElement>('.jar-char-bubble .jar-char-bubble-reading');
const label = () => world!.container.querySelector('.jar-char-bubble .jar-char-bubble-of')?.textContent ?? null;
const dots = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];
const row = () => wayOn(world!.container);
const page = () => document.querySelector<HTMLElement>('.waka-over--line');
const said = () => page()?.querySelector('.waka-line-said')?.textContent;
const click = async (node: Element | null | undefined) => { expect(node).toBeTruthy(); await act(async () => { (node as HTMLElement).click(); }); await settle(3); };
const item = async (name: string) => { await click(page()!.querySelector('.waka-line-more > button')); await click([...page()!.querySelectorAll('[role="menuitem"]')].find(one => one.textContent === name)); };
const field = () => world!.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field');
const type = async (node: HTMLInputElement | HTMLTextAreaElement, words: string) => { await act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value')!.set!.call(node, words); node.dispatchEvent(new Event('input', { bubbles: true })); }); };
/** The tab is left and looked at again, and the newest reading comes. */
const comesBack = async (lines: typeof STATE.lines) => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'), hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  /* the mounted world has a clock of its own, which moves by frames */
  const now = Date.now;
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); Date.now = () => now() + 31_000; await vi.advanceTimersByTimeAsync(31_000); });
  Object.assign(STATE, { version: 2, lines }); visibility.mockReturnValue('visible'); hidden.mockReturnValue(false);
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(10, 1_000);
  expect(STATE.said['reading-2'], 'the newer reading was never heard, so nothing is proven').toBeTruthy();
};
const LANDED = [{ id: 'b1', body: 'You trust whoever answers late.' }, { id: 'b2', body: FIRST.body }, { id: 'b3', body: 'Who would you ask first?' }];

it('keeps the page a line was opened on when another reading lands, and Not quite is of the line it shows', async () => {
  STATE.lines = [EARLIER, SECOND]; await mount(); await click(row());
  expect(said()).toBe(FIRST.body);
  await comesBack(LANDED);
  expect(said(), 'the page changed to another line while it was read').toBe(FIRST.body);
  await item('Not quite');
  expect(page()).toBeNull();
  expect(sentence()!.textContent, 'the line being corrected is not in front of them').toBe(FIRST.body);
  /* it stays to be looked at, unstruck, and only the field asks */
  expect(world!.container.querySelector('.waka-reading-old')).toBeNull();
  expect(world!.container.querySelector('.jar-char-bubble')!.textContent).not.toContain('What fits better?');
  expect(field()!.placeholder).toBe('What fits better?');
  await type(field()!, 'It is the mornings.');
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit());
  expect(vi.mocked(createFeedback)).toHaveBeenCalledWith({ targetType: 'top_of_mind_entry', targetId: 'a1', value: 'partly', correctionText: 'It is the mornings.' });
  /* what they wrote themselves is not a line for tomorrow to open on as unread */
  await settle(2); expect(localStorage.getItem(`waka:lines-read:${VIEWER_ID}`)).toContain(lineMark('It is the mornings.'));
});

it('a reading that lands leaves the first line and the dots as they stood, and the one being read', async () => {
  await mount();
  const count = dots().length;
  expect(count).toBeGreaterThan(1);
  await click(dots()[1]); await settle(10);
  expect(sentence()!.textContent).toBe(SECOND.body);
  await comesBack(LANDED);
  expect(sentence()!.textContent, 'the one being read went').toBe(SECOND.body);
  expect(dots()).toHaveLength(count);
  /* a page opened and closed: the one being read still stands */
  await go('/?open=saves'); await go('/'); await settle(10);
  expect(sentence()!.textContent, 'a page closed took it away').toBe(SECOND.body); expect(dots()).toHaveLength(count);
  /* they press on: what is new is behind, and the first is the first */
  const lines: string[] = []; await click(dots()[0]); await settle(10);
  for (let at = 0; at < dots().length; at += 1) { await click(dots()[at]); await settle(10); lines.push(sentence()!.textContent!); }
  expect(new Set(lines).size, `two dots say the same: ${lines.join(' / ')}`).toBe(lines.length);
  expect(lines[0]).toBe(FIRST.body); expect(lines.slice(1)).toEqual(expect.arrayContaining([SECOND.body, LANDED[0]!.body]));
});

it('a line that asks is answered by its row, and its words open the page it can be corrected on', async () => {
  /* 2026-12-29: a question is never first, so it is the dot after what is. */
  STATE.lines = [SECOND];
  await mount(); await click(dots()[1]); await settle(10);
  expect([label(), sentence()!.textContent, actName(row()!)]).toEqual(['A question for you', SECOND.body, 'Answer']);
  expect(world!.container.querySelector('.jar-char-bubble-door')?.getAttribute('aria-label')).toBe('A question for you. See where this came from');
  await act(async () => { sentence()!.click(); }); await settle(3);
  expect(said()).toBe(SECOND.body);
  expect(page()!.querySelectorAll('[data-ground-save]')).toHaveLength(2);
  expect(page()!.querySelector('.waka-line-ask')?.textContent).toBe('Answer');
  await item('Edit');
  expect(page()!.hasAttribute('data-writing'), 'it is not corrected where it stands').toBe(true);
  expect(page()!.querySelectorAll('[data-ground-save]')).toHaveLength(2);
});

it('an answer that does not go is given back in the field, and nothing says it is rethinking', async () => {
  vi.mocked(createFeedback).mockRejectedValueOnce(new Error('down'));
  STATE.lines = [EARLIER, SECOND]; await mount(); await click(row()); await item('Not quite');
  await type(field()!, 'It is the mornings.');
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle(3);
  expect(field()?.value).toBe('It is the mornings.');
  expect(world!.container.querySelector('.waka-home-bar-notice')?.textContent).toContain('Your words aren’t saved yet.');
  expect(localStorage.getItem(`waka:lines-read:${VIEWER_ID}`) ?? '').not.toContain(lineMark('It is the mornings.'));
  expect(world!.container.querySelector('.jar-char-bubble')!.textContent).not.toContain('Rethinking');
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle(2);
  expect(vi.mocked(createFeedback)).toHaveBeenCalledTimes(2);
  expect(world!.container.querySelector('.jar-char-bubble')!.textContent).toContain('Rethinking');
  expect(world!.container.querySelector('.waka-home-bar-notice')).toBeNull();
});

it('an answer the network never answers for is given back too, not rethought for ever', async () => {
  vi.mocked(createFeedback).mockImplementationOnce(() => new Promise(() => undefined));
  STATE.lines = [EARLIER, SECOND]; await mount(); await click(row()); await item('Not quite');
  await type(field()!, 'It is the mornings.');
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle(2);
  expect(world!.container.querySelector('.jar-char-bubble')!.textContent).toContain('Rethinking');
  await settle(4, 10_000);
  expect(field()?.value).toBe('It is the mornings.');
  expect(world!.container.querySelector('.jar-char-bubble')!.textContent).not.toContain('Rethinking');
});

it('says a line was opened when its page is', async () => {
  await mount();
  expect(vi.mocked(reportLineMet).mock.calls.filter(([, act]) => act === 'opened')).toEqual([]);
  await click(row());
  expect(vi.mocked(reportLineMet).mock.calls.filter(([, act]) => act === 'opened')).toEqual([['a1', 'opened']]);
});

it('a chat already begun on a line is gone on with, from its row and from its page', async () => {
  STATE.lines = [SECOND];
  await mount(); noteChatOn(VIEWER_ID, SECOND.body, 'begun-chat'); await go('/?open=saves'); await go('/'); await click(dots()[1]); await settle(10);
  const going = actName(row()!);
  expect(going).toBe('Keep talking');
  await click(sentence()); expect(page()!.querySelector('.waka-line-ask')?.textContent).toBe(going);
  await click(page()!.querySelector('.waka-line-ask'));
  expect(location.pathname + location.search).toContain('begun-chat');
  expect(STATE.opener, 'a second chat was begun').toBeNull();
  /* and a line that states, from its page */
  world!.unmount(); STATE.lines = [FIRST];
  await mount(); noteChatOn(VIEWER_ID, FIRST.body, 'begun-too'); await click(row());
  expect(page()!.querySelector('.waka-line-ask')?.textContent, 'the question again, for a second chat').toBe(going);
});

it('a principle opened from home shows their next question, and the press takes it to the chat already said', async () => {
  const one = PRINCIPLES[0] as (typeof PRINCIPLES)[number] & { asks?: string[] };
  one.asks = ['Who gets the empty hour?', 'What fills it first?'];
  try {
    await mount(); await go('/?open=line&line=principle-one');
    expect(page()!.querySelector('.waka-line-ask')?.textContent).toBe(one.asks[0]);
    await click(page()!.querySelector('.waka-line-ask'));
    expect(STATE.opener).toMatchObject({ ask: 'Leave room for thought.', say: one.asks[0], asks: one.asks, selection: { source: { kind: 'principle', id: 'principle-one' } } });
  } finally { delete one.asks; }
});

it('"<" while a principle opened from home is being edited leaves the edit first, and asks when words were typed', async () => {
  await mount(); await go('/?open=line&line=principle-one');
  expect(said()).toBe('Leave room for thought.');
  const back = () => click(page()!.querySelector('.chat-back-now'));
  const words = () => page()?.querySelector<HTMLTextAreaElement>('textarea.jar-ground-edit');
  await item('Edit'); await back();
  expect([words(), said()], 'nothing was typed, and it asked or left').toEqual([null, 'Leave room for thought.']);
  await item('Edit'); await type(words()!, 'Leave room for rest.'); await back();
  expect(words()?.value, 'the typed words went with no question').toBe('Leave room for rest.');
  const asks = page()!.querySelector('[role="alert"]')!;
  expect(asks.textContent).toContain('Discard your changes?');
  await click([...asks.querySelectorAll('button')].find(one => one.textContent === 'Keep editing'));
  expect(words()?.value).toBe('Leave room for rest.');
  await back(); await click([...page()!.querySelectorAll('[role="alert"] button')].find(one => one.textContent === 'Discard'));
  expect(said()).toBe('Leave room for thought.');
  /* left with the field open, it is closed the next time */
  await item('Edit'); await go('/'); await go('/?open=line&line=principle-one');
  expect(words()).toBeNull();
});

it('the phone’s own back goes from an opened principle to the list, and from there home', async () => {
  await mount(); STATE.device.native = true; await go('/?open=principles'); await click(world!.container.querySelector('.waka-held-open'));
  expect(location.pathname).toBe('/principles/principle-one');
  await act(async () => STATE.device.back!()); await settle(3);
  expect(location.pathname + location.search).toBe('/?open=principles');
});

it('the address of a pair or a just-made save, with nothing of it left, is home at once', async () => {
  await mount();
  await act(async () => navigate('/?open=line&line=six')); await settle(2, 10);
  expect(page()).toBeNull();
  expect(location.pathname + location.search).toBe('/');
});

/* The phone closes an app whenever it likes (an audit of a student's first week, 2026-12-28): what
   was half typed under Not quite went with it, where a chat's words are kept. */
it('what was half typed under Not quite is there when home is opened again, with the line it answers', async () => {
  STATE.lines = [EARLIER, SECOND]; await mount(); await click(row()); await item('Not quite'); await type(field()!, 'It is the morn');
  world!.unmount(); await mount();
  expect([sentence()!.textContent, field()!.value]).toEqual([FIRST.body, 'It is the morn']);
  expect(document.activeElement, 'a keyboard came up unasked').not.toBe(field());
  await type(field()!, 'It is the mornings.');
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle(2);
  world!.unmount(); await mount();
  expect(field(), 'sent, and still in the field').toBeNull();
});
it('its line gone, or put away, home opens as it does', async () => {
  STATE.lines = [EARLIER, SECOND]; await mount(); await click(row()); await item('Not quite'); await type(field()!, 'It is the morn');
  world!.unmount(); STATE.lines = [SECOND]; await mount();
  /* what is left only asks, and a question is never first (founder, 2026-12-29) */
  expect([sentence()!.textContent, field()]).toEqual(['It’s too soon to say it in one line. I’m still reading.', null]);
  world!.unmount(); STATE.lines = [EARLIER, SECOND]; await mount();
  await act(async () => { field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
  world!.unmount(); await mount(); expect(field()).toBeNull();
  /* a phone has no Escape, and home opened on this row with nowhere to save: its "<" is seen */
  await click(row()); await item('Not quite'); await type(field()!, 'It is the morn'); world!.unmount(); await mount();
  await click(world!.container.querySelector('.waka-home-bar-answer > .waka-back'));
  expect([field(), Boolean(world!.container.querySelector('.waka-home-bar-door'))]).toEqual([null, true]);
  world!.unmount(); await mount(); expect(field()).toBeNull();
});
it('home\'s chat opens on the words left unsent before a new thought, on the line they answer', async () => {
  const scope = { accountId: 'account-1', profileId: VIEWER_ID }, id = '33333333-3333-4333-8333-333333333333', OLD = { id, body: 'You trust whoever answers late.' };
  STATE.lines = [FIRST, OLD];
  const chat = () => click(world!.container.querySelector('.waka-home-bar-chat') ?? [...world!.container.querySelectorAll('.waka-home-bar-round')].at(-1));
  await mount(); await chat(); expect((STATE.opener as { ask: string }).ask).toBe(FIRST.body);
  storeConversationDraft(scope, `new:opening:en-US:top_of_mind_entry:${id}:true::`, { id: crypto.randomUUID(), writer: crypto.randomUUID(), updatedAt: Date.now(), revision: 0, pending: false, content: 'Only once',
    opening: { version: 1, locale: 'en-US', hash: 'a'.repeat(64), kind: 'source', source: { kind: 'top_of_mind_entry', id, hash: 'h' }, why: true, supports: [] } });
  world!.unmount(); STATE.opener = null; await mount(); await chat();
  expect((STATE.opener as { ask: string }).ask).toBe(OLD.body);
});
it('and on a chat already begun, once WAKA has gone on and the words are under it, until that chat is deleted', async () => {
  const scope = { accountId: 'account-1', profileId: VIEWER_ID }, begun = '44444444-4444-4444-8444-444444444444';
  storeConversationDraft(scope, begun, { id: crypto.randomUUID(), writer: crypto.randomUUID(), updatedAt: Date.now(), revision: 1, pending: false, content: 'It stays longer' });
  const chat = () => click([...world!.container.querySelectorAll('.waka-home-bar-round')].at(-1));
  await mount(); await chat(); expect(location.pathname).toBe(`/chat/${begun}`);
  world!.unmount(); dropConversationDrafts(scope, begun); await mount(); await go('/'); await chat(); expect(location.pathname).toBe('/chat/new');
});
/* The server opens no new chat on a line they put right (`conversation-readings`), and is sent words it does not hold. */
it('home\'s chat does not open on a line they put right, nor on words left under it before', async () => {
  const scope = { accountId: 'account-1', profileId: VIEWER_ID }, id = '55555555-5555-4555-8555-555555555555', RIGHT = { id, body: 'My evenings are for my sister.', old: 'You guard your evenings.', asks: ['Who gets the mornings?'] };
  STATE.lines = [RIGHT, { ...SECOND, id: 'a2' }];
  const chat = () => click([...world!.container.querySelectorAll('.waka-home-bar-round')].at(-1));
  await mount(); await chat(); expect((STATE.opener as { ask: string }).ask).toBe(SECOND.body);
  storeConversationDraft(scope, `new:opening:en-US:top_of_mind_entry:${id}:true::`, { id: crypto.randomUUID(), writer: crypto.randomUUID(), updatedAt: Date.now(), revision: 0, pending: false, content: 'Only once',
    opening: { version: 1, locale: 'en-US', hash: 'a'.repeat(64), kind: 'source', source: { kind: 'top_of_mind_entry', id, hash: 'h' }, why: true, supports: [] } });
  world!.unmount(); STATE.opener = null; await mount(); await chat();
  expect((STATE.opener as { ask?: string } | null)?.ask).not.toBe(RIGHT.body);
});
