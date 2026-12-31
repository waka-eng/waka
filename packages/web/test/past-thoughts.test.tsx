// @vitest-environment jsdom
/**
 * HOW THEIR THOUGHTS CHANGED (founder, 2026-12-29: "seeing progress of it evolving via
 * certain inspirations being saved, experiences being experienced sounds so valuable").
 *
 * A thought, what they saved after it, and the thought it became, read downward to the
 * one that stands now. What the server says is stored is what is drawn: nothing between
 * two where nothing was saved, and no line between two that share nothing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data` (the
 * reading), `lib/api` (the verbs a mounted home asks for on boot), `lib/api/top-of-mind`
 * (`fetchPastThoughts`, the page's one read, and `reportLineMet`), `lib/api/principles`,
 * `lib/auth-context` (a signed-in owner), `lib/platform`, `@capacitor/core` and
 * `@capacitor/app`, the canvas (`helpers/canvas-stub`), and `components/ConversationPanel`, a stand-in that records
 * what home hands the chat. The page, the line's page and the navigation are the shipped ones.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { wayOn } from './helpers/under-waka';
import { act } from 'react';
import { useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import en from '../src/lib/i18n/messages/en-US.json';
import { createFeedback } from '../src/lib/api';
import { fetchPastThoughts, type ApiPastThought } from '../src/lib/api/top-of-mind';
import { forgetChatSubjects } from '../src/lib/chat-subjects';

const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'six', text: 'I want evenings where nobody needs me after six', daysAgo: 1 },
  { id: 'founders', text: 'The founders answered at 2am and I trusted them', daysAgo: 9 },
  { id: 'other', text: 'Something unrelated.', daysAgo: 30 },
] }));
const SAVE = vi.hoisted(() => (id: string, preview: string) => ({ inspirationId: id, preview, quote: null, attachments: [], savedAt: '2026-12-20T10:00:00.000Z', lit: [], litFrom: null }));
const STATE = vi.hoisted(() => ({ version: 1, lines: [] as Array<{ id: string; body: string; asks?: string[]; old?: string }>, opener: null as unknown,
  device: { native: false, back: null as null | (() => void) } }));
const reading = vi.hoisted(() => () => ({ id: 'reading', version: STATE.version, reason: 'initial', createdMs: Date.now(), lineReports: true,
  entries: STATE.lines.map((row, sortOrder) => ({ id: row.id, type: 'pattern', body: row.body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder,
    citedSignals: [], createdMs: Date.now(), asks: row.asks ?? [], ...(row.old ? { old: row.old } : {}), ...(row.reaction ? { reaction: row.reaction } : {}), groundSaves: [SAVE('six', 'I want evenings where nobody needs me after six'), SAVE('founders', 'The founders answered at 2am and I trusted them')] })) }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMindVersion: async () => reading(),
  loadTopOfMind: async () => reading() }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reportLineMet: vi.fn(async () => undefined), fetchPastThoughts: vi.fn() }));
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
const SECOND = { id: 'a2', body: 'What would one more free evening change?' };
const one = (id: string, text: string, at: string, more: Partial<ApiPastThought> = {}): ApiPastThought => ({ id, text, at, live: false, follows: false, movedBy: [], groundSaves: [SAVE('other', 'Something unrelated.')] as never, ...more });
const NOW = one('a1', 'You guard your evenings.', '2026-12-20T10:00:00.000Z', { live: true, follows: true, movedBy: [{ ...SAVE('six', 'I want evenings where nobody needs me after six'), talk: 'Staying small' }] as never });
const THEN = one('old', 'You say yes before you look at the week.', '2026-10-04T10:00:00.000Z');
const APART = one('apart', 'Walking first makes you want company.', '2026-11-02T10:00:00.000Z');
const PAST = [NOW, THEN, APART];
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); forgetChatSubjects(); vi.mocked(createFeedback).mockReset().mockResolvedValue({ id: 'f' } as never); vi.mocked(fetchPastThoughts).mockReset().mockResolvedValue({ thoughts: PAST, next: null });
  Object.assign(STATE, { version: 1, lines: [FIRST, SECOND], opener: null }); STATE.device.native = false; STATE.device.back = null;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.restoreAllMocks(); vi.useRealTimers(); });
async function settle(turns = 8, ms = 100) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
const mount = async () => { world = await mountWorld(FACTS, { routerTools: <Where /> }); await settle(); };
const go = async (to: string) => { await act(async () => navigate(to)); await settle(3); };

const sentence = () => world!.container.querySelector<HTMLElement>('.jar-char-bubble .jar-char-bubble-reading');
const row = () => wayOn(world!.container);
const page = () => document.querySelector<HTMLElement>('.waka-over--line');
const words = () => document.querySelector('.waka-over--line .waka-line-said')?.textContent;
const past = () => document.querySelector<HTMLElement>('[data-way-out="past"]');
const thoughts = () => [...past()!.querySelectorAll<HTMLButtonElement>('.waka-past-thought')];
const scroller = () => past()!.querySelector<HTMLElement>('.waka-past')!;
const wayIn = () => [...document.querySelectorAll<HTMLButtonElement>('.waka-line-aside')].find(one => one.textContent === en.pastOpens);
const click = async (node: Element | null | undefined) => { expect(node).toBeTruthy(); await act(async () => { (node as HTMLElement).click(); }); await settle(3); };

it('is one press from the line home says, once there is something before it, and home waits for nothing', async () => {
  await mount();
  await click(row());
  await click(wayIn());
  expect(location.search).toBe('?open=past');
  expect(past()!.textContent).toContain(en.pastTitle);
  expect(vi.mocked(fetchPastThoughts)).toHaveBeenCalledTimes(1);
});

it('calls a thing saved today 오늘, as its own page does', async () => {
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [{ ...NOW, movedBy: [{ ...SAVE('six', 'Saved this morning'), savedAt: new Date().toISOString(), talk: null }] as never }, THEN], next: null });
  await mount(); await go('/?open=past');
  expect(past()!.querySelector('.waka-past-moved .waka-line-day')!.textContent).toBe('Today');
});

it('has no way in and no empty page with one thought or none', async () => {
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [], next: null });
  await mount(); await click(row());
  expect(words()).toBe(FIRST.body);
  expect(wayIn()).toBeUndefined();
  await go('/?open=past');
  expect(past()).toBeNull(); expect(location.search).toBe('');
});

it('is not read before home has stood in front of them', async () => {
  world = await mountWorld(FACTS, { routerTools: <Where /> });
  expect(vi.mocked(fetchPastThoughts)).not.toHaveBeenCalled();
  await settle(8, 200);
  expect(vi.mocked(fetchPastThoughts)).toHaveBeenCalledTimes(1);
});

it('reads downward: a thought, what was saved after it with the talk it was in, and the thought it became', async () => {
  await mount(); await go('/?open=past');
  expect(thoughts().map(node => node.dataset.thought)).toEqual(['apart', 'old', 'a1']);
  const [apart, , now] = [...past()!.querySelectorAll('.waka-past-one')];
  const said = now!.textContent!;
  expect(said).toContain('Staying small');
  expect(said.indexOf('nobody needs me after six')).toBeLessThan(said.indexOf(NOW.text));
  expect(now!.hasAttribute('data-now')).toBe(true); expect(said).toContain(en.pastNow);
  expect(now!.querySelectorAll('.waka-line-stem')).toHaveLength(2);
  /* these two share nothing: no line, and nothing said to have come between */
  const old = past()!.querySelectorAll('.waka-past-one')[1]!;
  expect(old.hasAttribute('data-apart')).toBe(true);
  expect(old.querySelector('.waka-line-stem, .waka-line-from')).toBeNull();
  expect(apart!.hasAttribute('data-apart')).toBe(false);
});

/* 2026-12-30: home kept one that had moved them, this page called the newest "now", and a chat opened on that one. */
it('calls now the thought home says first, though a newer one came, and a new chat opens on it too', async () => {
  const day = new Date().toISOString();
  STATE.lines = [FIRST, { id: 'stays', body: THEN.text, asks: ['Which yes was it?'], reaction: { kind: 'moved', at: day, days: [day.slice(0, 10)] } }] as never;
  await mount(); expect(sentence()!.textContent).toContain(THEN.text);
  await go('/?open=past');
  const lit = [...past()!.querySelectorAll('[data-now]')];
  expect(lit).toHaveLength(1); expect(lit[0]!.textContent).toContain(THEN.text); expect(lit[0]!.textContent).toContain(en.pastNow);
  /* It is the last there is, whenever it was first thought: nothing of a later day stands under "now". */
  const all = [...past()!.querySelectorAll('.waka-past-one')];
  expect(all.at(-1)).toBe(lit[0]); expect(lit[0]!.hasAttribute('data-apart')).toBe(true);
  expect(all.filter(node => node.textContent!.includes(THEN.text)), 'its own day is not lost').toHaveLength(2);
  expect(thoughts().map(node => node.dataset.thought)).toEqual(['apart', 'old', 'a1', 'old']);
  await go('/'); await click(world!.container.querySelector('.waka-home-bar-chat'));
  expect(STATE.opener).toMatchObject({ ask: THEN.text });
});

it('names nothing between two where nothing was saved in between', async () => {
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [{ ...NOW, movedBy: [], live: false }, THEN], next: null });
  STATE.lines = [{ id: 'b1', body: 'You walk before you decide.', asks: [] }];
  await mount(); await go('/?open=past');
  const now = [...past()!.querySelectorAll('.waka-past-one')].at(-1)!;
  expect(now.querySelectorAll('.waka-line-stem')).toHaveLength(1);
  expect(now.querySelector('.waka-line-from')).toBeNull();
  expect(now.hasAttribute('data-now'), 'one that no longer stands was called now').toBe(false);
});

it('opens a thought on the page every line has, talks about it, and comes back to where it was', async () => {
  await mount(); await go('/?open=past');
  await click(thoughts()[1]);
  expect(words()).toBe(THEN.text);
  expect(wayIn(), 'a door back into the page they came from').toBeUndefined();
  await click(document.querySelector('.waka-over--line .chat-back-now'));
  expect(past()).toBeTruthy();
  await click(thoughts()[1]);
  await click([...document.querySelectorAll('.waka-line-asks button')].find(node => node.textContent === en.worldLineMore));
  expect(JSON.stringify(STATE.opener)).toContain(THEN.text);
  expect(JSON.stringify(STATE.opener), 'the chat stands on nothing it came from').toContain('Something unrelated.');
});

it('begins no chat from a line they put into their own words', async () => {
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [NOW, { ...THEN, theirs: true }], next: null });
  await mount(); await go('/?open=past'); await click(thoughts()[0]);
  expect(words()).toBe(THEN.text);
  expect([...document.querySelectorAll('.waka-line-asks button')].map(node => node.textContent)).not.toContain(en.worldLineMore);
});

it('opens an inspiration, and comes back', async () => {
  await mount(); await go('/?open=past');
  await click(past()!.querySelector('[data-ground-save="six"]'));
  expect(location.search).toContain('note=six');
  await act(async () => navigate(-1)); await settle(3);
  expect(past()).toBeTruthy();
});

it('brings what is older in above what is read, which stays where it is', async () => {
  vi.mocked(fetchPastThoughts).mockImplementation(async ({ before } = {}) => before ? { thoughts: [THEN, APART], next: null } : { thoughts: [NOW, one('mid', 'You leave when it gets loud.', '2026-11-20T10:00:00.000Z')], next: 'mid' });
  await mount(); await go('/?open=past');
  const at = scroller();
  Object.defineProperties(at, { clientHeight: { get: () => 500 }, scrollHeight: { get: () => 500 * thoughts().length } });
  at.scrollTop = 100;
  await act(async () => { at.dispatchEvent(new Event('scroll', { bubbles: true })); at.dispatchEvent(new Event('scroll', { bubbles: true })); }); await settle(3);
  expect(vi.mocked(fetchPastThoughts).mock.calls.filter(call => call[0]?.before)).toEqual([[{ profile: VIEWER_ID, before: 'mid' }]]);
  expect(thoughts().map(node => node.dataset.thought)).toEqual(['apart', 'old', 'mid', 'a1']);
  expect(at.scrollTop, 'what was read moved').toBe(100 + 2 * 500);
});

it('says so when it cannot be read, and reads it when asked again', async () => {
  vi.mocked(fetchPastThoughts).mockRejectedValue(new Error('no network'));
  await mount(); await go('/?open=past');
  expect(past()!.textContent).toContain(en.worldDaysFail);
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: PAST, next: null });
  await click(past()!.querySelector('.waka-past-says button'));
  expect(thoughts()).toHaveLength(3);
});

it('opened by its address, it is read though the reading is known only after it was asked for', async () => {
  world = await mountWorld(FACTS, { routerTools: <Where />, initialEntries: ['/?open=past'] }); await settle();
  expect(thoughts()).toHaveLength(3);
});

it('goes home by Escape, and its words can be scrolled by key', async () => {
  await mount(); await go('/?open=past');
  expect(scroller().tabIndex).toBe(0);
  await act(async () => { thoughts()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle(3);
  expect(past()).toBeNull(); expect(location.search).toBe('');
});
