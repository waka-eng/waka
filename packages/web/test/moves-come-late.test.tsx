// @vitest-environment jsdom
/**
 * THE MOVES ARE A FILE OF THEIR OWN, AND ITS FIRST LOAD MAY FAIL (found in review, 2026-12-31). It is asked for
 * again at the next press of a face, and WAKA answers that press if they come in time.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data` (one save and its reading) and
 * `lib/api`; `lib/auth-context` (a signed-in owner), the canvas (`helpers/canvas-stub`), and `components/home-pieces`, for its
 * `bringHands`, whose first loads are refused, with the other late pages held back (two of them bring the moves too). The moves it then brings are the shipped ones.
 */
import { act } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { BodyPlayer, knows } from '../src/character/gesture';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'bench', text: 'A bench by the canal.', daysAgo: 1 }] }));
const LOADS = vi.hoisted(() => ({ asked: 0, down: true }));
vi.mock('../src/lib/data', async original => { const row = { id: 'e', type: 'pattern', body: 'You are after rooms small enough to hear one person.', belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder: 0, citedSignals: [], groundSaves: [], asks: [], chatId: null, createdMs: 1 };
  const reading = async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [row] });
  return { ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS), loadTopOfMindVersion: reading, loadTopOfMind: reading }; });
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS) }));
vi.mock('../src/components/home-pieces', async original => { const real = await original<typeof import('../src/components/home-pieces')>();
  return { ...real, fetchLatePieces: async () => undefined, fetchLatePiecesWhenQuiet: () => () => undefined, bringHands: () => { LOADS.asked += 1; return LOADS.down ? Promise.reject(new Error('Failed to fetch')) : real.bringHands(); } }; });
vi.mock('../src/lib/auth-context', async original => { const session = () => ({ status: 'authenticated', account: { id: 'a', email: 'you@example.test' }, profile: { id: VIEWER_ID, name: 'You', type: 'human', preferredLocale: 'en-US' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined });
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: session, useAuth: session }; });
let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { world?.unmount(); vi.restoreAllMocks(); });

it('is asked for at each press until it is here, and then answers that press', async () => {
  world = await mountWorld(FACTS);
  const face = (kind: string) => document.querySelector<HTMLButtonElement>(`.waka-feel-one[data-feel="${kind}"]`), felt = () => document.querySelector<HTMLButtonElement>('.waka-felt');
  const comes = (what: () => Element | null) => vi.waitFor(async () => { await world!.step(20); expect(what()).not.toBeNull(); }, { timeout: 10_000 });
  /* A press is not taken while the bubble is still turning, so it is made until it is. */
  const press = (kind: string, asked: number) => vi.waitFor(async () => { await world!.step(20); await act(async () => face(kind)!.click()); expect(LOADS.asked).toBe(asked); }, { timeout: 10_000, interval: 100 });
  await comes(() => face('moved')); LOADS.asked = 0;
  await press('moved', 1); expect(knows('oh')).toBe(false);
  await comes(felt); await act(async () => felt()!.click()); await comes(() => face('no'));
  /* The clock stands: how fast this machine loads the file is not what is asked. */
  LOADS.down = false; const plays = vi.spyOn(BodyPlayer.prototype, 'play'), now = performance.now(); vi.spyOn(performance, 'now').mockReturnValue(now);
  await press('no', 2);
  await vi.waitFor(() => { expect(knows('no')).toBe(true); expect(plays.mock.calls.filter(([kind]) => kind === 'no')).toHaveLength(2); }, { timeout: 10_000 });
}, 40_000);
