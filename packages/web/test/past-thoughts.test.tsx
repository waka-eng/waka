// @vitest-environment jsdom
/**
 * HOW THEIR THOUGHTS CHANGED (founder, 2026-12-29: "seeing progress of it evolving via
 * certain inspirations being saved, experiences being experienced sounds so valuable").
 *
 * One thought at a time, which WAKA says; over it the thought it came after, and between the
 * two what they saved in between (2026-12-31). What the server says is stored is what is drawn:
 * nothing between two where nothing was, and nothing above one that shares nothing with the last.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data` (the
 * reading), `lib/api` (the verbs a mounted home asks for on boot), `lib/api/top-of-mind`
 * (`fetchPastThoughts`, the page's one read, and `reportLineMet`), `lib/api/principles`,
 * `lib/auth-context` (a signed-in owner), `lib/platform`, `@capacitor/core` and
 * `@capacitor/app`, the canvas (`helpers/canvas-stub`), `lib/then-now-card`'s
 * `renderThenNow` (a picture jsdom cannot draw: what it is handed is what is held), and `components/ConversationPanel`, a stand-in that records
 * what home hands the chat. The page, the line's page and the navigation are the shipped ones.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { readFileSync } from 'node:fs';
import { wayOn } from './helpers/under-waka';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import en from '../src/lib/i18n/messages/en-US.json';
import { createFeedback } from '../src/lib/api';
import { fetchPastThoughts, type ApiPastThought } from '../src/lib/api/top-of-mind';
import { usePastThoughts, type Past } from '../src/lib/past-thoughts';
import { renderThenNow } from '../src/lib/then-now-card';
import { forgetStill, heardStill } from '../src/lib/still-days';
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

vi.mock('../src/lib/then-now-card', async original => ({ ...await original<typeof import('../src/lib/then-now-card')>(), renderThenNow: vi.fn(async () => ({ blob: new Blob(['card']), width: 1080, height: 1920, fields: {} })) }));

let world: MountedWorld | undefined, location: ReturnType<typeof useLocation>, navigate: NavigateFunction;
function Where() { location = useLocation(); navigate = useNavigate(); return null; }
const hadAnimate = 'animate' in Element.prototype;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!hadAnimate) (Element.prototype as unknown as { animate: () => void }).animate = () => undefined; });
afterAll(() => { if (!hadAnimate) delete (Element.prototype as unknown as { animate?: unknown }).animate; });
const FIRST = { id: 'a1', body: 'You guard your evenings.', asks: ['Who gets the mornings?'] };
const SECOND = { id: 'a2', body: 'What would one more free evening change?' };
const one = (id: string, text: string, at: string, more: Partial<ApiPastThought> = {}): ApiPastThought => ({ id, text, at, live: false, follows: false, mayShare: true, movedBy: [], groundSaves: [SAVE('other', 'Something unrelated.')] as never, ...more });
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
const said = () => past()!.querySelector<HTMLButtonElement>('.waka-past-thought')!;
const before = () => past()!.querySelector<HTMLButtonElement>('.waka-past-before');
const fell = () => [...past()!.querySelectorAll<HTMLButtonElement>('.waka-past-save')];
const label = () => past()!.querySelector('.waka-past-thought .jar-char-bubble-of')!.textContent;
const way = (word: string) => [...past()!.querySelectorAll<HTMLButtonElement>('.waka-past-ways button')].find(node => node.textContent === word)!;
const lights = () => [...past()!.querySelectorAll<HTMLElement>('.waka-past-lights i')];
const back = () => click(way(en.pastBefore)), then = () => click(way(en.pastThen));
/** From the one that stands to the first, one press at a time. */
async function everyOne() { const all = [said().dataset.thought]; while (!way(en.pastBefore).hasAttribute('aria-disabled')) { await back(); all.unshift(said().dataset.thought); } return all; }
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
  expect(past()!.querySelector('.waka-past-save .waka-line-day')!.textContent).toBe('Today');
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

it('opens on what stands now, over it what was saved in between with its talk, and over that the thought before', async () => {
  await mount(); await go('/?open=past');
  expect(said().dataset.thought).toBe('a1'); expect(label()).toBe(en.pastNow);
  expect(before()!.textContent).toContain(THEN.text);
  expect(fell().map(node => node.dataset.groundSave)).toEqual(['six']);
  expect(fell()[0]!.textContent).toContain('Staying small');
  expect(past()!.querySelectorAll('.waka-companion'), 'WAKA is not there to say it').toHaveLength(1);
  expect(way(en.pastThen).getAttribute('aria-disabled')).toBe('true');
  expect(past()!.textContent, 'a reason was given').not.toMatch(/because|so that|better/i);
});

it('goes back one at a time, and on again; where two share nothing the place above is empty and the lights have a gap', async () => {
  await mount(); await go('/?open=past');
  const gap = () => { const at = lights().map(node => Number.parseFloat(node.style.left)); return at.slice(1).map((x, index) => x - at[index]!); };
  expect(gap()[0], 'as near as one that came from it').toBeGreaterThan(gap()[1]!);
  await back();
  expect(said().dataset.thought).toBe('old'); expect(before()).toBeNull(); expect(fell()).toEqual([]);
  await back();
  expect(said().dataset.thought).toBe('apart'); expect(way(en.pastBefore).getAttribute('aria-disabled')).toBe('true');
  await back(); expect(said().dataset.thought, 'past the first there is something').toBe('apart');
  await then(); await then();
  expect(said().dataset.thought).toBe('a1'); expect(fell()).toHaveLength(1);
  await click(before());
  expect(said().dataset.thought, 'the one above does not come down at a press').toBe('old');
});

it('says one day once: two of the same day are the date and "same day"', async () => {
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [one('later', 'You leave early on purpose.', '2026-10-04T14:00:00.000Z', { follows: true }), THEN], next: null });
  await mount(); await go('/?open=past');
  expect(label()).toBe(en.pastSameDay);
  await back(); expect(label()).not.toBe(en.pastSameDay);
});

it('wears what they felt at a thought on the corner of its bubble, with its word', async () => {
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [NOW, { ...THEN, reaction: 'moved' }], next: null });
  await mount(); await go('/?open=past');
  expect(past()!.querySelector('.waka-felt')).toBeNull();
  await back();
  const felt = past()!.querySelector('.waka-past-bubble > .waka-felt')!;
  expect(felt.querySelector('.waka-face')).toBeTruthy(); expect(felt.querySelector('small')!.textContent!.length).toBeGreaterThan(1);
});

it('is walked with the arrows too, and a reader hears each thought once', async () => {
  await mount(); await go('/?open=past');
  const key = async (name: string) => { await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); }); await settle(2); };
  await key('ArrowLeft'); expect(said().dataset.thought).toBe('old');
  await key('ArrowRight'); expect(said().dataset.thought).toBe('a1');
  const heard = past()!.querySelectorAll('[aria-live="polite"]');
  expect(heard).toHaveLength(1);
  const words = heard[0]!.textContent!;
  expect(words.split(NOW.text)).toHaveLength(2); expect(words, 'the one before is read again').not.toContain(THEN.text);
  expect(words.indexOf(NOW.text)).toBeLessThan(words.indexOf('nobody needs me after six'));
});

/* 2026-12-30: home kept one that had moved them, this page called the newest "now", and a chat opened on that one. */
it('calls now the thought home says first, though a newer one came, and a new chat opens on it too', async () => {
  const day = new Date().toISOString();
  STATE.lines = [FIRST, { id: 'stays', body: THEN.text, asks: ['Which yes was it?'], reaction: { kind: 'moved', at: day, days: [day.slice(0, 10)] } }] as never;
  await mount(); expect(sentence()!.textContent).toContain(THEN.text);
  await go('/?open=past');
  expect(said().textContent).toContain(THEN.text); expect(label()).toBe(en.pastNow);
  await then(); expect(said().dataset.thought).toBe('a1'); expect(label()).not.toBe(en.pastNow);
  await go('/'); await click(world!.container.querySelector('.waka-home-bar-chat'));
  expect(STATE.opener).toMatchObject({ ask: THEN.text });
});

it('names nothing between two where nothing was saved in between', async () => {
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [{ ...NOW, movedBy: [], live: false }, THEN], next: null });
  STATE.lines = [{ id: 'b1', body: 'You walk before you decide.', asks: [] }];
  await mount(); await go('/?open=past');
  expect(before()!.textContent).toContain(THEN.text);
  expect(fell()).toEqual([]); expect(past()!.querySelector('.waka-past-moved')).toBeNull();
  expect(label(), 'one that no longer stands was called now').not.toBe(en.pastNow);
});

it('opens a thought on the page every line has, talks about it, and comes back to where it was', async () => {
  await mount(); await go('/?open=past');
  await back(); await click(said());
  expect(words()).toBe(THEN.text);
  expect(wayIn(), 'a door back into the page they came from').toBeUndefined();
  await click(document.querySelector('.waka-over--line .chat-back-now'));
  expect(past()).toBeTruthy(); expect(said().dataset.thought, 'another one stood when they came back').toBe('old');
  await click(said());
  await click([...document.querySelectorAll('.waka-line-asks button')].find(node => node.textContent === en.worldLineMore));
  expect(JSON.stringify(STATE.opener)).toContain(THEN.text);
  expect(JSON.stringify(STATE.opener), 'the chat stands on nothing it came from').toContain('Something unrelated.');
});

it('begins no chat from a line they put into their own words', async () => {
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [NOW, { ...THEN, theirs: true }], next: null });
  await mount(); await go('/?open=past'); await back(); await click(said());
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

it('has what is older before they get there, asks for it once, and leaves them where they are', async () => {
  let come = () => {};
  vi.mocked(fetchPastThoughts).mockImplementation(async ({ before } = {}) => before ? (await new Promise<void>(done => { come = done; }), { thoughts: [THEN, APART], next: null }) : { thoughts: [NOW, one('mid', 'You leave when it gets loud.', '2026-11-20T10:00:00.000Z')], next: 'mid' });
  await mount(); await go('/?open=past');
  expect(vi.mocked(fetchPastThoughts).mock.calls.filter(call => call[0]?.before)).toEqual([[{ profile: VIEWER_ID, before: 'mid' }]]);
  await back(); expect(said().dataset.thought).toBe('mid');
  await back(); expect(said().dataset.thought, 'it is not here yet').toBe('mid');
  await act(async () => { come(); }); await settle(3);
  expect(said().dataset.thought, 'the press that waited for it was lost').toBe('old');
  await then(); await then(); expect(said().dataset.thought).toBe('a1');
  expect(await everyOne()).toEqual(['apart', 'old', 'mid', 'a1']);
  expect(vi.mocked(fetchPastThoughts).mock.calls.filter(call => call[0]?.before)).toHaveLength(1);
});

it('says so when it cannot be read, and reads it when asked again', async () => {
  vi.mocked(fetchPastThoughts).mockRejectedValue(new Error('no network'));
  await mount(); await go('/?open=past');
  expect(past()!.textContent).toContain(en.worldDaysFail);
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: PAST, next: null });
  await click(past()!.querySelector('.waka-past-says button'));
  expect(await everyOne()).toEqual(['apart', 'old', 'a1']);
});

it('opened by its address, it is read though the reading is known only after it was asked for', async () => {
  world = await mountWorld(FACTS, { routerTools: <Where />, initialEntries: ['/?open=past'] }); await settle();
  expect(said().dataset.thought).toBe('a1');
});

it('goes home by Escape, and its words can be scrolled by key', async () => {
  await mount(); await go('/?open=past');
  expect(scroller().tabIndex).toBe(0);
  await act(async () => { said().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle(3);
  expect(past()).toBeNull(); expect(location.search).toBe('');
});

it('reads them again once something of theirs is gone, so what was deleted is not still shown', async () => {
  const { usePastThoughts } = await import('../src/lib/past-thoughts'), { createRoot } = await import('react-dom/client');
  let past!: import('../src/lib/past-thoughts').Past;
  const Probe = () => { past = usePastThoughts(VIEWER_ID, 'read-one', 'now'); return null; };
  const box = document.createElement('div'), own = createRoot(box);
  vi.mocked(fetchPastThoughts).mockReset().mockResolvedValue({ thoughts: PAST, next: null });
  await act(async () => { own.render(<Probe />); }); await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(past.thoughts[0]!.movedBy).toHaveLength(1);
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [{ ...NOW, movedBy: [] }, THEN, APART], next: null });
  await act(async () => { past.again(); }); await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(fetchPastThoughts).toHaveBeenCalledTimes(2); expect(past.thoughts[0]!.movedBy).toEqual([]);
  await act(async () => { own.unmount(); });
  const home = readFileSync('src/pages/Home.tsx', 'utf8'), at = home.indexOf('const inspirationRemovedFromView = useCallback');
  expect(home.slice(at, at + 260), 'home does not say so').toContain('pastAgain.current()');
});

/* A press on the thought before, or an arrow with the words focused, put a keyboard back at the top of the page: what was pressed is drawn anew. */
it('keeps a keyboard at the way on when what it pressed is gone', async () => {
  await mount(); await go('/?open=past');
  before()!.focus(); await click(before()); expect(document.activeElement).toBe(way(en.pastBefore));
  said().focus(); await act(async () => { said().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); }); await settle(2);
  expect(said().dataset.thought).toBe('a1'); expect(document.activeElement).toBe(way(en.pastThen));
});

it('opened long after it was read, it is read anew: what may fall may have been changed or judged since', async () => {
  await mount(); vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [{ ...NOW, movedBy: [] }, THEN], next: null });
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3_600_000); await go('/?open=past');
  expect(said().dataset.thought).toBe('a1'); expect(fell()).toEqual([]);
});

it('and back on one far from the first, it is that one again', async () => {
  const list = Array.from({ length: 40 }, (_, at) => one(`t${at}`, `Thought ${at} of theirs.`, new Date(Date.parse('2026-12-20') - at * 864e5).toISOString()));
  vi.mocked(fetchPastThoughts).mockImplementation(async ({ before: from } = {}) => { const at = from ? list.findIndex(row => row.id === from) + 1 : 0; return { thoughts: list.slice(at, at + 12), next: at + 12 < 40 ? list[at + 11]!.id : null }; });
  await mount(); await go('/?open=past'); for (let press = 0; press < 25; press += 1) await back();
  expect(said().dataset.thought).toBe('t25'); await click(said());
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3_600_000); await act(async () => navigate(-1)); await settle(6);
  expect(said().dataset.thought).toBe('t25');
}, 60_000);

it('something of theirs gone while it is being read: that answer is not heard, and it is asked again', async () => {
  const comes: Array<() => void> = []; let held!: Past;
  vi.mocked(fetchPastThoughts).mockImplementation(() => new Promise(done => { comes.push(() => done({ thoughts: PAST, next: null })); }));
  function Reads() { held = usePastThoughts('p', 'r', 'now'); return null; }
  const own = createRoot(document.createElement('div')); await act(async () => own.render(<Reads />)); await act(async () => held.again()); await act(async () => comes[0]!());
  expect(held.thoughts).toEqual([]); expect(comes, 'it waited for good').toHaveLength(2); await act(async () => comes[1]!()); expect(held.thoughts).toEqual(PAST); await act(async () => own.unmount());
});

it('heard again quietly: what is gone elsewhere goes, a line said again keeps its place, and no new one comes', async () => {
  type Read = Awaited<ReturnType<typeof fetchPastThoughts>>;
  let held = {} as Past, reads = 0; const asks: Array<string | undefined> = [], answers = new Map<string | undefined, Read>();
  vi.mocked(fetchPastThoughts).mockImplementation(async options => { asks.push(options?.before); return answers.get(options?.before)!; });
  function Reads() { held = usePastThoughts('p', 'r', 'now'); reads += 1; return null; }
  const day = (n: number) => `2026-11-0${n}T10:00:00Z`, [x, y, z] = [one('x', 'The third.', day(3)), one('y', 'The second.', day(2)), one('z', 'The first.', day(1))];
  answers.set(undefined, { thoughts: [x!, y!], next: 'y' });
  const own = createRoot(document.createElement('div')); await act(async () => own.render(<Reads />)); expect([held.thoughts.length, held.more]).toEqual([2, true]);
  /* In a newer reading: a new line first, the third under another id, and the second said no to. */
  answers.set(undefined, { thoughts: [one('n', 'A new one.', day(4)), { ...x!, id: 'x2', mayShare: undefined }], next: 'x2' }).set('x2', { thoughts: [z!], next: null });
  asks.length = 0; await act(async () => held.check());
  expect(held.thoughts.map(each => [each.id, each.mayShare ?? false])).toEqual([['x', false]]); expect([held.state, held.more]).toEqual(['read', true]);
  answers.set('x2', { thoughts: [z!], next: null }); await act(async () => held.older()); expect(asks.at(-1)).toBe('x2'); expect(held.thoughts.map(each => each.id)).toEqual(['x', 'z']); expect(held.more).toBe(false);
  vi.mocked(fetchPastThoughts).mockRejectedValue(new Error('no network')); await act(async () => held.check()); expect([held.thoughts.length, held.state], 'it took them away unheard').toEqual([2, 'read']);
  await act(async () => own.unmount());
});

const shareWord = () => past()!.querySelector<HTMLButtonElement>('.waka-line-share');
it('makes a picture of this one and the first from the foot, and has nothing to press for that on the first', async () => {
  await mount(); await go('/?open=past');
  expect(shareWord()!.textContent).toBe(en.worldShare);
  await click(shareWord());
  await vi.waitFor(() => expect(document.querySelector('.waka-then-now')).not.toBeNull());
  await settle(3);
  expect(vi.mocked(renderThenNow).mock.lastCall![0]).toMatchObject({ then: { text: THEN.text }, now: { label: en.thenNowNow, text: NOW.text }, save: null });
  await click(document.querySelector('.waka-then-now .waka-surface-back'));
  expect(document.querySelector('.waka-then-now')).toBeNull();
  expect(said().dataset.thought, 'it is not where it was left').toBe('a1');
  /* The one the list ends with is not the earliest of them: there is one from before it, and none before that. */
  await back(); expect(said().dataset.thought).toBe('old'); expect(shareWord()).toBeNull();
  await back(); expect(said().dataset.thought).toBe('apart'); expect(shareWord()).not.toBeNull();
});
it('puts the picture away when it hears that they do not want to live', async () => {
  await mount(); await go('/?open=past'); await click(shareWord()); await settle(3);
  expect(document.querySelector('.waka-then-now')).not.toBeNull();
  await act(async () => heardStill(VIEWER_ID, true)); await settle(3);
  expect(document.querySelector('.waka-then-now')).toBeNull();
});
it('has nothing to press for it on the days WAKA only says that it is here', async () => {
  await mount(); await go('/?open=past'); expect(shareWord()).not.toBeNull();
  await act(async () => heardStill(VIEWER_ID, 'calm')); await settle(3);
  expect(past()).not.toBeNull(); expect(shareWord()).toBeNull();
});

describe('by date, once there are too many to step through', () => {
  /** Ten of them over three months, none in November; two came on 5 October. The first page holds five. */
  const MANY = ['2026-12-20', '2026-12-18', '2026-12-09', '2026-10-28', '2026-10-05', '2026-10-05', '2026-09-30', '2026-09-12', '2026-09-03', '2026-09-01']
    .map((on, at) => one(at ? `t${at}` : 'a1', at ? `Thought number ${at}.` : NOW.text, `${on}T${at === 4 ? '14' : '10'}:00:00.000Z`));
  const days = MANY.map(({ id, at }) => ({ id, at }));
  const open = async (list = MANY, held: typeof days | null = days) => {
    vi.mocked(fetchPastThoughts).mockImplementation(async ({ before } = {}) => { const from = before ? list.findIndex(each => each.id === before) + 1 : 0;
      return { thoughts: list.slice(from, from + 5), next: from + 5 < list.length ? list[from + 4]!.id : null, ...(before ? {} : { days: held ?? undefined }) }; });
    await mount(); await go('/?open=past');
  };
  const month = () => past()!.querySelector('.waka-month'), title = () => month()!.querySelector('h3')!.textContent;
  const lit = () => [...month()!.querySelectorAll<HTMLButtonElement>('.waka-month-days > button')], shown = () => lit().map(each => each.textContent);
  const turn = (word: string) => [...month()!.querySelectorAll<HTMLButtonElement>('.waka-month-turn')].find(each => each.getAttribute('aria-label') === word)!;

  it('is not there for somebody with nine, nor where the server names no days', async () => {
    await open(MANY.slice(0, 9), days.slice(0, 9)); expect(way(en.pastByDate)).toBeUndefined(); expect(way(en.pastBefore)).toBeTruthy();
    world!.unmount(); await open(MANY, null); expect(way(en.pastByDate)).toBeUndefined();
  });
  it('shows light on the days that had one, and of the others their number alone', async () => {
    await open(); await click(way(en.pastByDate));
    expect(shown()).toEqual(['9', '18', '20']); expect(month()!.querySelectorAll('.waka-month-days > *')).toHaveLength(31);
    expect(lit().filter(each => each.hasAttribute('aria-current')).map(each => each.textContent)).toEqual(['20']);
    expect(document.activeElement).toBe(lit()[2]);
    expect(past()!.textContent, 'something is counted').not.toMatch(/\b10\b thoughts|streak/i);
    expect(past()!.querySelector('.waka-line-share'), 'a month can be shared').toBeNull(); expect(said()).toBeNull();
  });
  it('goes by their own midnight, and says which one is chosen without calling it today', async () => {
    const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute).toISOString();
    const list = MANY.map((each, index) => index < 3 ? { ...each, at: [at(18, 0, 1), at(17, 23, 59), at(1, 0, 0)][index]! } : each);
    await open(list, list.map(({ id, at }) => ({ id, at }))); await click(way(en.pastByDate)); expect(shown()).toEqual(['1', '17', '18']);
    expect(month()!.querySelector('[aria-current]')!.getAttribute('aria-current')).toBe('true');
    await click(lit()[1]); expect(said().dataset.thought).toBe('t1');
  });
  it('passes over a month without one, and stops at the first and the last', async () => {
    await open(); await click(way(en.pastByDate));
    expect(turn(en.monthAfter).getAttribute('aria-disabled')).toBe('true');
    const was = title(); await click(turn(en.monthBefore)); expect(shown()).toEqual(['5', '28']); expect(title()).toBe('October 2026');
    await click(turn(en.monthBefore)); expect(title()).toBe('September 2026'); expect(turn(en.monthBefore).getAttribute('aria-disabled')).toBe('true');
    await click(turn(en.monthAfter)); await click(turn(en.monthAfter)); expect(title()).toBe(was);
  });
  it('brings that day back, the first of two, also where it was not read yet; and what is pressed next goes on from it', async () => {
    await open(); await click(way(en.pastByDate)); await click(turn(en.monthBefore)); await click(lit()[0]);
    expect(month()).toBeNull(); expect(said().dataset.thought).toBe('t5'); expect(document.activeElement).toBe(said());
    await then(); expect(said().dataset.thought).toBe('t4');
    await click(way(en.pastByDate)); expect(title(), 'it opens on another month').toBe('October 2026');
  });
  it('says the first of two on one day by the time they came, and "Then" is the other, wherever the page has them', async () => {
    /* The page goes by what came of what: t8 stands further on than t2, and they came on one day, t2 after it. t9 came at the same moment as t2. */
    const when: Record<string, string> = { t2: '2026-12-09T14:00:00.000Z', t8: '2026-12-09T08:00:00.000Z', t9: '2026-12-09T14:00:00.000Z' };
    const list = MANY.map(each => when[each.id] ? { ...each, at: when[each.id]! } : each);
    await open(list, list.map(({ id, at }) => ({ id, at }))); await click(way(en.pastByDate)); await click(lit()[0]);
    expect(said().dataset.thought).toBe('t8');
    await then(); expect(said().dataset.thought).toBe('t9'); await then(); expect(said().dataset.thought).toBe('t2');
    await click(way(en.pastBefore)); expect(said().dataset.thought).toBe('t9');
    await then(); await then(); expect(said().dataset.thought, 'past that day it goes on as the page does').toBe('t1');
    await click(way(en.pastBefore)); expect(said().dataset.thought).toBe('t2'); await click(way(en.pastBefore)); expect(said().dataset.thought).toBe('t3');
  });
  describe('heard anew while it is open', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); });
    afterEach(() => { vi.useRealTimers(); });
    const gone = (...ids: string[]) => { const list = MANY.filter(each => !ids.includes(each.id));
      vi.mocked(fetchPastThoughts).mockImplementation(async ({ before } = {}) => { const from = before ? list.findIndex(each => each.id === before) + 1 : 0;
        return { thoughts: list.slice(from, from + 5), next: from + 5 < list.length ? list[from + 4]!.id : null, ...(before ? {} : { days: list.map(({ id, at }) => ({ id, at })) }) }; }); };
    const later = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(20_000); }); await act(async () => { await Promise.resolve(); }); };
    const returns = async () => { await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await act(async () => { await Promise.resolve(); }); };

    it('at once as it is opened, and not while the month is shut', async () => {
      await open(); gone('t1'); const asked = vi.mocked(fetchPastThoughts).mock.calls.length; await later(); expect(fetchPastThoughts).toHaveBeenCalledTimes(asked);
      await click(way(en.pastByDate)); await act(async () => { await Promise.resolve(); }); expect(shown()).toEqual(['9', '20']);
    });
    it('puts out the day of one that is gone, read or not read yet, and leaves everything else where it is', async () => {
      await open(); await click(way(en.pastByDate)); expect(shown()).toEqual(['9', '18', '20']);
      gone('t1'); await later(); expect(shown()).toEqual(['9', '20']); expect(title()).toBe('December 2026');
      gone('t1', 't7'); await returns(); await click(turn(en.monthBefore)); await click(turn(en.monthBefore)); expect(title()).toBe('September 2026'); expect(shown()).toEqual(['1', '3', '30']);
      await click(lit()[0]); expect(said().dataset.thought).toBe('t9');
    });
    it('is as it was when it is opened again, further back too', async () => {
      await open(); await click(way(en.pastByDate)); await click(turn(en.monthBefore)); await click(turn(en.monthBefore)); await click(lit()[0]); expect(said().dataset.thought).toBe('t9');
      await click(way(en.pastByDate)); expect(title()).toBe('September 2026'); expect(shown()).toEqual(['1', '3', '12', '30']); await later(); expect(shown()).toEqual(['1', '3', '12', '30']);
      await click(turn(en.monthAfter)); expect(shown()).toEqual(['5', '28']);
    });
    it('keeps one of two that day, and lets go of the day with both', async () => {
      await open(); await click(way(en.pastByDate)); await click(turn(en.monthBefore));
      gone('t5'); await later(); expect(shown()).toEqual(['5', '28']); gone('t4', 't5'); await later(); expect(shown()).toEqual(['28']);
      gone('t3', 't4', 't5'); await later(); expect(shown()).toEqual([]); expect(title(), 'it moved under them').toBe('October 2026');
      await click(turn(en.monthAfter)); expect(title()).toBe('December 2026'); await click(turn(en.monthBefore)); expect(title()).toBe('September 2026');
    });
    it('leads on where all that was read is gone and more is here', async () => {
      await open(); await click(way(en.pastByDate)); const read = vi.mocked(fetchPastThoughts).mock.results.length * 5;
      gone(...MANY.slice(0, Math.min(read, 8)).map(each => each.id)); await later(); await click(turn(en.monthBefore));
      expect(title()).toBe('September 2026'); await click(lit()[0]); expect(month()).toBeNull(); expect(said().dataset.thought).toBe('t9');
    });
    it('shows no day for one that came since, and closes when none are left', async () => {
      await open(); await click(way(en.pastByDate));
      const list = [one('new', 'Something new.', '2026-12-22T10:00:00.000Z'), ...MANY];
      vi.mocked(fetchPastThoughts).mockImplementation(async () => ({ thoughts: list, next: null, days: list.map(({ id, at }) => ({ id, at })) }));
      await later(); expect(shown()).toEqual(['9', '18', '20']);
      vi.mocked(fetchPastThoughts).mockImplementation(async () => ({ thoughts: [], next: null, days: [] })); await later(); expect(past()).toBeNull();
    });
  });
  it('goes back to what WAKA was saying, and then home', async () => {
    await open(); await back(); await click(way(en.pastByDate));
    await click(past()!.querySelector('.chat-bar button')); expect(month()).toBeNull(); expect(said().dataset.thought).toBe('t1'); expect(document.activeElement).toBe(way(en.pastByDate));
    await click(past()!.querySelector('.chat-bar button')); expect(past()).toBeNull();
  });
});
