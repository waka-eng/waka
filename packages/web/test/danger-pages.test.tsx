// @vitest-environment jsdom
/**
 * IN DANGER, NOTHING WAKA WROTE IS OPENED BY AN ADDRESS EITHER (2026-12-31).
 *
 * Home said "I'm here." for two days after somebody said they do not want to live, and a reload of the page of a line, or of
 * how their thoughts changed, still opened on a sentence of WAKA's. Those two addresses give way to home, with the way to
 * somebody. After something hard without danger they open, for going there is a press of theirs; and what is theirs always does.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/still` (the one answer that says so, so a test can give it late or change it);
 * `lib/api/top-of-mind` (how their thoughts changed); `lib/data` and `lib/api` (`helpers/render-home`: the saves and one
 * reading); `lib/api/principles` (none); `lib/auth-context` (a signed-in owner); and the canvas (`helpers/canvas-stub`).
 */
import { act } from 'react';
import { useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetStill } from '../src/lib/still-days';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const FACTS = vi.hoisted(() => ({ inspirations: [1, 2, 3].map(daysAgo => ({ id: `save-${daysAgo}`, text: `A song from day ${daysAgo}`, daysAgo })) }));
type Said = boolean | 'later' | 'hello' | 'calm';
const STATE = vi.hoisted(() => ({ said: false as Said, slow: null as null | Promise<unknown>, asked: 0 }));
const LINE = 'You would rather show a song than make one.', THEN = 'You sing when the door is shut.', HERE = 'I’m here.', WAY = 'See who you can call';
vi.mock('../src/lib/api/still', () => ({ fetchStill: vi.fn(async () => { STATE.asked += 1; await STATE.slow; return STATE.said; }) }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [{ id: 'first', type: 'tension', body: LINE, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder: 0, citedSignals: [], createdMs: Date.now(), asks: [], groundSaves: [] }] }) }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reportLineMet: vi.fn(async () => undefined),
  fetchPastThoughts: vi.fn(async () => ({ next: null, thoughts: [['first', LINE, '2026-12-20', true], ['then', THEN, '2026-11-20', false]].map(([id, text, day, live]) => ({ id, text, at: `${day}T10:00:00.000Z`, live, follows: false, movedBy: [], groundSaves: [], inCommon: null })) })) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPrinciples: vi.fn(async () => []), fetchHunch: vi.fn(async () => null) }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(), fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'page-owner', email: 'you@example.test' }, profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session }; });

let world: MountedWorld | undefined, location: ReturnType<typeof useLocation>, navigate: NavigateFunction, flashed: string[] = [], watch: MutationObserver | undefined;
function Where() { location = useLocation(); navigate = useNavigate(); return null; }
beforeAll(() => { installCanvasStub(); setViewport(390, 664); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); localStorage.clear(); sessionStorage.clear(); forgetStill(); flashed = []; Object.assign(STATE, { said: false, slow: null, asked: 0 }); });
afterEach(() => { watch?.disconnect(); world?.unmount(); world = undefined; vi.useRealTimers(); });
async function settle(turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(20); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); } }
const page = () => document.querySelector<HTMLElement>('.waka-over--line');
/** What the page of WAKA's shows. */
const shown = () => [LINE, THEN].filter(line => page()?.textContent!.includes(line));
/** Opened from nothing, on a device that knew of no such day: nothing in memory. */
const cold = async (to: string, turns = 8) => { world?.unmount(); forgetStill(); watch?.disconnect(); watch = new MutationObserver(() => { flashed.push(...shown()); }); watch.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  world = await mountWorld(FACTS, { still: null, initialEntries: [to], routerTools: <Where /> }); await settle(turns); };
const go = async (to: string) => { await act(async () => navigate(to)); await settle(); };
const known = async () => { await cold('/'); flashed = []; };
const slowly = () => { let answer = (_: unknown): void => undefined; STATE.slow = new Promise(done => { answer = done; }); return async () => { await act(async () => { answer(null); }); await settle(); }; };
const onlyHere = () => {
  expect(page(), 'the page still stands').toBeNull(); expect(location.search).toBe('');
  expect([...document.querySelectorAll('.jar-char-bubble .jar-char-bubble-reading')].map(one => one.textContent)).toEqual([HERE]);
  expect([...document.querySelectorAll('.jar-char-bubble-act')].filter(one => one.textContent === WAY), 'no way to somebody').toHaveLength(1);
};

describe.each([['of how their thoughts changed', '/?open=past'], ['of one line', '/?open=line&line=first']])('the page %s', (_, address) => {
  it('opened or loaded again in the two days after danger is home, with the way to somebody, and nothing of WAKA’s was seen first', async () => {
    await known(); expect(localStorage.length, 'a device that knew it was an ordinary day').toBeGreaterThan(0);
    STATE.said = true; const answers = slowly(); await cold(address, 12); expect(shown(), 'before it was known').toEqual([]); await answers();
    onlyHere(); expect(flashed).toEqual([]);
    await go(address); onlyHere();
  });
  it('waits on an ordinary day for the answer and no longer than home does', async () => {
    await known(); let answers = slowly(); await cold(address, 8); expect(shown()).toEqual([]); await answers(); expect(shown()).toContain(LINE);
    answers = slowly(); await cold(address, 24); expect(shown(), 'it waited for good').toContain(LINE); await answers(); expect(shown()).toContain(LINE);
    await cold('/'); STATE.slow = new Promise(() => undefined); await act(async () => navigate(address)); await settle(1); expect(shown(), 'known already, it waited').toContain(LINE);
  });
  it('opens again once the two days are over', async () => {
    STATE.said = true; await cold(address); onlyHere(); STATE.said = false; await cold(address); expect(shown()).toContain(LINE);
    STATE.said = true; await cold(address); onlyHere(); STATE.said = false; await go('/?open=saves'); await go('/'); await go(address); expect(shown(), 'in the same visit').toContain(LINE);
  });
  it('opens after something hard without danger: going there is a press of theirs', async () => {
    STATE.said = 'calm'; await cold(address); expect(shown()).toContain(LINE); expect(location.search).toContain('open=');
    await go('/'); await go(address); expect(shown()).toContain(LINE);
  });
  it('gives way at once when danger is heard while it is open, late or as they look again', async () => {
    await cold(address); expect(shown()).toContain(LINE); STATE.said = true; await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(); onlyHere();
    STATE.said = false; await known(); STATE.said = true; const answers = slowly(); await cold(address, 24); expect(shown()).toContain(LINE); await answers(); onlyHere();
  });
});
it('what is theirs opens in danger as ever: a save, the list of them, a search', async () => {
  STATE.said = true; await cold('/?open=saves'); expect(location.search).toContain('open=saves'); expect(document.body.textContent).toContain('A song from day 1');
  await cold('/?open=saves&note=save-1'); expect(location.search).toContain('note=save-1'); expect(document.body.textContent).toContain('A song from day 1');
  await cold('/?open=saves&q=day'); expect(location.search).toContain('open=saves');
});
