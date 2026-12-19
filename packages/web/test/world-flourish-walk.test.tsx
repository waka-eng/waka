// @vitest-environment jsdom
/**
 * THE WALK INTO PRINCIPLES STARTS FROM THE BODY, MID-MOVE INCLUDED.
 *
 * A tap on Home plays a move (`FlourishPlayer`); Home reads `creatureAt()`
 * for where the crossing creature starts. Read during a move, it must be
 * where the body is drawn, or the walk begins with a jump; read at rest, it
 * is where it always was.
 *
 * WHAT THIS MOCKS: `lib/data` supplies owned memory, `lib/api` supplies
 * auxiliary reads, and `lib/auth-context` supplies the account.
 * `helpers/canvas-stub` and `helpers/render-home` replace
 * canvas/viewport/clock/randomness. Real Home and simulation run.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import type { SimApi } from '../src/canvas/simulation';
import { FLOURISH_MS, FLOURISH_SETTLE_MS } from '../src/character/flourish';

const facts = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'A quiet morning', daysAgo: 1 }] }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(facts) }));
/* One principle held: the walk right exists only once there is one (2026-12-19). */
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(facts),
  fetchPrinciples: async () => [{ id: 'principle-one', statement: 'Leave room for thought.', type: 'maxim', state: 'held', origin: 'declared', rank: 0, locked: true, heldSince: null, conflictsWithId: null, createdAt: '2026-10-03T12:00:00Z', citedSignals: [] }] }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); vi.useRealTimers(); vi.restoreAllMocks(); });

const simulation = () => (window as unknown as { wakaSim: () => SimApi }).wakaSim();

it('reads where the body is drawn during a move, and where it rests after', async () => {
  world = await mountWorld(facts);
  await world.step(120);
  const rest = simulation().creatureAt()!;
  /* A hop, by chance's say: the first move of a fresh player */
  vi.spyOn(Math, 'random').mockReturnValue(0);
  simulation().flourish();
  await world.step(Math.round((FLOURISH_MS.hop * 0.4) / 16.7));
  const mid = simulation().creatureAt()!;
  expect(Math.abs(mid.x - rest.x)).toBeLessThan(6);
  /* a hop at 40% is most of its height (0.26 of the body) up */
  expect(mid.y).toBeLessThan(rest.y - rest.size * 0.15);
  await world.step(Math.ceil(FLOURISH_MS.hop / 16.7) + 2);
  const after = simulation().creatureAt()!;
  expect(Math.abs(after.y - rest.y)).toBeLessThan(2);
  expect(Math.abs(after.x - rest.x)).toBeLessThan(6);
});

it('lands a tap\'s move before the walk into Principles, and the walk home targets where it rests', async () => {
  world = await mountWorld(facts);
  await world.step(120);
  const rest = simulation().creatureAt()!;
  vi.spyOn(Math, 'random').mockReturnValue(0);
  simulation().flourish();
  await world.step(Math.round((FLOURISH_MS.hop * 0.4) / 16.7));
  /* mid-leap, the walk home's target is still where the body stands at rest */
  const resting = simulation().creatureAt({ resting: true })!;
  expect(Math.abs(resting.y - rest.y)).toBeLessThan(2);
  expect(simulation().creatureAt()!.y).toBeLessThan(rest.y - rest.size * 0.15);
  /* → from Now: the page does not open on a body in the air */
  await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); });
  expect(world.container.querySelector('.waka-page--timeless')).toBeNull();
  await world.step(Math.ceil(FLOURISH_SETTLE_MS / 16.7) + 2);
  expect(world.container.querySelector('.waka-page--timeless')).not.toBeNull();
});

it('tells a landing once: the frame it lands on clears the backstop, and so does teardown', async () => {
  world = await mountWorld(facts);
  await world.step(60);
  simulation().flourish();
  await world.step(6);
  const landed = vi.fn();
  simulation().settleMoves(landed);
  expect(landed).not.toHaveBeenCalled();
  await world.step(Math.ceil(FLOURISH_SETTLE_MS / 16.7) + 2);
  expect(landed).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(FLOURISH_SETTLE_MS * 4);
  expect(landed).toHaveBeenCalledTimes(1);

  simulation().flourish();
  await world.step(6);
  const torn = vi.fn();
  simulation().settleMoves(torn);
  world.unmount();
  await Promise.resolve();
  expect(torn).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(FLOURISH_SETTLE_MS * 4);
  expect(torn).toHaveBeenCalledTimes(1);
});

it('settles at once when nothing is moving', async () => {
  world = await mountWorld(facts);
  await world.step(60);
  const done = vi.fn();
  simulation().settleMoves(done);
  expect(done).toHaveBeenCalledTimes(1);
});
