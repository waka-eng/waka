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
 * request a press makes, so that one that fails can be held here, and `lib/api/still` (whether home may ask), and `useBroadcastFeed` of
 * `lib/use-together-door` (what somebody shared). The rules of a press are `line-reactions.test.tsx`; jsdom lays nothing out, so which of the two places
 * the five stand in is in the pictures.
 */
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetChatSubjects } from '../src/lib/chat-subjects';
import { noteTried } from '../src/lib/note-tried';
import { forgetStill, wordsChanged } from '../src/lib/still-days';
import '../src/character/answers';
import { BodyPlayer } from '../src/character/gesture';
import { onWakaFeels } from '../src/lib/waka-feels';
import { heardResting } from '../src/lib/resting';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'six', text: 'I want evenings where nobody needs me after six', daysAgo: 1 },
  { id: 'founders', text: 'The founders who gave up their evenings to answer at 2am were the ones I trusted', daysAgo: 9 },
  { id: 'other', text: 'Something unrelated.', daysAgo: 30 },
] }));
const STATE = vi.hoisted(() => ({ reading: true, hunch: null as null | { id: string; body: string; inspirationIds: string[]; status: 'pending'; asks?: string[]; chatId?: string | null }, reaction: null as null | Record<string, unknown>, second: null as null | string, lead: null as null | string, opener: null as unknown, talk: null as string | null, close: null as null | (() => void), shared: [] as unknown[] }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadSignals: async () => [{ id: 'sig', inspirationIds: ['six', 'founders'], statement: 'Evenings', status: 'active',
    confidence: 60, evidenceCount: 2, lastEvidenceMs: Date.now(), createdMs: Date.now(), locked: false, unsupported: false }],
  loadTopOfMind: async () => STATE.reading ? ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [{
    id: 'entry', type: 'tension', body: STATE.lead ?? 'You ask for evenings nobody can touch.', belief: null, prompt: null, locked: false, pinned: false,
    dismissed: false, sortOrder: 0, citedSignals: [{ id: 'sig', statement: 'Evenings' }], createdMs: Date.now(),
    /* as `packages/api/src/lib/shared-words.ts` serves them: spans of `preview` */
    asks: ['What would one more free evening change?'], groundSaves: [
      { inspirationId: 'six', preview: 'I want evenings where nobody needs me after six', quote: null, attachments: [], savedAt: '2026-12-26T10:00:00.000Z', lit: [{ start: 7, end: 15, text: 'evenings' }], litFrom: 'overlap' },
      { inspirationId: 'founders', preview: 'The founders who gave up their evenings to answer at 2am were the ones I trusted', quote: null, attachments: [], savedAt: '2026-12-18T10:00:00.000Z', lit: [{ start: 31, end: 39, text: 'evenings' }], litFrom: 'overlap' },
    ], reaction: STATE.reaction },
    ...(STATE.second ? [{ id: 'second', type: 'pattern', body: STATE.second, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder: 1, citedSignals: [], createdMs: Date.now(), asks: [], groundSaves: [] }] : []),
  ] }) : null,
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
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: (props: { opener?: unknown; id?: string | null; onClose?: () => void }) => { STATE.opener = props.opener ?? null; STATE.talk = props.id ?? null; STATE.close = props.onClose ?? null; return <main className="chat-page" />; } }));

vi.mock('../src/lib/use-together-door', async original => ({ ...await original<typeof import('../src/lib/use-together-door')>(),
  useBroadcastFeed: () => ({ shared: STATE.shared, archived: [], settled: true, refresh: () => undefined, markSavedLocally: () => undefined }) }));

const API = vi.hoisted(() => ({ react: vi.fn(), still: vi.fn(async (_profile: string) => false) }));
vi.mock('../src/lib/api/still', () => ({ fetchStill: API.still }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reactToLine: API.react, reportReactionDay: async () => undefined, fetchPastThoughts: async () => ({ thoughts: [], next: null }) }));

let world: MountedWorld | undefined;
const hadAnimate = 'animate' in Element.prototype;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!hadAnimate) (Element.prototype as unknown as { animate: () => void }).animate = () => undefined; });
afterAll(() => { if (!hadAnimate) delete (Element.prototype as unknown as { animate?: unknown }).animate; });
beforeEach(() => { localStorage.clear(); forgetStill(); API.still.mockReset().mockResolvedValue(false); STATE.reading = true; STATE.hunch = null; STATE.reaction = null; STATE.second = null; STATE.lead = null; forgetChatSubjects(); STATE.opener = null; STATE.shared = []; API.react.mockReset().mockImplementation(async (_id: string, _line: string, kind: string | null) => kind && { kind, at: new Date(Date.now()).toISOString(), days: [] }); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); });
async function settle(turns = 10) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(200); }); } }

const all = (selector: string) => [...world!.container.querySelectorAll<HTMLElement>(selector)];
const five = () => all('.waka-feel-one'), mark = () => all('.jar-char-bubble-body > .waka-felt')[0], says = () => all('.waka-feel-says')[0]?.textContent, faded = () => all('.waka-feel-says')[0]?.dataset.gone !== undefined,
  row = () => all('.waka-under .jar-char-bubble-act')[0]!, rowSays = () => row()?.textContent, door = () => all('.jar-char-bubble-door')[0]?.title;
const LINE = 'You ask for evenings nobody can touch.', line = () => all('.jar-char-bubble .jar-char-bubble-reading')[0]?.textContent;
const press = async (node: HTMLElement) => { await act(async () => node.click()); await settle(2); };
const feel = (kind: string) => press(five().find(node => node.dataset.feel === kind)!);

it('one press: its face stands at the bubble’s corner, the others are gone without redundant receipt copy; pressed there, the others are back', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(five()).toHaveLength(3); expect(five()[0]!.textContent, 'not named the first time').toContain('Oh!');
  await feel('moved');
  expect(API.react).toHaveBeenLastCalledWith('entry', LINE, 'moved', expect.anything(), 'any');
  expect(five(), 'the faces stayed after the press').toHaveLength(0); expect(mark()!.dataset.felt).toBe('moved'); expect(document.activeElement, 'the keyboard lost its place').toBe(mark());
  expect(says() ?? '').toBe(''); expect(line()).toBe(LINE); expect(door()).toBe('See where this came from');
  await settle(24); expect(says() ?? '').toBe(''); expect(mark(), 'the persistent reaction can still be undone').toBeDefined();
  await press(mark()!);
  expect(API.react).toHaveBeenLastCalledWith('entry', LINE, null, [], undefined);
  expect(mark()).toBeUndefined(); expect(five()).toHaveLength(3); expect(says()).toBe('');
  /* Founder, 2026-12-30, of faces with no words: "이뫁콘만 있으니깐 뭐가 뭔지 모르렜음". */
  const today = Date.now();
  for (const day of [1, 2, 3]) { const later = vi.spyOn(Date, 'now').mockReturnValue(today + day * 86_400_000); await feel('moved'); expect(mark()!.querySelector('small')!.textContent, 'the face on the bubble has no word').not.toBe(''); expect(mark()!.getAttribute('aria-label')).toContain(mark()!.querySelector('small')!.textContent); await press(mark()!); later.mockRestore();
    expect(five().map(node => node.querySelector('small')?.textContent), `after ${day} days a word was gone`).toEqual(five().map(node => node.getAttribute('aria-label'))); }
});
it('🔥: the row is one small thing to do, and only a press of it begins a chat', async () => {
  STATE.second = TODO; world = await mountWorld(FACTS); await settle(); await press(all('.jar-char-line-go')[1]!); await settle(4);
  await feel('try');
  expect(rowSays()).toBe('Pick one thing for today'); expect(STATE.opener, 'a chat began at the face').toBeNull();
  await press(row()); await settle(2);
  expect(STATE.opener).toMatchObject({ say: 'Help me pick one small thing I can do today with this thought.', selection: { source: { kind: 'top_of_mind_entry', id: 'second' } } });
});
/** One that gives something to do: only there is "I'll try" an answer. */
const TODO = 'Try one evening with the phone off.';
const TRY = 'Help me pick one small thing I can do today with this thought.', DAY = 86_400_000;
const talk = (at: number, ...said: string[]) => ({ id: 'talk-1', createdAt: new Date(at).toISOString(), opening: { available: true, ask: TODO }, messages: said.map(content => ({ role: 'user', content })) }) as never;
it('🔥, and they chose: the row says what, and opens that talk and no other (2026-12-30)', async () => {
  STATE.second = TODO; world = await mountWorld(FACTS); await settle(); await press(all('.jar-char-line-go')[1]!); await settle(4);
  const back = async () => { await act(async () => STATE.close!()); await settle(6); if (line() !== TODO) { await press(all('.jar-char-line-go')[1]!); await settle(4); } };
  await feel('try'); await press(row()); await settle(2);
  noteTried(VIEWER_ID, talk(Date.now(), TRY)); await back();
  expect(rowSays(), 'nothing chosen yet, and still the one talk').toBe('Keep talking');
  STATE.opener = null; await press(row()); await settle(2);
  expect(STATE.talk).toBe('talk-1'); expect(STATE.opener, 'a second chat was begun').toBeNull();
  noteTried(VIEWER_ID, talk(Date.now(), TRY, 'ok', 'Phone off at nine')); await back();
  expect(rowSays()).toBe('Today: Phone off at nine'); expect(row().dataset.invites).toBe('chat');
});
const HERE = 'I’m here.', asks = () => all('.jar-char-bubble-act, .waka-feel-one, .waka-feel-open, .jar-char-line-go').filter(one => one.textContent !== WAY);
/** The one thing to press in those days (2026-12-30): somebody who answers. Under the bubble, not in it. */
const WAY = 'See who you can call', way = () => all('.waka-under .jar-char-bubble-act').map(one => one.textContent);
it('WAKA becomes what they pressed, at the press; taken back it does nothing, least of all a yes (2026-12-31)', async () => {
  world = await mountWorld(FACTS); await settle();
  const told: string[] = [], away = onWakaFeels(feeling => told.push(feeling));
  try {
    await feel('moved'); expect(told).toEqual(['oh']);
    await press(mark()!); expect(told).toEqual(['oh']);
    await feel('no'); expect(told).toEqual(['oh', 'no']);
  } finally { away(); }
});

it('home goes quiet while WAKA acts it out: it is itself again, and the face on its way is gone (2026-12-31)', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); world = await mountWorld(FACTS); await settle();
  const plays = vi.spyOn(BodyPlayer.prototype, 'play'), lands = vi.spyOn(BodyPlayer.prototype, 'settle');
  try {
    /* No frame is drawn in between: the move is not over. */
    await act(async () => five().find(node => node.dataset.feel === 'no')!.click());
    expect(plays.mock.calls.map(call => call[0])).toContain('no'); lands.mockClear();
    API.still.mockResolvedValue(true); await act(async () => { wordsChanged(); }); await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(mark()).toBeUndefined(); expect(lands, 'it went on acting out a thought that is not there').toHaveBeenCalled();
  } finally { plays.mockRestore(); lands.mockRestore(); }
});
it('taken back while WAKA is still being it: it is itself again (2026-12-31)', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); world = await mountWorld(FACTS); await settle();
  await act(async () => five().find(node => node.dataset.feel === 'moved')!.click()); await act(async () => { await vi.advanceTimersByTimeAsync(400); });
  const lands = vi.spyOn(BodyPlayer.prototype, 'settle');
  try { await act(async () => mark()!.click()); expect(lands, 'it went on being a face they took back').toHaveBeenCalled(); } finally { lands.mockRestore(); }
});
it('on a phone on its side the face is not on the bubble before WAKA has been it (2026-12-31)', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); world = await mountWorld(FACTS); await settle();
  const seen: Array<{ who: string; delay?: number; fill?: string }> = [], was = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')!;
  const at = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return this.matches('.jar-char-bubble-body') ? new DOMRect(290, 100, 380, 90) : new DOMRect(0, 0, 0, 0); });
  Object.defineProperty(Element.prototype, 'animate', { ...was, value(this: Element, _: unknown, how: KeyframeAnimationOptions) { seen.push({ who: this.getAttribute('class') ?? '', delay: how.delay, fill: how.fill }); return { cancel() {}, finished: Promise.resolve() }; } });
  try { await feel('moved'); const face = seen.filter(one => /waka-face/.test(one.who)); expect(face).toHaveLength(1); expect(face[0]!.delay).toBeGreaterThan(700); expect(face[0]!.fill).toBe('backwards'); }
  finally { Object.defineProperty(Element.prototype, 'animate', was); at.mockRestore(); }
});
it('that day and the next: WAKA says that it is here, and no thought of theirs stands; not one of the five, no row, not what they chose for today', async () => {
  world = await mountWorld(FACTS); STATE.reaction = { kind: 'try', at: new Date(Date.now()).toISOString(), days: [], tried: { id: 'talk-2', said: 'Phone off at nine' } }; world.unmount();
  world = await mountWorld(FACTS); await settle(); expect(world.container.textContent).toContain('Today: Phone off at nine'); world.unmount();
  STATE.second = 'You keep a door open and call it rest.';
  API.still.mockResolvedValue(true); world = await mountWorld(FACTS, { still: true }); await settle();
  expect(all('.jar-char-bubble').map(one => one.textContent)).toEqual([HERE]); expect(says(), 'said twice').toBeFalsy(); expect(asks()).toHaveLength(0); for (const gone of [LINE, STATE.second, 'Phone off']) expect(all('.jar-char, .waka-under, .jar-char-bubble').map(one => one.textContent).join()).not.toContain(gone);
});
it('🔥 of another phone is the same row; the next day the row is gone and the 🔥 is not', async () => {
  world = await mountWorld(FACTS); const now = Date.now(); world.unmount();
  STATE.reaction = { kind: 'try', at: new Date(now).toISOString(), days: [], tried: { id: 'talk-2', said: 'Phone off at nine' } };
  world = await mountWorld(FACTS); await settle();
  expect(rowSays()).toBe('Today: Phone off at nine');
  world.unmount(); STATE.reaction = { ...STATE.reaction, at: new Date(now - DAY).toISOString() };
  world = await mountWorld(FACTS); await settle();
  expect(rowSays(), 'yesterday’s').toBeUndefined(); expect(mark()!.dataset.felt).toBe('try');
  await press(mark()!); expect(five().map(node => node.dataset.feel), 'taken back, what is held out is what answers it').toEqual(['moved', 'think', 'no']);
});
it('the one behind the first is felt by what answers it, and what was pressed stays with it', async () => {
  STATE.second = TODO;
  world = await mountWorld(FACTS); await settle();
  await feel('moved'); await settle(4);
  expect(line(), 'auto-advance without touching the character').toBe(STATE.second); expect(mark(), 'the first one’s').toBeUndefined(); expect(five()).toHaveLength(3); expect(says()).toBe('');
  await feel('try');
  expect(API.react).toHaveBeenLastCalledWith('second', STATE.second, 'try', [], 'todo');
  await settle(4); expect(line(), 'try also auto-advances').toBe(LINE); expect(mark()!.dataset.felt).toBe('moved'); expect(rowSays()).toBeUndefined(); expect(five()).toHaveLength(0);
});
it('the early guess is felt by what answers it, and one they said no to is not said again', async () => {
  STATE.reading = false; STATE.hunch = { id: 'guess-1', body: TODO, inspirationIds: ['six', 'founders'], status: 'pending' };
  world = await mountWorld(FACTS); await settle();
  expect(line()).toBe(STATE.hunch.body); expect(five()).toHaveLength(3);
  await feel('try');
  expect(API.react).toHaveBeenLastCalledWith('guess-1', STATE.hunch.body, 'try', [], 'todo');
  expect(rowSays()).toBe('Pick one thing for today');
  await press(row()); await settle(2);
  expect(STATE.opener).toMatchObject({ say: TRY, selection: { source: { kind: 'inspiration', id: 'six', hunch: 'guess-1' } } });
  world.unmount(); STATE.opener = null;
  world = await mountWorld(FACTS); await settle();
  await feel('no'); expect(line()).toBe(STATE.hunch.body);
  await press(all('.jar-char-bubble-door')[0]!); await settle(2); await act(async () => { document.querySelector('.waka-over--line')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle(3);
  expect(line()).not.toBe(STATE.hunch.body);
});
/* A PROGRAM'S MONTH IS USED UP (2026-12-30, `lib/resting`): home said that it was still reading. */
describe('while WAKA rests', () => {
  const RESTS = 'WAKA is resting for a while.\nEverything you saved is here.';
  afterEach(() => { heardResting(VIEWER_ID, false); });
  it('home says so where it would otherwise say that it is reading or ask for more to read today, and not before', async () => {
    STATE.reading = false; world = await mountWorld(FACTS); await settle();
    const before = all('.jar-char-bubble')[0]?.textContent; expect(before).toBeTruthy(); expect(before).not.toBe(RESTS);
    await act(async () => { heardResting(VIEWER_ID, true); }); await settle();
    expect(all('.jar-char-bubble').map(one => one.textContent)).toEqual([RESTS]);
  });
  it('a thought already written still stands, and comes first', async () => {
    heardResting(VIEWER_ID, true); world = await mountWorld(FACTS); await settle();
    expect(line()).toBe(LINE); expect(document.body.textContent).not.toContain('WAKA is resting');
  });
  it('and in the quiet days it says that it is here, and nothing else', async () => {
    STATE.reading = false; heardResting(VIEWER_ID, true); API.still.mockResolvedValue(true); world = await mountWorld(FACTS, { still: true }); await settle();
    expect(all('.jar-char-bubble').map(one => one.textContent)).toEqual([HERE]);
  });
});
/* THEY SAID THAT THEY DO NOT WANT TO LIVE (`lib/still-days`): only the server says so, and never why. */
describe('that day and the next', () => {
  const back = async () => { await act(async () => STATE.close!()); await settle(4); };
  const newChat = async () => { STATE.opener = null; await press(all('.waka-home-bar-chat')[0]!); await settle(2); };
  it('and where no thought may stand, that is all it says', async () => {
    STATE.reading = false; STATE.hunch = { id: 'h', body: 'Do you want the evening back?', inspirationIds: ['six'], status: 'pending' }; API.still.mockResolvedValue(true);
    world = await mountWorld(FACTS, { still: true }); await settle();
    expect(all('.jar-char-bubble').map(one => one.textContent)).toEqual([HERE]); expect(asks()).toHaveLength(0);
    expect(way()).toEqual([WAY]); await press(all('.waka-under .jar-char-bubble-act')[0]!); await settle(2);
    expect(document.querySelector('.waka-there'), 'the press went nowhere').not.toBeNull();
  });
  it('no line stands, whether it gives them something to do or not', async () => {
    STATE.lead = 'Set one alarm for eight tonight.'; STATE.second = 'You keep a door open and call it rest.';
    world = await mountWorld(FACTS); await settle(); expect(line(), 'on any other day it is first').toBe(STATE.lead); world.unmount();
    API.still.mockResolvedValue(true); world = await mountWorld(FACTS, { still: true }); await settle();
    expect(all('.jar-char-bubble').map(one => one.textContent)).toEqual([HERE]); expect(asks()).toHaveLength(0); world.unmount();
    STATE.second = null; STATE.hunch = { id: 'h', body: 'Pick one evening and keep it free.', inspirationIds: ['six'], status: 'pending' };
    world = await mountWorld(FACTS, { still: true }); await settle(); expect(all('.jar-char-bubble').map(one => one.textContent)).toEqual([HERE]);
  });
  it('nor an early thought', async () => {
    STATE.reading = false; STATE.hunch = { id: 'h', body: 'You trust whoever gives up an evening.', inspirationIds: ['six'], status: 'pending' }; API.still.mockResolvedValue(true);
    world = await mountWorld(FACTS, { still: true }); await settle();
    expect(all('.jar-char-bubble').map(one => one.textContent)).toEqual([HERE]); expect(asks()).toHaveLength(0); expect(way()).toEqual([WAY]);
  });
  it('a new chat opens empty, and nothing is said of why; on any other day it brings the thought', async () => {
    world = await mountWorld(FACTS); await settle(); await newChat(); expect(STATE.opener).toMatchObject({ ask: LINE }); world.unmount(); await act(async () => { history.replaceState(null, '', '/'); });
    API.still.mockResolvedValue(true); world = await mountWorld(FACTS, { still: true }); await settle(); await newChat();
    expect(STATE.opener).toEqual(expect.objectContaining({ empty: true })); expect(STATE.opener).toMatchObject({ ask: undefined, greets: undefined, selection: undefined, asks: undefined });
  });
  it('home asks again when a chat is left, and when words are changed or deleted: it begins, and it lets go', async () => {
    world = await mountWorld(FACTS); await settle(); expect(asks()).not.toHaveLength(0);
    await newChat(); API.still.mockResolvedValue(true); await back();
    expect(line()).toBe(HERE); expect(asks()).toHaveLength(0);
    API.still.mockResolvedValue(false); await act(async () => { wordsChanged(); }); await settle(2);
    expect(line()).toBe(LINE); expect(five()).toHaveLength(3);
    expect(way(), 'it stayed after').not.toContain(WAY);
  });
  it('not heard yet on this device: no thought stands that may have to go, for two seconds and no longer', async () => {
    let answer = (_: boolean): void => undefined; API.still.mockImplementation(() => new Promise(done => { answer = done; }));
    world = await mountWorld(FACTS, { still: null }); await settle(3); expect(line()).toBeUndefined(); expect(asks()).toHaveLength(0); expect(says()).not.toBe(HERE);
    await settle(12); expect(five()).toHaveLength(3);
    await act(async () => { answer(true); }); await settle(2); expect(line(), 'a thought stood beside the way to somebody').toBe(HERE); expect(way(), 'help waited').toEqual([WAY]); expect(five()).toHaveLength(0);
    await newChat(); expect(STATE.opener).toMatchObject({ empty: true }); await back(); expect(line()).toBe(HERE);
  });
  it('a no is remembered on the device, and nobody waits again; a yes is not', async () => {
    world = await mountWorld(FACTS, { still: null }); await settle(); world.unmount(); forgetStill();
    API.still.mockImplementation(() => new Promise(() => undefined)); world = await mountWorld(FACTS, { still: null }); await settle(3); expect(five()).toHaveLength(3); world.unmount();
    forgetStill(); API.still.mockResolvedValue(true); world = await mountWorld(FACTS, { still: null }); await settle();
    expect(Object.keys(localStorage).filter(key => key.includes('still'))).toEqual([]);
  });
  it('a question that failed is asked once more by itself', async () => {
    API.still.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(true);
    world = await mountWorld(FACTS, { still: null }); await act(async () => { await vi.advanceTimersByTimeAsync(800); }); await settle(3); expect(API.still).toHaveBeenCalledTimes(2); expect(line()).toBe(HERE);
  });
});
it('🙅: the line stays under their eyes until they leave, and is not said when they come back; taken back first, it is', async () => {
  world = await mountWorld(FACTS); await settle();
  const leave = async () => { await press(all('.jar-char-bubble-door')[0]!); await settle(2); await act(async () => { document.querySelector('.waka-over--line')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle(3); };
  await feel('no'); await settle(5);
  expect(line()).toBe(LINE); expect(says() ?? '').toBe('');
  await press(mark()!); await leave();
  expect(line()).toBe(LINE);
  await feel('no'); await leave();
  expect(line()).not.toBe(LINE);
});
it('one that did not arrive is taken off, and said, and can be pressed again', async () => {
  API.react.mockRejectedValue(new Error('down'));
  world = await mountWorld(FACTS); await settle();
  await feel('moved');
  /* 2026-12-30: it is sent again by itself first, twice, and stands meanwhile. */
  expect(mark()!.dataset.felt).toBe('moved'); expect(says()).not.toBe('That didn’t reach me. Press it again.');
  await settle(60); expect(API.react).toHaveBeenCalledTimes(3);
  expect(mark()).toBeUndefined(); expect(five()).toHaveLength(3); expect(says()).toBe('That didn’t reach me. Press it again.');
  expect(all('.waka-home-bar-notice-open'), 'said twice').toHaveLength(0);
  if (all('.jar-char-line-go')[1]) { await press(all('.jar-char-line-go')[1]!); await settle(4); } expect(all('.waka-home-bar-notice-open'), 'told at the line, and told again').toHaveLength(0);
});
it('one that did not arrive after they had pressed on: the bar says so over what they are reading, and a press sends it again (2026-12-30)', async () => {
  API.react.mockRejectedValue(new Error('down')); STATE.second = TODO;
  world = await mountWorld(FACTS); await settle();
  await feel('moved'); await press(all('.jar-char-line-go')[1]!); await settle(60);
  expect(line(), 'what they were reading moved').toBe(TODO); expect(says() ?? '', 'said of the line they are reading').toBe('');
  const again = all('.waka-home-bar-notice-open')[0]!; expect(again.textContent).toContain('A reaction didn’t reach me. Send it again?');
  API.react.mockImplementation(async (_id: string, _line: string, kind: string) => ({ kind, at: new Date().toISOString(), days: [] }));
  await press(again);
  expect(API.react.mock.lastCall!.slice(0, 3)).toEqual(['entry', LINE, 'moved']); expect(all('.waka-home-bar-notice-open')).toHaveLength(0); expect(line()).toBe(TODO);
  await press(all('.jar-char-line-go')[0]!); await settle(4); expect(mark()!.dataset.felt).toBe('moved');
});
it('sent again from the bar and arrived, no line says any more that it did not (2026-12-31)', async () => {
  API.react.mockRejectedValue(new Error('down')); STATE.second = TODO;
  world = await mountWorld(FACTS); await settle();
  await feel('moved'); await press(all('.jar-char-line-go')[1]!); await settle(60);
  API.react.mockImplementation(async (_id: string, _line: string, kind: string) => ({ kind, at: new Date().toISOString(), days: [] }));
  await press(all('.waka-home-bar-notice-open')[0]!); await settle(4);
  await press(all('.jar-char-line-go')[0]!); await settle(4);
  expect(mark()!.dataset.felt).toBe('moved'); expect(says() ?? '', 'the face stands, and beside it that it did not arrive').not.toContain('That didn’t reach me');
  /* and one that is lost again says so again */
  await press(mark()!); await settle(4); API.react.mockRejectedValue(new Error('down')); await feel('moved'); await press(all('.jar-char-line-go')[1]!); await settle(60);
  expect(line()).toBe(TODO); expect(all('.waka-home-bar-notice-open')[0]!.textContent).toContain('A reaction didn’t reach me. Send it again?');
});
it('offline there is nothing to press, and before there is a thought there is nothing to feel at', async () => {
  world = await mountWorld(FACTS); await settle();
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await act(async () => { window.dispatchEvent(new Event('offline')); }); await settle(2);
  expect(all('.waka-feel-one')).toHaveLength(0);
  online.mockRestore(); await act(async () => { window.dispatchEvent(new Event('online')); });
  world.unmount(); STATE.reading = false;
  world = await mountWorld(FACTS); await settle();
  expect(all('.waka-feel-one')).toHaveLength(0);
});
it('while something shared is asked about there are no faces anywhere; past it, on the line, they are back', async () => {
  STATE.shared = [{ id: 'shared-1', listId: 'list-1', listTitle: 'Shared', groupId: 'group-1', groupName: 'Tuesday group', position: 0, kind: 'text', body: 'A quiet hour before the day begins', secondaryText: null, attribution: null, url: null, revision: 1, saveTimes: 0, publishedAt: new Date().toISOString(), dismissedAt: null }];
  /* 2026-12-30: it waits behind a dot, and is not over the line as home opens. */
  world = await mountWorld(FACTS); await settle();
  expect(all('[data-broadcast-bubble]')).toHaveLength(0); expect(line()).toBe(LINE);
  await press(all('.jar-char-line-go')[1]!); await settle(4);
  expect(all('[data-broadcast-bubble]')).toHaveLength(1);
  expect(all('[data-broadcast-bubble]')[0]!.textContent).toContain('New inspiration · Tuesday group');
  expect(all('[data-act=save-broadcast]')).toHaveLength(1); expect(all('[data-act=pass-broadcast]')).toHaveLength(1);
  expect(all('.waka-feel-one')).toHaveLength(0);
  await press(all('.jar-char-line-go')[0]!); await settle(4);
  expect(all('[data-broadcast-bubble]')).toHaveLength(0);
  expect(line()).toBe(LINE); expect(five()).toHaveLength(3);
});

describe('automatic movement requires the accepted current press', () => {
  const NEXT = 'The next thought after the first.';
  const deferred = () => { let settle!: (row: unknown) => void; const waiting = new Promise(resolve => { settle = resolve; }); API.react.mockImplementationOnce(() => waiting); return settle; };
  const land = async (finish: (row: unknown) => void) => { await act(async () => finish({ kind: 'moved', at: new Date().toISOString(), days: [] })); await settle(5); };
  it('stays on the pending card, then advances on success without another press', async () => {
    const finish = deferred(); STATE.second = NEXT; world = await mountWorld(FACTS); await settle();
    await feel('moved'); await settle(4);
    expect(line()).toBe(LINE); expect(mark()?.dataset.felt).toBe('moved');
    await land(finish); expect(line()).toBe(NEXT);
    expect(API.react).toHaveBeenCalledTimes(1);
  });
  it('a rejected press leaves the original card, its retry, and no automatic movement', async () => {
    API.react.mockRejectedValue(new Error('offline')); STATE.second = NEXT; world = await mountWorld(FACTS); await settle();
    await feel('moved'); await settle(60);
    expect(line()).toBe(LINE); expect(says()).toBe('That didn’t reach me. Press it again.');
    expect(five()).toHaveLength(3); expect(API.react).toHaveBeenCalledTimes(3);
  });
  it('undo while pending supersedes the acknowledgement, without moving', async () => {
    const finish = deferred(); STATE.second = NEXT; world = await mountWorld(FACTS); await settle();
    await feel('moved'); await press(mark()!); await land(finish);
    expect(line()).toBe(LINE); expect(mark()).toBeUndefined();
    expect(API.react.mock.calls.map(call => call[2])).toEqual(['moved', null]);
  });
  it('manual navigation away and back invalidates an old acknowledgement', async () => {
    const finish = deferred(); STATE.second = NEXT; world = await mountWorld(FACTS); await settle();
    await feel('moved'); await press(all('.jar-char-line-go')[1]!); await settle(4); expect(line()).toBe(NEXT);
    await press(all('.jar-char-line-go')[0]!); await settle(4); expect(line()).toBe(LINE);
    await land(finish); expect(line()).toBe(LINE);
  });
  it('a hidden then visible tab does not move on an old acknowledgement', async () => {
    const finish = deferred(); STATE.second = NEXT; world = await mountWorld(FACTS); await settle();
    await feel('moved');
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try { await act(async () => document.dispatchEvent(new Event('visibilitychange')));
      visibility.mockReturnValue('visible'); await act(async () => document.dispatchEvent(new Event('visibilitychange')));
      await land(finish); expect(line()).toBe(LINE);
    } finally { visibility.mockRestore(); }
  });
});
