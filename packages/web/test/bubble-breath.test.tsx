// @vitest-environment jsdom
/**
 * A TAP ON THE CREATURE: WHAT IT SAID DISSOLVES, THEN THE NEXT LINE WELLS UP
 * (design "WAKA dreamy pass", a; code review rounds 2 and 3).
 *
 * The sequence, on the real home: the press stills every bubble showing
 * (inert, `.jar--dissolving`) and takes a focused act's focus back to the
 * creature; after `DUR.dissolve` the next line is said under a breath
 * (`.jar--breath-*`), the bubbles are live again, and the breath comes off
 * once it has played. A press anywhere else during the dissolve drops the
 * line it was about to say.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`, `lib/api/principles` and
 * `lib/data` stand in for the server (one save, one principle: two lines to go between),
 * `lib/auth-context` signs a person in, and `helpers/render-home` with
 * `helpers/canvas-stub` mount the real home over a stubbed canvas, as every
 * home suite does. `Element.prototype.animate` is given to jsdom, which has
 * no animation engine, because the dissolve only waits where one exists.
 * Timers are faked so the dissolve and the breath can be stepped.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { wayOn } from './helpers/under-waka';
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, openSavesSheet, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { DUR } from '../src/lib/motion';

const FACTS = vi.hoisted(() => ({
  inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }],
  groups: [] as never[],
}));
const { HELD } = vi.hoisted(() => ({ HELD: { id: '44444444-4444-4444-8444-444444444444', statement: 'Choose what you can undo.', type: 'maxim', state: 'held',
  origin: 'minted', rank: 1, locked: false, heldSince: null, conflictsWithId: null, createdAt: '2026-10-01T00:00:00Z', citedSignals: [] } as never }));
vi.mock('../src/lib/api/principles', async original => ({
  ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [HELD], status: { phase: 'ready', eligible: false } })),
}));
vi.mock('../src/lib/data', async original => ({
  ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
}));
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchPrinciples: vi.fn(async () => [HELD]),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld;
const hadAnimate = 'animate' in Element.prototype;
beforeAll(() => {
  installCanvasStub(); setViewport(1280, 900);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!hadAnimate) (Element.prototype as unknown as { animate: () => void }).animate = () => undefined;
});
afterAll(() => { if (!hadAnimate) delete (Element.prototype as unknown as { animate?: unknown }).animate; });
beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); vi.useRealTimers(); });

const jar = () => world.container.querySelector<HTMLElement>('.jar')!;
const bubbles = () => [...world.container.querySelectorAll<HTMLElement>('.jar .jar-char-bubble')];
const press = () => world.container.querySelector<HTMLButtonElement>('.jar-char-press')!;
async function wait(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
async function arrive() { for (let turn = 0; turn < 20; turn += 1) { await world.step(10); await wait(200); } }

it('dissolves what is showing, then the next line wells up under a breath that comes off', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  expect(bubbles().length).toBeGreaterThan(0);
  const act0 = wayOn(world.container);
  act0?.focus();
  await act(async () => { press().click(); });
  expect(jar().classList.contains('jar--dissolving')).toBe(true);
  expect(bubbles().every(bubble => bubble.hasAttribute('inert'))).toBe(true);
  /* What it had to press stands under WAKA and not in the bubble (2026-12-30): the keyboard is never in what goes. */
  expect(act0!.closest('[inert]')).toBeNull(); expect(document.activeElement).toBe(act0);
  await wait(DUR.dissolve);
  expect(jar().classList.contains('jar--dissolving')).toBe(false);
  expect(/jar--breath-[ab]/.test(jar().className)).toBe(true);
  expect(bubbles().some(bubble => bubble.hasAttribute('inert'))).toBe(false);
  await wait(DUR.bridge + 200);
  expect(/jar--breath-[ab]/.test(jar().className)).toBe(false);
});

const said = () => world.container.querySelector('.jar-char-bubble:not(.jar-pick) .jar-char-bubble-reading')?.textContent?.trim() ?? null;
const litDot = () => [...world.container.querySelectorAll('.jar-char-line-go')].findIndex(dot => dot.getAttribute('aria-current') === 'true');

it('a tap with a bubble showing says the NEXT line once the dissolve is done, and the dots move', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  const before = said();
  const dot = litDot();
  expect(world.container.querySelectorAll('.jar-char-line-go').length, 'one line only: nothing to advance to').toBeGreaterThan(1);
  await act(async () => { press().click(); });
  /* still the old line while it dissolves */
  expect(said()).toBe(before);
  await wait(DUR.dissolve);
  expect(said()).not.toBe(before);
  expect(litDot()).toBe(dot + 1);
});

it('a second tap during the dissolve goes one further, on the same dissolve, with no pop back', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  const dot = litDot();
  const count = world.container.querySelectorAll('.jar-char-line-go').length;
  await act(async () => { press().click(); });
  await wait(DUR.dissolve / 2);
  await act(async () => { press().dispatchEvent(new Event('pointerdown', { bubbles: true })); press().click(); });
  expect(jar().classList.contains('jar--dissolving'), 'the creature is not a way out').toBe(true);
  await wait(DUR.dissolve / 2);
  expect(jar().classList.contains('jar--dissolving')).toBe(false);
  expect(litDot()).toBe((dot + 2) % count);
});

it('a press anywhere else during the dissolve drops the line, and the bubble stays as it was', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  const before = said();
  await act(async () => { press().click(); });
  expect(jar().classList.contains('jar--dissolving')).toBe(true);
  await act(async () => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
  expect(jar().classList.contains('jar--dissolving')).toBe(false);
  expect(bubbles().some(bubble => bubble.hasAttribute('inert'))).toBe(false);
  await wait(DUR.dissolve + 50);
  expect(/jar--breath-[ab]/.test(jar().className)).toBe(false);
  /* dropped, not said: the line on screen is the one that was there */
  expect(said()).toBe(before);
});

it('under reduced motion it still goes and comes, as a shorter soft fade', async () => {
  const reduced = vi.spyOn(window, 'matchMedia').mockImplementation(((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia);
  try {
    world = await mountWorld(FACTS);
    await arrive();
    const before = said();
    await act(async () => { press().click(); });
    expect(jar().classList.contains('jar--dissolving')).toBe(true);
    await wait(DUR.fade);
    expect(said()).not.toBe(before);
    expect(/jar--breath-[ab]/.test(jar().className)).toBe(true);
    await wait(DUR.fade + 200);
    expect(/jar--breath-[ab]/.test(jar().className)).toBe(false);
  } finally { reduced.mockRestore(); }
});

/* THE DAYS CARD (2026-11-30): it grows out of what opened it, once, and
   shrinks back into it on the way out; it leaves when that motion ENDS, and
   under reduced motion it only fades. jsdom has no Web Animations, so a
   recording stand-in plays the part and the test ends each motion itself. */
type Played = { node: Element; frames: Keyframe[]; finish: () => void };
function recordAnimations(): { played: Played[]; restore: () => void } {
  const played: Played[] = [];
  const proto = HTMLElement.prototype as unknown as { animate?: unknown; getAnimations?: unknown };
  const before = { animate: proto.animate, getAnimations: proto.getAnimations };
  proto.animate = function (this: Element, frames: Keyframe[]) {
    const listeners: Array<() => void> = [];
    const one = { node: this, frames, finish: () => listeners.forEach(go => go()) };
    played.push(one);
    return { addEventListener: (_: string, go: () => void) => listeners.push(go), cancel() {} } as unknown as Animation;
  };
  proto.getAnimations = () => [];
  return { played, restore: () => { proto.animate = before.animate; proto.getAnimations = before.getAnimations; } };
}
const card = () => world.container.querySelector<HTMLElement>('.waka-days-card');

it('the days card grows from the handle once, and leaves only when its shrink back ends', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  const motion = recordAnimations();
  try {
    await openSavesSheet(world.container);
    const grow = motion.played.filter(one => one.node === card() && one.frames.some(frame => 'transform' in frame));
    expect(grow, 'it did not grow out of the handle that opened it').toHaveLength(1);
    expect(String(grow[0]!.frames[0]!.transform)).toMatch(/^translate\(.*\) scale\(/);
    expect(String(grow[0]!.frames.at(-1)!.transform)).toBe('none');

    motion.played.length = 0;
    await act(async () => { world.container.querySelector<HTMLButtonElement>('.waka-days-card .waka-surface-back')!.click(); });
    expect(card()?.dataset.leaving, 'it vanished before moving back').toBe('1');
    const shrink = motion.played.find(one => one.node === card() && one.frames.some(frame => 'transform' in frame));
    expect(String(shrink?.frames.at(-1)?.transform), 'it did not go back into what opened it').toMatch(/^translate\(/);
    const fade = motion.played.find(one => one.node === card() && !one.frames.some(frame => 'transform' in frame))!;
    await act(async () => { fade.finish(); });
    expect(card()).toBeNull();
  } finally { motion.restore(); }
});

/* Under reduced motion the days are simply there and simply gone
   (founder, 2026-11-30): nothing moves or fades on the card. */
it('under reduced motion the days card is simply there, and simply gone', async () => {
  world = await mountWorld(FACTS);
  await arrive();
  const reduced = vi.spyOn(window, 'matchMedia').mockImplementation(((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia);
  const motion = recordAnimations();
  try {
    await openSavesSheet(world.container);
    expect(card(), 'the days did not open').not.toBeNull();
    expect(motion.played.some(one => one.node === card()), 'the card animated in under reduced motion').toBe(false);
    await act(async () => { world.container.querySelector<HTMLButtonElement>('.waka-days-card .waka-surface-back')!.click(); });
    expect(motion.played.some(one => one.node === card()), 'the card animated out under reduced motion').toBe(false);
    expect(card(), '"Back" under reduced motion did not close at once').toBeNull();
  } finally { motion.restore(); reduced.mockRestore(); }
});
