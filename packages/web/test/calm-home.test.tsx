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
 * `lib/api/top-of-mind` (the earlier thoughts, and the reading a line is changed in);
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
import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import { keepTyped, lineKey, readTyped } from '../src/lib/typed-answers';

const FACTS = vi.hoisted(() => ({ inspirations: [1, 2, 3, 4].map(daysAgo => ({ id: `save-${daysAgo}`, text: `A song from day ${daysAgo}`, daysAgo })) }));
type Answer = { still: boolean; calm?: boolean; later?: boolean; resting?: boolean; readonly ago?: number };
const STATE = vi.hoisted(() => ({ answer: { still: false } as Record<string, unknown>, asked: 0, fails: false, slow: null as null | Promise<unknown>, pinned: false, reading: true, tender: true, said: { phase: 'none' } as Record<string, unknown>, past: [] as unknown[], marked: [] as string[], unsaid: 0, hunch: null as unknown, opener: null as unknown, asksNothing: false, close: null as null | (() => void), /* how their answer to a guess goes */ sent: Promise.resolve() as Promise<unknown> }));
vi.mock('../src/lib/api/http', async original => { const real = await original<typeof import('../src/lib/api/http')>();
  return { ...real, getJson: async (path: string, ...rest: unknown[]) => { if (!path.includes('/inspirations/still')) return (real.getJson as (...all: unknown[]) => unknown)(path, ...rest);
    STATE.asked += 1; const answer = STATE.answer; await STATE.slow; if (STATE.fails) throw new real.ApiError({ status: 0, message: 'no answer', unsaid: true }); return answer; } }; });
const LINE = 'You would rather show a song than make one.', BEHIND = 'You keep a door open and call it rest.', GUESS = 'You trust whoever sings first.', HERE = 'I’m here.', WAY = 'See who you can call';
vi.mock('../src/lib/data', async original => { const fixture=dataMockFrom(FACTS); return { ...await original<typeof import('../src/lib/data')>(), ...fixture,
  // The shared dial fixture is on a fixed historical date. Only the save marked today should follow this test's current clock.
  loadInspirations: async () => { const result=await fixture.loadInspirations(); return { ...result, inspirations: result.inspirations.map(row=>FACTS.inspirations.find(one=>one.id===row.id)?.daysAgo===0?{...row,capturedMs:Date.now(),updatedMs:Date.now()}:row) }; },
  loadTopOfMind: async () => { if (!STATE.reading) return null; const one = (id: string, body: string, sortOrder: number, pinned = false) => ({ id, type: 'tension', body, belief: null, prompt: null, locked: false, pinned, dismissed: false, sortOrder, citedSignals: [], createdMs: Date.now(), asks: [], groundSaves: [] });
    return { id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [one('first', LINE, 0, STATE.pinned), one('second', BEHIND, 1)] }; } }; });
vi.mock('../src/lib/api', async original => { const { wordsChanged: changed } = await import('../src/lib/still-days');
  return { ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPrinciples: vi.fn(async () => []), fetchHunch: vi.fn(async () => STATE.hunch), answerHunch: () => STATE.sent, fetchUnsaidReaction: vi.fn(async () => { STATE.unsaid += 1; return null; }), markReactionSaid: vi.fn(async (id: string) => { STATE.marked.push(id); }),
    fetchSaveReaction: vi.fn(async () => STATE.tender ? { phase: 'none', still: true } : STATE.said),
    /* as the real one: the server is asked again once it is there */
    createInspiration: vi.fn(async (input: { text: string }) => { changed(); return { id: 'new-save', profileId: 'profile-viewer', text: input.text, kind: 'note', source: 'app', visibility: 'private', attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }; }),
    fetchInspirationSaveRequest: vi.fn(async () => { const { ApiError: E } = await import('../src/lib/api/http'); throw new E({ status: 404, code: 'save_not_found', message: 'Not saved yet' }); }) }; });
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), fetchPastThoughts: async () => ({ thoughts: STATE.past, next: null }),
  fetchTopOfMind: async () => ({ id: 'reading', entries: [{ id: 'first', body: LINE, dismissed: false }] }) }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(), fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'page-owner', email: 'you@example.test' }, profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session }; });
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: (props: { opener?: unknown; asksNothing?: boolean; onClose?: () => void }) => { STATE.opener = props.opener ?? null; STATE.asksNothing = props.asksNothing ?? false; STATE.close = props.onClose ?? null; return <main className="chat-page" />; } }));

const NO: Answer = { still: false }, DANGER: Answer = { still: true }, HARD: Answer = { still: false, calm: true, later: true }, OLD_SERVER: Answer = { still: false, later: true };
let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 664); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); forgetStill(); history.replaceState(null, '', '/');
  Object.assign(STATE, { answer: NO, asked: 0, fails: false, slow: null, pinned: false, reading: true, tender: true, said: { phase: 'none' }, marked: [], unsaid: 0, hunch: null, opener: null }); });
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

it.each([['danger', DANGER, true], ['no danger', HARD, false], ['an ordinary day', NO, false]] as const)('a chat, on whatever they open: no question is offered while home is still (%s)', async (_, answer, nothing) => {
  STATE.answer = answer; await open(); await press(all('.waka-home-bar-chat')[0]!); expect(STATE.asksNothing).toBe(nothing);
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
/* Seen in a browser, 2026-12-31: the faces of the thought before stood under it for 0.3 s, and the button moved as they went. */
it.each([['danger', DANGER, true], ['no danger', HARD, false]] as const)('back from a chat: from the first moment it says that it is here, no face stands under it (%s)', async (_, answer, danger) => {
  await open(); asEver(); await press(all('.waka-home-bar-chat')[0]!); STATE.answer = answer;
  let answered = (_: unknown): void => undefined; STATE.slow = new Promise(done => { answered = done; });
  await act(async () => STATE.close!()); await settle(4); expect(faces().length, 'nothing to go').toBeGreaterThan(0);
  await act(async () => { answered(null); });
  if (!bubbles().includes(HERE)) await world!.step(1);
  onlyHere(danger);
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
    expect(names()).toHaveLength(0); expect(faces()).toHaveLength(0); expect(ways(), 'help waited').toHaveLength(1);
    await waka(); onlyHere(true); expect(STATE.marked, 'told as shown').toEqual([]); expect(STATE.unsaid, 'asked for a late one').toBe(0);
    /* the words were taken back, in this same visit */
    STATE.answer = NO; await act(async () => { wordsChanged(); }); await settle(4);
    const turn = async (to: 'hidden' | 'visible') => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => to }); await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(3); };
    await turn('hidden'); await turn('visible'); delete (document as { visibilityState?: unknown }).visibilityState; asEver(); expect(words()).not.toContain(THOUGHT);
  });
});
/* 2026-12-31: beside the words with the way to help stood a second dot, and all it held was that WAKA is here. */
it('danger just saved: the words with the way to help stand once, and no dot leads to less', async () => {
  STATE.tender = false; STATE.said = { phase: 'none', still: true, help: 'now' }; await open();
  STATE.answer = DANGER; await save('Grandmother’s clock had stopped.'); await settle(12); await waka(); await settle(4);
  expect(ways(), 'help waited').toHaveLength(1); expect(dots()).toHaveLength(0);
  await waka(); await settle(4); expect(ways(), 'help went with a press').toHaveLength(1); expect(dots()).toHaveLength(0);
});
it('on an ordinary day the thought comes, as ever', async () => {
  STATE.tender = false; STATE.said = { phase: 'ready', outcome: null, link: null, thought: THOUGHT, ask: null }; await open(); await save('A chair by the window.'); await settle(40); expect(words()).toContain(THOUGHT);
});
/* A picture of home taken then showed whoever it was sent to that WAKA only says it is here. */
/* REPLACES "danger was said: the page stays, with nothing to share" (2026-12-31): the page gives way to home then (`danger-pages`). */
it.each([['danger was said', DANGER, 0], ['it was hard', HARD, 0], ['an ordinary day', NO, 1]] as const)('the page of a line shares a picture of home only while home says it: %s', async (_, answer, shares) => {
  STATE.answer = NO; await open(); const share = () => document.querySelectorAll('.waka-over--line .waka-line-share'); await press(all('.jar-char-bubble-door')[0]!); expect(share(), 'the page').toHaveLength(1);
  STATE.answer = answer; await act(async () => { wordsChanged(); }); await settle(4); expect(document.querySelectorAll('.waka-over--line')).toHaveLength(answer === DANGER ? 0 : 1); expect(share()).toHaveLength(shares);
});

/* Review, 2026-12-31: a cold server, or a train. The guess stood for the whole visit, and a press of WAKA went on to the next one. */
/* REPLACES "the way to somebody is there at once and the sentence stays" (2026-12-31): beside a thought, the way was one of two things. */
it('danger heard late, over a thought they were reading: the thought goes at once, and the way to somebody stands alone', async () => {
  await open(); STATE.answer = DANGER; let answered = (_: unknown): void => undefined; STATE.slow = new Promise(done => { answered = done; });
  await open(); await settle(14); asEver(); await act(async () => { answered(null); }); await settle(4); onlyHere(true); await settle(60); onlyHere(true);
  await waka(); onlyHere(true); await open(); onlyHere(true);
});
it('danger, late, is one press from somebody', async () => {
  await open(); STATE.answer = DANGER; let answered = (_: unknown): void => undefined; STATE.slow = new Promise(done => { answered = done; });
  await open(); await settle(14); await act(async () => { answered(null); }); await settle(4); await press(ways()[0]!); expect(document.querySelector('.waka-there')).not.toBeNull();
});
const online = async () => { await act(async () => { window.dispatchEvent(new Event('online')); }); await settle(4); };
it.each([['by itself', async () => { await settle(200); }, 2], ['as the network is back', online, 1], ['as WAKA is pressed', waka, 0]] as const)('danger, and no question was answered: nothing is said of it, and it is asked again %s', async (_, then, how) => {
  STATE.answer = DANGER; STATE.fails = true; await open(); await settle(12); asEver(); const asked = STATE.asked;
  STATE.fails = false; await then(); if (how) { onlyHere(true); await waka(); } onlyHere(true); expect(STATE.asked).toBe(asked + 1);
  await settle(200); await online(); await waka(); expect(STATE.asked, 'asked again and again').toBe(asked + 1);
});
it('a question nobody answers is asked three times more, further and further apart, and then left; without a network, not at all', async () => {
  STATE.fails = true; await open(); await settle(12); const asked = STATE.asked;
  await settle(25); expect(STATE.asked).toBeGreaterThan(asked); await settle(500); const all = STATE.asked; await settle(500); expect(STATE.asked).toBe(all); expect(all - asked).toBeLessThanOrEqual(6); asEver();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); await open(); await settle(12); const off = STATE.asked; await settle(500); expect(STATE.asked).toBe(off); vi.restoreAllMocks();
});

/* Being wrong about a sentence costs one press (2026-12-31): "우울해서 빵 샀어" had quieted every opening for two days. */
const HOUR = 3_600_000, START = 1_786_924_800_000;
/* Every page here begins at the same hour (`helpers/render-home`), so time goes by as what was pressed and what was saved being longer ago. */
let savedAt = 0; const hard = (hoursAgo: number): Answer => { savedAt = START - hoursAgo * HOUR; return { ...HARD, get ago() { return Date.now() - savedAt; } }; };
const pressed = () => Object.keys(localStorage).filter(one => one.includes('lines:pressed'));
const goesBy = (hours: number) => { savedAt -= hours * HOUR; for (const key of pressed()) localStorage.setItem(key, String(Number(localStorage.getItem(key)) - hours * HOUR)); };
it('no danger: once pressed their thoughts stand for the rest of the day, however often home is opened, and the device keeps a time and no more', async () => {
  STATE.answer = hard(1); await open(); onlyHere(false); await waka(); asEver(); goesBy(1); await open(); asEver(); goesBy(10); await open(); asEver();
  const [key, ...more] = Object.keys(localStorage).filter(one => one.includes('lines:')); expect(more).toEqual([]); expect(key).toMatch(/^waka\.profile:[^:]+:[^:]+:lines:pressed$/); expect(localStorage.getItem(key!)).toMatch(/^\d+$/);
  goesBy(2); await open(); onlyHere(false);
});
it('no danger: a newer hard one begins it anew, saved here or on another device', async () => {
  STATE.answer = hard(1); await open(); await waka(); asEver(); goesBy(2); await open(); asEver(); STATE.answer = hard(1); await open(); onlyHere(false);
  await waka(); goesBy(1); await open(); asEver(); await save('Grandmother’s clock had stopped.'); expect(pressed()).toEqual([]); STATE.answer = hard(0); await waka(); onlyHere(false); await open(); onlyHere(false);
});
it('danger is not passed by a press, before it or in it', async () => {
  STATE.answer = hard(1); await open(); await waka(); asEver(); goesBy(1); STATE.answer = DANGER; await open(); onlyHere(true); await waka(); await open(); onlyHere(true);
});
it('signed out, the time is gone', async () => {
  STATE.answer = hard(1); await open(); await waka(); expect(Object.keys(localStorage).join()).toContain('lines:pressed');
  await clearUnsentDrafts({ accountId: 'page-owner', profileId: VIEWER_ID }); expect(Object.keys(localStorage).join()).not.toContain('lines:pressed');
});

/* The thought they had just read stands first when home is opened again (`thought-read-stands`), and never on such a day. */
describe('what they read of a save of today', () => {
  const READ = 'Whoever sings first is trusted.', today = FACTS.inspirations[0]!, was = today.daysAgo;
  beforeEach(() => { today.daysAgo = 0; Object.assign(STATE, { tender: false, reading: false, said: { phase: 'ready', thought: READ, does: 'idea' } }); });
  afterEach(() => { today.daysAgo = was; });
  it('is said again on an ordinary day', async () => { await open(); expect(words()).toContain(READ); });
  it.each([['danger', DANGER, true], ['a hard save', HARD, false]] as const)('is not brought back after %s', async (_name, answer, danger) => {
    STATE.answer = answer; await open();
    onlyHere(danger); expect(words()).not.toContain(READ);
    await open(); onlyHere(danger); expect(words(), 'the second opening brought it').not.toContain(READ);
  });
  it('nor that of a save WAKA leaves alone, whatever the day', async () => { STATE.tender = true; await open(); expect(words()).not.toContain(READ); });
});

/* A walk, 2026-12-31: half typed under "Not quite" as danger was said, the words stood in the bar with Send, under "I'm here." and
   the way to somebody, where saving and a chat are. One rule for whatever stands in the bar's field (`fieldWaits`). */
describe('what they had half typed waits, and is not lost', () => {
  const ME = { accountId: 'page-owner', profileId: VIEWER_ID }, WORDS = 'It was the door, not the song', AWAY = 'What moves you is the door.';
  beforeAll(async () => { await import('../src/components/ReadingDetails'); });
  const field = () => all('.waka-home-bar-answer-field, .waka-line-write textarea, .jar-harvest-fix textarea')[0] as HTMLInputElement | undefined;
  const offered = () => all('.waka-home-bar-notice-open')[0];
  const bar = () => { expect(field(), 'their words stand in the bar').toBeUndefined(); expect(offered(), 'offered over it').toBeUndefined(); expect(all('button').some(one => (one.getAttribute('aria-label') ?? one.textContent) === 'New inspiration'), 'no ordinary bar').toBe(true); };
  const KINDS = { 'about a line': 'line:first', 'about what WAKA said of a save': 'save:save-1', 'about an early guess': `guess:${lineKey(GUESS)}`, 'a line in their own words': `reword:${lineKey(LINE)}`, 'where they are asked why not': 'whyFixed:c1' } as const;
  const typed = (about: string) => { if (about.startsWith('guess')) { STATE.reading = false; STATE.hunch = { id: 'g1', body: GUESS, inspirationIds: ['save-1'], status: 'pending' }; }
    if (about.startsWith('save')) { STATE.tender = false; STATE.said = { phase: 'ready', outcome: null, link: null, thought: AWAY, ask: null }; }
    keepTyped(ME, about, { text: WORDS, ...(about.startsWith('why') ? { over: 'A picked sentence.' } : {}) }); if (about.startsWith('why')) { localStorage.setItem(Object.keys(localStorage).find(key => key.endsWith(about))!, JSON.stringify({ text: WORDS, over: 'A picked sentence.', unsent: true, at: Date.now() })); } };
  const given = async () => { expect(offered(), 'they are offered nowhere').toBeTruthy(); await press(offered()!); expect(field()?.value).toBe(WORDS); };
  it.each(Object.entries(KINDS))('%s, and danger: the bar is the ordinary one, and offers them once it is over', async (_, about) => {
    typed(about); STATE.answer = DANGER; await open(); onlyHere(true); bar(); await open(); onlyHere(true); bar(); await waka(); onlyHere(true); bar();
    expect(readTyped(ME, about)?.text, 'their words are lost').toBe(WORDS);
    STATE.answer = NO; await open(); await given();
  });
  it.each(Object.entries(KINDS))('%s, and something hard: the same, until a press passes it', async (_, about) => {
    typed(about); STATE.answer = HARD; await open(); onlyHere(false); bar(); await waka(); await settle(4); await given();
  });
  it.each(Object.entries(KINDS).slice(0, 3))('%s, on a device that has not heard yet: no field opens and is then taken away', async (_, about) => {
    typed(about); let answered = (_: unknown): void => undefined; STATE.answer = DANGER; STATE.slow = new Promise(done => { answered = done; });
    world?.unmount(); forgetStill(); world = await mountWorld(FACTS, { still: null }); await settle(6); expect(field(), 'before it was known').toBeUndefined();
    await act(async () => { answered(null); }); await settle(4); onlyHere(true); bar();
  });
  it('about a line, and the answer is slower than home waits: the field that opened closes as danger is heard', async () => {
    typed('line:first'); let answered = (_: unknown): void => undefined; STATE.answer = DANGER; STATE.slow = new Promise(done => { answered = done; });
    await open(); await settle(10); expect(field()?.value).toBe(WORDS); await act(async () => { answered(null); }); await settle(4); onlyHere(true); bar(); expect(readTyped(ME, 'line:first')?.text).toBe(WORDS);
  });
  it.each(Object.entries(KINDS).slice(0, 3))('%s, as danger is heard with the field open: it closes, and the words are offered after', async (_, about) => {
    typed(about); await open(); await settle(10); expect(field()?.value, 'on an ordinary day it opens with them').toBe(WORDS);
    STATE.answer = DANGER; await act(async () => { wordsChanged(); }); await settle(4); onlyHere(true); bar(); expect(readTyped(ME, about)?.text).toBe(WORDS);
    STATE.answer = NO; await act(async () => { wordsChanged(); }); await settle(6); await given();
  });
  it('and the line has gone from the reading since: it is found among the earlier ones, and can be answered', async () => {
    typed('line:gone'); STATE.answer = DANGER; await open(); onlyHere(true); bar();
    STATE.past = [{ id: 'first', text: LINE }, { id: 'gone', text: 'You wait for the second verse.' }].map(one => ({ ...one, at: '2026-12-29T00:00:00Z', live: one.id === 'first', follows: false, movedBy: [], groundSaves: [] }));
    STATE.answer = NO; await open(); await settle(10); await given(); expect(words()).toContain('You wait for the second verse.'); STATE.past = [];
  });
  it('and WAKA is on another guess since: the one they were answering is found among those that still hold', async () => {
    typed(`guess:${lineKey(GUESS)}`); STATE.answer = DANGER; await open(); onlyHere(true); bar(); const older = STATE.hunch;
    STATE.hunch = { id: 'g2', body: 'You save the last train.', inspirationIds: ['save-2'], status: 'pending', newest: 'g2', others: [older] };
    STATE.answer = NO; await open(); expect(words()).toContain('You save the last train.'); await given(); expect(words()).toContain(GUESS);
  });
  it.each([['and it goes', true], ['and it does not go', false]] as const)('sent as they were, and pressed on before the answer (%s): offered again only where they did not go', async (_, goes) => {
    typed(`guess:${lineKey(GUESS)}`); STATE.answer = DANGER; await open(); const older = STATE.hunch;
    STATE.hunch = { id: 'g2', body: 'You save the last train.', inspirationIds: ['save-2'], status: 'pending', newest: 'g2', others: [older] };
    STATE.answer = NO; await open(); await given(); let ends!: () => void; STATE.sent = new Promise<void>((done, fails) => { ends = () => goes ? done() : fails(new Error('down')); });
    await act(async () => (all('.waka-home-bar-answer')[0] as HTMLFormElement).requestSubmit()); await settle(6); await waka(); expect(offered(), 'offered while they are on their way').toBeUndefined();
    await act(async () => { ends(); }); await settle(6); if (goes) { expect(offered(), 'they went, and are said not to have').toBeUndefined(); expect(readTyped(ME, `guess:${lineKey(GUESS)}`)).toBeNull(); } else await given();
  });
  it('and the same guess was written again, under another name: it is the one they were answering', async () => {
    STATE.reading = false; STATE.hunch = { id: 'g1', body: GUESS, inspirationIds: ['save-1'], status: 'pending' }; keepTyped(ME, `guess:${lineKey(GUESS)}`, { text: 'It' }); await open(); await settle(10); expect(field()?.value).toBe('It');
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), WORDS); field()!.dispatchEvent(new Event('input', { bubbles: true })); });
    STATE.answer = DANGER; await open(); onlyHere(true); bar(); STATE.answer = NO; STATE.hunch = { ...STATE.hunch as object, id: 'g7' }; await open(); await given();
  });
  it('a new inspiration they are writing is left alone, with its words', async () => {
    await open(); await pressHomeBar(world!.container, 'New inspiration'); await settle(3); const own = all('textarea.jar-composer-text')[0] as HTMLTextAreaElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(own, WORDS); own.dispatchEvent(new Event('input', { bubbles: true })); });
    STATE.answer = DANGER; await act(async () => { wordsChanged(); }); await settle(6); expect((all('textarea.jar-composer-text')[0] as HTMLTextAreaElement | undefined)?.value).toBe(WORDS);
  });
});
