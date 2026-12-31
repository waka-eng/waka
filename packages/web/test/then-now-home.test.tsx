// @vitest-environment jsdom
/**
 * THE PICTURE OF THEN AND NOW, OVER HOME (`ThenNowShare`, 2026-12-31): it goes when danger is heard, with the page it stands
 * over, and with a thought that is gone meanwhile on another device. An open month of their thoughts goes the same way.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/then-now-card`'s `renderThenNow` (jsdom draws no canvas); `lib/api/still` (the one answer that says so, so a test can give it late or change it);
 * `lib/api/top-of-mind` (how their thoughts changed); `lib/data` and `lib/api` (`helpers/render-home`: the saves and one
 * reading); `lib/api/principles` (none); `lib/auth-context` (a signed-in owner); and the canvas (`helpers/canvas-stub`).
 */
import { act } from 'react';
import { useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { forgetStill } from '../src/lib/still-days';
import { blankFields } from '../src/lib/then-now-card';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const FACTS = vi.hoisted(() => ({ inspirations: [1, 2, 3].map(daysAgo => ({ id: `save-${daysAgo}`, text: `A song from day ${daysAgo}`, daysAgo })) }));
type Said = boolean | 'later' | 'hello' | 'calm';
const STATE = vi.hoisted(() => ({ said: false as Said, slow: null as null | Promise<unknown>, asked: 0, past: null as null | object[], days: null as null | object[] }));
vi.mock('../src/lib/then-now-card', async original => ({ ...await original<typeof import('../src/lib/then-now-card')>(), renderThenNow: vi.fn(async ({ format }: { format: 'square' }) => ({ blob: new Blob(['x'], { type: 'image/png' }), width: 1080, height: 1080, fields: blankFields(format, true, true) })) }));
const LINE = 'You would rather show a song than make one.', THEN = 'You sing when the door is shut.';
vi.mock('../src/lib/api/still', () => ({ fetchStill: vi.fn(async () => { STATE.asked += 1; await STATE.slow; return STATE.said; }) }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [{ id: 'first', type: 'tension', body: LINE, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder: 0, citedSignals: [], createdMs: Date.now(), asks: [], groundSaves: [] }] }) }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reportLineMet: vi.fn(async () => undefined),
  fetchPastThoughts: vi.fn(async () => ({ next: null, ...(STATE.days ? { days: STATE.days } : {}), thoughts: STATE.past ?? [['first', LINE, '2026-12-20', true], ['then', THEN, '2026-11-20', false]].map(([id, text, day, live]) => ({ id, text, at: `${day}T10:00:00.000Z`, live, follows: false, mayShare: true, movedBy: [], groundSaves: [], inCommon: null })) })) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPrinciples: vi.fn(async () => []), fetchHunch: vi.fn(async () => null) }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(), fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'page-owner', email: 'you@example.test' }, profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session }; });

let world: MountedWorld | undefined, location: ReturnType<typeof useLocation>, navigate: NavigateFunction;
function Where() { location = useLocation(); navigate = useNavigate(); return null; }
beforeAll(() => { installCanvasStub(); setViewport(390, 664); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); localStorage.clear(); sessionStorage.clear(); forgetStill(); Object.assign(STATE, { said: false, slow: null, asked: 0, past: null, days: null }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); });
async function settle(turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(20); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); } }
const cold = async (to: string) => { forgetStill(); world = await mountWorld(FACTS, { still: null, initialEntries: [to], routerTools: <Where /> }); await settle(16); };
const maker = () => document.querySelector('.waka-then-now');
const open = async () => {
  Object.assign(URL, { createObjectURL: () => 'blob:card', revokeObjectURL: () => undefined });
  await cold('/'); await act(async () => navigate('/?open=past')); await settle();
  const button = [...document.querySelectorAll<HTMLButtonElement>('.waka-over--past .waka-line-share')]; expect(button).toHaveLength(1);
  await act(async () => button[0]!.click()); await settle(); expect(maker(), 'it did not open').not.toBeNull();
};
const again = async () => { await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(); };

it('goes at once when danger is heard over it', async () => { await open(); STATE.said = true; await again(); expect(maker()).toBeNull(); expect(document.body.textContent).not.toContain(THEN); });
it('hears danger said on another device while they are still looking', async () => { await open(); STATE.said = true; await settle(230); expect(maker()).toBeNull(); });
it('goes with the page under it on Back, and is not there when they return', async () => {
  await open(); await act(async () => navigate(-1)); await settle(); expect(location.search).toBe(''); expect(maker(), 'it stood over home').toBeNull();
  await act(async () => navigate('/?open=past')); await settle(); expect(maker()).toBeNull();
});
it('goes with a thought they said no to elsewhere', async () => { await open(); STATE.past = []; await again(); expect(maker()).toBeNull(); });

/** Their thoughts by date, on the same page (`ThoughtMonth`). */
const month = async () => {
  STATE.past = Array.from({ length: 10 }, (_, at) => ({ id: `t${at}`, text: at ? `${THEN} ${at}` : LINE, at: `2026-12-${20 - at}T10:00:00.000Z`, live: !at, follows: false, movedBy: [], groundSaves: [], inCommon: null }));
  STATE.days = STATE.past.map(one => ({ id: (one as { id: string }).id, at: (one as { at: string }).at }));
  await cold('/'); await act(async () => navigate('/?open=past')); await settle();
  await act(async () => document.querySelectorAll<HTMLButtonElement>('.waka-past-ways button')[1]!.click()); await settle(); expect(document.querySelectorAll('.waka-month-days > button')).toHaveLength(10);
};
it.each([['as they come back', again], ['while they are still looking', () => settle(230)]])('an open month closes when danger is heard %s', async (_, hear) => {
  await month(); STATE.said = true; await hear(); expect(document.querySelector('.waka-month')).toBeNull(); expect(document.body.textContent).not.toContain(THEN);
  STATE.said = false; await again(); expect(document.querySelector('.waka-month'), 'it opened again by itself').toBeNull();
});
