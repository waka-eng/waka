// @vitest-environment jsdom
/**
 * AFTER SOMETHING HARD, HOME OPENS ON NONE OF WHAT WAKA THOUGHT (2026-12-30).
 *
 * After "나 진짜 죽고 싶어" home stood on a guess about songs, with "I'm here." small below it;
 * after a death it stood there with its faces, that day and the next. Now WAKA says one
 * thing, that it is here: with the way to somebody under it where danger was said (`still`),
 * and without it where it was not (`calm`), and there a press of WAKA brings their thoughts.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/http`'s `getJson` for the one address that
 * says so, `/inspirations/still`, so that an answer without the new word is read by the real
 * code; `lib/data` and `lib/api` (`helpers/render-home`: the saves, one reading with a line
 * behind it, a save that lands, and what is heard of it); `lib/api/principles` (none);
 * `lib/auth-context` (a signed-in owner); `components/ConversationPanel` (it records what home
 * hands a chat); `indexedDB` (fake-indexeddb, the draft store) and the canvas
 * (`helpers/canvas-stub`). When an answer is over is the server's: `still-days.db.test.ts`.
 */
import { act } from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetStill, wordsChanged } from '../src/lib/still-days';
import { fetchStill } from '../src/lib/api/still';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, pressHomeBar, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const FACTS = vi.hoisted(() => ({ inspirations: [1, 2, 3, 4].map(daysAgo => ({ id: `save-${daysAgo}`, text: `A song from day ${daysAgo}`, daysAgo })) }));
type Answer = { still: boolean; calm?: boolean; later?: boolean; resting?: boolean };
const STATE = vi.hoisted(() => ({ answer: { still: false } as Record<string, unknown>, asked: 0, slow: null as null | Promise<unknown>, pinned: false, reading: true, tender: true, said: { phase: 'none' } as Record<string, unknown>, marked: [] as string[], unsaid: 0, hunch: null as unknown, opener: null as unknown, close: null as null | (() => void) }));
vi.mock('../src/lib/api/http', async original => { const real = await original<typeof import('../src/lib/api/http')>();
  return { ...real, getJson: async (path: string, ...rest: unknown[]) => { if (!path.includes('/inspirations/still')) return (real.getJson as (...all: unknown[]) => unknown)(path, ...rest);
    STATE.asked += 1; const answer = STATE.answer; await STATE.slow; return answer; } }; });
const LINE = 'You would rather show a song than make one.', BEHIND = 'You keep a door open and call it rest.', GUESS = 'You trust whoever sings first.', HERE = 'I’m here.', WAY = 'See who you can call';
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async () => { if (!STATE.reading) return null; const one = (id: string, body: string, sortOrder: number, pinned = false) => ({ id, type: 'tension', body, belief: null, prompt: null, locked: false, pinned, dismissed: false, sortOrder, citedSignals: [], createdMs: Date.now(), asks: [], groundSaves: [] });
    return { id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [one('first', LINE, 0, STATE.pinned), one('second', BEHIND, 1)] }; } }));
vi.mock('../src/lib/api', async original => { const { wordsChanged: changed } = await import('../src/lib/still-days');
  return { ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPrinciples: vi.fn(async () => []), fetchHunch: vi.fn(async () => STATE.hunch), fetchUnsaidReaction: vi.fn(async () => { STATE.unsaid += 1; return null; }), markReactionSaid: vi.fn(async (id: string) => { STATE.marked.push(id); }),
    fetchSaveReaction: vi.fn(async () => STATE.tender ? { phase: 'none', still: true } : STATE.said),
    /* as the real one: the server is asked again once it is there */
    createInspiration: vi.fn(async (input: { text: string }) => { changed(); return { id: 'new-save', profileId: 'profile-viewer', text: input.text, kind: 'note', source: 'app', visibility: 'private', attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }; }),
    fetchInspirationSaveRequest: vi.fn(async () => { const { ApiError: E } = await import('../src/lib/api/http'); throw new E({ status: 404, code: 'save_not_found', message: 'Not saved yet' }); }) }; });
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(), fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'page-owner', email: 'you@example.test' }, profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session }; });
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: (props: { opener?: unknown; onClose?: () => void }) => { STATE.opener = props.opener ?? null; STATE.close = props.onClose ?? null; return <main className="chat-page" />; } }));

const NO: Answer = { still: false }, DANGER: Answer = { still: true }, HARD: Answer = { still: false, calm: true, later: true }, OLD_SERVER: Answer = { still: false, later: true };
let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 664); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); forgetStill(); history.replaceState(null, '', '/');
  Object.assign(STATE, { answer: NO, asked: 0, slow: null, pinned: false, reading: true, tender: true, said: { phase: 'none' }, marked: [], unsaid: 0, hunch: null, opener: null }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
async function settle(turns = 10) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(20); await act(async () => { await vi.advanceTimersByTimeAsync(200); }); } }
/** A page opened from nothing: nothing in memory, and what the device kept. */
const open = async (still: null | false = null) => { world?.unmount(); forgetStill(); world = await mountWorld(FACTS, { still }); await settle(); };
const all = (selector: string) => [...world!.container.querySelectorAll<HTMLElement>(selector)];
const bubbles = () => all('.jar-char-bubble .jar-char-bubble-reading').map(one => one.textContent), /* What is on the screen: what is only read out by a screen reader is said there once, too. What is inert is the page behind home. */
  words = () => { const page = world!.container.cloneNode(true) as HTMLElement; page.querySelectorAll('.sr-only, [inert]').forEach(one => one.remove()); return page.textContent!; };
const ways = () => all('.jar-char-bubble-act').filter(one => one.textContent === WAY), faces = () => all('.waka-feel-one, .waka-felt'), dots = () => all('.jar-char-line-go'), names = () => all('.jar-char-bubble-of');
const press = async (node: HTMLElement) => { await act(async () => node.click()); await settle(6); };
const waka = () => press(all('.jar-char-press')[0]!);
const save = async (text: string) => {
  await pressHomeBar(world!.container, 'New inspiration'); await settle(3);
  const field = all('textarea.jar-composer-text')[0] as HTMLTextAreaElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, text); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle(3); await act(async () => all('.waka-dock-save')[0]!.click()); await settle(6);
};
/** One sentence, once, and nothing of WAKA's or of theirs beside it. */
const onlyHere = (danger: boolean) => {
  expect(bubbles()).toEqual([HERE]); expect(words().split(HERE), 'said twice').toHaveLength(2);
  for (const said of [LINE, BEHIND, GUESS]) expect(words()).not.toContain(said);
  expect(names(), 'a label').toHaveLength(0); expect(faces(), 'faces').toHaveLength(0); expect(dots(), 'dots').toHaveLength(0);
  expect(ways(), danger ? 'help waited' : 'a phone number, and no danger was said').toHaveLength(danger ? 1 : 0);
};
const asEver = () => { expect(bubbles()).toEqual([LINE]); expect(faces()).toHaveLength(3); expect(dots()).toHaveLength(2); expect(words()).not.toContain(HERE); };

describe.each([['danger was said', DANGER, true], ['it was hard, and no danger', HARD, false]] as const)('%s', (_, answer, danger) => {
  it('the same visit: "Saved" stands until a press, and then it says that it is here, not the thought they were reading', async () => {
    await open(); asEver();
    STATE.answer = answer; await save('Grandmother’s clock had stopped.');
    expect(bubbles()).toEqual(['Saved']); await settle(60); expect(bubbles(), 'it went by itself').toEqual(['Saved']);
    await waka(); onlyHere(danger);
  });
  it('opened again, the next day, and on another device', async () => {
    await open(); STATE.answer = answer; await open(); onlyHere(danger); await open(); onlyHere(danger);
    const kept = { ...localStorage }; expect(JSON.stringify(kept), 'a trace of it on the device').not.toMatch(/calm|still:(?!no)/);
    localStorage.clear(); await open(); onlyHere(danger);
  });
  it('a device that has not heard shows no thought first and then takes it away', async () => {
    let answered = (_: unknown): void => undefined; STATE.slow = new Promise(done => { answered = done; }); STATE.answer = answer;
    world = await mountWorld(FACTS, { still: null }); await settle(3); expect(bubbles(), 'before the answer').toEqual([]); expect(ways()).toHaveLength(0);
    await act(async () => { answered(null); }); await settle(3); onlyHere(danger);
  });
  it('what they pinned, and an early guess, are not first either', async () => {
    STATE.answer = answer; STATE.pinned = true; await open(); onlyHere(danger);
    STATE.reading = false; STATE.hunch = { id: 'guess', body: GUESS, inspirationIds: ['save-1'], status: 'pending' }; await open(); onlyHere(danger);
  });
  it('an ordinary save, or two days over: as ever, and nothing was lost', async () => {
    STATE.answer = answer; await open(); onlyHere(danger);
    STATE.answer = NO; STATE.tender = false; await save('A chair by the window.'); await waka(); expect(bubbles()).toEqual([LINE]); expect(words()).not.toContain(HERE);
    STATE.answer = OLD_SERVER; await open(); asEver();
  });
  it('a chat begun there opens empty, not on the thought that is not shown', async () => {
    STATE.answer = answer; await open(); await press(all('.waka-home-bar-chat')[0]!);
    expect(STATE.opener).toMatchObject({ empty: true }); expect(JSON.stringify(STATE.opener)).not.toContain(LINE);
  });
});

it('danger: a press of WAKA brings no thought; the way to somebody is one press', async () => {
  STATE.answer = DANGER; await open(); await waka(); onlyHere(true); await press(ways()[0]!); expect(document.querySelector('.waka-there')).not.toBeNull();
});
it('no danger: it costs one calm screen. A press of WAKA brings their thoughts, with everything, and they stay for the visit', async () => {
  STATE.answer = HARD; await open(); onlyHere(false); await waka(); asEver();
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(); asEver();
  await save('And the funeral was on a Tuesday.'); await waka(); onlyHere(false);
});
it('no danger: heard while they read, it waits until they look away', async () => {
  await open(); await settle(12); asEver();
  STATE.answer = HARD; let answered = (_: unknown): void => undefined; STATE.slow = new Promise(done => { answered = done; });
  await act(async () => { wordsChanged(); }); await settle(14); await act(async () => { answered(null); }); await settle(4); asEver();
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); delete (document as { visibilityState?: unknown }).visibilityState; await settle(2); onlyHere(false);
});
it('danger outlasts what is saved after it: while the server says so, an ordinary save ends nothing', async () => {
  STATE.answer = DANGER; await open(); onlyHere(true); STATE.tender = false;
  for (const text of ['A chair by the window.', 'The clock had stopped again.']) { await save(text); await waka(); onlyHere(true); }
});
it('said in a chat and never saved: it says so there as well, with the way to somebody', async () => {
  await open(); asEver(); await press(all('.waka-home-bar-chat')[0]!); STATE.answer = DANGER;
  await act(async () => STATE.close!()); await settle(); onlyHere(true);
});
it.each([['danger was said', DANGER, true], ['it was hard, and no danger', HARD, false]] as const)('two days run out with home open: nothing changes under them, and it is over as home is opened next (%s)', async (_, answer, danger) => {
  STATE.answer = answer; await open(); onlyHere(danger); STATE.answer = NO; const turn = async (to: 'hidden' | 'visible') => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => to }); await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(3); };
  const asked = STATE.asked; await turn('hidden'); await turn('visible'); delete (document as { visibilityState?: unknown }).visibilityState;
  expect(STATE.asked).toBeGreaterThan(asked); await settle(20); onlyHere(danger);
  await open(); asEver();
});
it('a server from before says nothing of it, and home is as it was', async () => {
  STATE.answer = OLD_SERVER; expect(await fetchStill(VIEWER_ID)).toBe('later'); await open(); asEver();
  STATE.answer = HARD; expect(await fetchStill(VIEWER_ID)).toBe('calm'); STATE.answer = { ...HARD, still: true }; expect(await fetchStill(VIEWER_ID), 'danger goes first').toBe(true);
});

/* WHAT THEY SAVE IN THE TWO DAYS IS ANSWERED WITH "SAVED" (2026-12-31): WAKA's thought of it, and an earlier one that
   comes to mind, came over it. Both are on that save's own page. */
const THOUGHT = 'A chair is a place kept for someone.', EARLIER = { id: 'save-3', words: 'A song from day 3', photoId: null, savedAt: '2026-12-01T00:00:00Z' };
describe.each([['a thought', { phase: 'ready', outcome: null, link: null, thought: THOUGHT, asks: ['Whose chair is it?'], ask: null }], ['an earlier one', { phase: 'ready', outcome: null, link: { save: EARLIER, why: null }, ask: null }],
  ['two of theirs', { phase: 'ready', outcome: null, link: { save: EARLIER, why: THOUGHT }, ask: null }], ['a question', { phase: 'ready', outcome: null, link: null, ask: { question: 'For whom?', options: ['Me', 'A friend'] } }],
  ['still being looked for', { phase: 'pending', comparing: true, candidates: [EARLIER] }]] as const)('danger, and an ordinary save: %s', (_, said) => {
  it('"Saved" and nothing more, then that it is here; and once it is over it is no dot', async () => {
    STATE.answer = DANGER; STATE.tender = false; STATE.said = said; await open(); await save('A chair by the window.');
    expect(bubbles()).toEqual(['Saved']); await settle(80); expect(bubbles()).toEqual(['Saved']);
    for (const more of [THOUGHT, EARLIER.words, 'For whom?', 'comes to mind', 'Whose chair']) expect(words()).not.toContain(more);
    expect(names()).toHaveLength(0); expect(faces()).toHaveLength(0);
    await waka(); onlyHere(true); expect(STATE.marked, 'told as shown').toEqual([]); expect(STATE.unsaid, 'asked for a late one').toBe(0);
    /* the words were taken back, in this same visit */
    STATE.answer = NO; await act(async () => { wordsChanged(); }); await settle(4);
    const turn = async (to: 'hidden' | 'visible') => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => to }); await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(3); };
    await turn('hidden'); await turn('visible'); delete (document as { visibilityState?: unknown }).visibilityState; asEver(); expect(words()).not.toContain(THOUGHT);
  });
});
it('on an ordinary day the thought comes, as ever', async () => {
  STATE.tender = false; STATE.said = { phase: 'ready', outcome: null, link: null, thought: THOUGHT, ask: null }; await open(); await save('A chair by the window.'); await settle(40); expect(words()).toContain(THOUGHT);
});
/* A picture of home taken then showed whoever it was sent to that WAKA only says it is here. */
it.each([['danger was said', DANGER, 0], ['it was hard', HARD, 0], ['an ordinary day', NO, 1]] as const)('the page of a line shares a picture of home only while home says it: %s', async (_, answer, shares) => {
  STATE.answer = NO; await open(); const share = () => document.querySelectorAll('.waka-over--line .waka-line-share'); await press(all('.jar-char-bubble-door')[0]!); expect(share(), 'the page').toHaveLength(1);
  STATE.answer = answer; await act(async () => { wordsChanged(); }); await settle(4); expect(document.querySelector('.waka-over--line')).not.toBeNull(); expect(share()).toHaveLength(shares);
});
