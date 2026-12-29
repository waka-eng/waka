// @vitest-environment jsdom
/** THE LINE BEFORE THE CREATURE'S LIGHT IS BAKED (2026-12-29). On a slow phone
 * the person's one line waited behind every sprite of home. Home now bakes
 * nothing until its line is in the page, one bake a frame after that, and a
 * line that is slow to answer does not keep the creature away. Counted in
 * reads of pixels, never on a clock.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `lib/data` (one save, and a reading the
 * test answers when it likes), `lib/api` for home's side requests and
 * `lib/auth-context` for who is here; `helpers/render-home` and
 * `helpers/canvas-stub` stand in for time and the canvas. The bakes
 * (`canvas/palette`), home and its loop are the real ones. */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import type { TopOfMind } from '../src/lib/data';
const facts = { inspirations: [{ id: 'one', text: 'A short pause before the applause', daysAgo: 0 }], groups: [] };
const LINE = 'Two seconds of quiet say more than the clapping does.';
const reading = vi.hoisted(() => ({ answer: null as null | ((tom: unknown) => void), saves: null as null | Promise<void> }));
vi.mock('../src/lib/api', async (real) => ({ ...await real<typeof import('../src/lib/api')>(), ...apiMockFrom(facts) }));
vi.mock('../src/lib/auth-context', async (real) => ({ ...await real<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => ({ status: 'authenticated', account: { id: 'owner', email: 'owner@example.test' }, profile: { id: VIEWER_ID, name: 'Owner', type: 'human' }, profiles: [] }) }));
vi.mock('../src/lib/data', async (real) => ({ ...await real<typeof import('../src/lib/data')>(), ...dataMockFrom(facts),
  loadInspirations: async () => { await reading.saves; return dataMockFrom(facts).loadInspirations(); },
  loadTopOfMind: () => new Promise((answer) => { reading.answer = answer; }) }));
const tom = { id: 't', version: 1, reason: 'x', createdMs: 1, profileId: VIEWER_ID, supportChanged: false, lineReports: false,
  entries: [{ id: 'e', body: LINE, createdMs: 1, pinned: true, dismissed: false, citedSignals: [] }] } as unknown as TopOfMind;

let world: MountedWorld, baked: number[] = [], perFrame: number[] = [];
const line = () => world?.container.querySelector('.jar-char-bubble')?.textContent?.includes(LINE) ?? false;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); baked = []; perFrame = [];
  const real = HTMLCanvasElement.prototype.getContext;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, ...args: unknown[]) {
    const pen = (real as (...all: unknown[]) => CanvasRenderingContext2D).apply(this, args), inHome = document.querySelector('.jar-canvas') !== null;
    return new Proxy(pen, { get: (target, key) => key === 'getImageData' && inHome ? (_x: number, _y: number, w: number, h: number) => { baked.push(w); return { data: new Uint8ClampedArray(4), width: w, height: h }; } : Reflect.get(target, key), set: (target, key, value) => Reflect.set(target, key, value) });
  } as never);
});
afterEach(async () => { await world?.unmount(); vi.restoreAllMocks(); vi.useRealTimers(); });

/** What the vignette's one bake reads: it is the last of home's own. */
const LAST = 256;
it('nothing is baked for home until its line stands, then no frame bakes all of it', async () => {
  world = await mountWorld(facts);
  expect(baked, 'home baked before its line was here').not.toContain(LAST);
  baked = [];
  await act(async () => reading.answer!(tom)); expect(line()).toBe(true); expect(baked).toEqual([]);
  for (let frame = 0; frame < 12; frame++) { const before = baked.length; await world.step(1); perFrame.push(baked.length - before); }
  expect(baked).toContain(LAST); expect(Math.max(...perFrame)).toBeLessThanOrEqual(2);
});
it('a line that does not answer keeps the creature away for a moment and no longer', async () => {
  world = await mountWorld(facts); expect(baked).not.toContain(LAST);
  await act(async () => { vi.advanceTimersByTime(400); }); await world.step(12);
  expect(line()).toBe(false); expect(baked).toContain(LAST);
});
it('nothing is baked under the loading screen, even when the line answered first', async () => {
  let open!: () => void; reading.saves = new Promise((yes) => { open = yes; });
  world = await mountWorld(facts); await act(async () => reading.answer!(tom)); await world.step(12); expect(baked).not.toContain(LAST);
  reading.saves = null; await act(async () => open()); await world.step(12); expect(line()).toBe(true); expect(baked).toContain(LAST);
});
it('it is baked once, however often what is read comes back', async () => {
  world = await mountWorld(facts); await act(async () => reading.answer!(tom)); await world.step(12);
  baked = []; await act(async () => { vi.advanceTimersByTime(2_000); }); await world.step(12); expect(baked.filter((w) => w === LAST)).toEqual([]);
});
it('a screen that finds its real ratio while the light is baking is baked again at that one', async () => {
  const was = window.devicePixelRatio; Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1 });
  try {
    world = await mountWorld(facts); await act(async () => reading.answer!(tom)); await world.step(4); expect(baked).not.toContain(LAST);
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
    await world.step(20);
    expect(baked.filter((w) => w === LAST || w === LAST * 2).at(-1), 'it stands soft: baked at the ratio the page mounted with').toBe(LAST * 2);
  } finally { Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: was }); }
});
