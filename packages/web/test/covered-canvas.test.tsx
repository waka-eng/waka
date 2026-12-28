// @vitest-environment jsdom
/** WHAT THIS MOCKS: `lib/data` supplies owned memory, `lib/api` supplies
 * auxiliary reads, and `lib/auth-context` supplies the account.
 * `helpers/canvas-stub` and `helpers/render-home` replace
 * canvas/viewport/clock/randomness. Real Home and simulation run.
 * Counts measure scheduled frames and submitted draws, not GPU/battery time. */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, closeOverlay, dataMockFrom, pressDockRow, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import type { SimApi } from '../src/canvas/simulation';

const facts = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'A quiet morning', daysAgo: 1 }] }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(facts) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(facts) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); vi.useRealTimers(); vi.restoreAllMocks(); });

it.each(['Inspirations', 'Chats'])('parks the covered canvas on %s and resumes when Home returns', async label => {
  world = await mountWorld(facts);
  const context = world.container.querySelector<HTMLCanvasElement>('.jar-canvas')!.getContext('2d')!;
  const draw = vi.fn(context.clearRect);
  context.clearRect = draw;
  // Only the companion paints ellipses (eyes/glasses), on its own canvas.
  /* The body, eyes and glasses are drawn on the creature's own canvas
     (`canvas/creature-layer.ts`), right above the home canvas. */
  const creature = world.container.querySelector<HTMLCanvasElement>('.jar-creature')!.getContext('2d')!;
  const features = vi.fn(creature.ellipse);
  creature.ellipse = features;
  await world.step(120);
  expect(draw.mock.calls.length).toBe(120);
  expect(features).toHaveBeenCalled();
  /* Inspirations and Chats are the corner's Actions → Search / Past chats
     now (design E1), and Home is the list's labelled Back. */
  const tab = (name: string) => ({ click: () => name === 'Home' ? closeOverlay(world.container) : pressDockRow(world.container, name) });
  draw.mockClear(); features.mockClear();
  await tab(label).click();
  await world.step(120);
  expect(draw).toHaveBeenCalled(); // Clear the old creature before sleeping.
  expect(features).not.toHaveBeenCalled();
  draw.mockClear();
  const schedule = vi.spyOn(globalThis, 'requestAnimationFrame');
  await world.step(600);
  expect(draw.mock.calls.length).toBe(0);
  expect(schedule).not.toHaveBeenCalled();
  await tab('Home').click();
  await world.step(120);
  draw.mockClear();
  await world.step(120);
  expect(draw.mock.calls.length).toBe(120);
  expect(features).toHaveBeenCalled();
});

/* A SLOW PHONE (2026-12-28): the world's canvas is the whole screen at the
   screen's own sharpness, so what is painted on it is what a frame costs. */
it('left alone, draws half the frames, and a touch brings every frame back at once', async () => {
  world = await mountWorld(facts);
  const context = world.container.querySelector<HTMLCanvasElement>('.jar-canvas')!.getContext('2d')!;
  const draw = vi.fn(context.clearRect);
  context.clearRect = draw;
  await world.step(60 * 12);
  draw.mockClear();
  await world.step(600);
  expect(draw.mock.calls.length).toBeGreaterThan(240); // never frozen
  expect(draw.mock.calls.length).toBeLessThan(400); // a blink or a glance is still whole
  draw.mockClear();
  act(() => pointer(world.container.querySelector('.jar')!, 'pointerdown', 40, 60));
  await world.step(60);
  expect(draw.mock.calls.length).toBeGreaterThanOrEqual(59);
});

it('paints the glow on its own small canvas and lays the vignette once', async () => {
  world = await mountWorld(facts);
  const pen = (name: string) => world.container.querySelector<HTMLCanvasElement>(name)!.getContext('2d')!;
  const of = (name: string) => { const context = pen(name), spy = vi.fn(context.drawImage); context.drawImage = spy as never; return spy; };
  await world.step(30);
  const world2d = of('.jar-canvas'), glow = of('.jar-glow'), vignette = of('.jar-vignette');
  await world.step(60);
  expect(glow.mock.calls.length).toBe(4 * 60);
  expect(vignette).not.toHaveBeenCalled();
  /* what is left on the full-screen canvas is dust: nothing wider than a few dozen pixels */
  const widest = Math.max(...world2d.mock.calls.map(call => Number(call[3])));
  expect(world2d).toHaveBeenCalled(); expect(widest).toBeLessThan(60);
  const order = [...world.container.querySelectorAll('.jar-glow, .jar-canvas, .jar-vignette, .jar-creature')].map(node => node.className);
  expect(order).toEqual(['jar-glow', 'jar-canvas', 'jar-vignette', 'jar-creature']);
});

const simulation = () => (window as unknown as { wakaSim: () => SimApi }).wakaSim();

const pointer = (target: EventTarget, type: string, x: number, y: number) => {
  target.dispatchEvent(new window.PointerEvent(type, { bubbles: true, pointerId: 1,
    pointerType: 'mouse', clientX: x, clientY: y, buttons: type === 'pointerdown' ? 1 : 0 }));
};

it.each(['Inspirations', 'Chats'])('removes the avatar click target and hover cursor on %s', async label => {
  world = await mountWorld(facts);
  const root = world.container.querySelector<HTMLElement>('.jar')!;
  const spot = simulation().creatureAt()!;
  /* Inspirations and Chats are the corner's Actions → Search / Past chats
     now (design E1), and Home is the list's labelled Back. */
  const tab = (name: string) => ({ click: () => name === 'Home' ? closeOverlay(world.container) : pressDockRow(world.container, name) });
  await act(async () => { pointer(window, 'pointermove', spot.x, spot.y); pointer(window, 'pointermove', spot.x, spot.y); });
  expect(root.style.cursor).toBe('pointer');
  await tab(label).click();
  expect(root.style.cursor).toBe(''); // No pointer movement needed to clear it.
  expect(world.container.querySelector('.jar-char-press')).toBeNull();
  await world.step(120);
  const schedule = vi.spyOn(globalThis, 'requestAnimationFrame');
  await act(async () => {
    pointer(window, 'pointermove', spot.x, spot.y);
    pointer(window, 'pointermove', spot.x, spot.y);
    pointer(root, 'pointerdown', spot.x, spot.y);
    pointer(window, 'pointerup', spot.x, spot.y);
  });
  await world.step(120);
  expect(root.style.cursor).toBe('');
  expect(schedule).not.toHaveBeenCalled();
  await tab('Home').click();
  await world.step(120);
  expect(world.container.querySelector('.jar-char-press--lit')).toBeNull();
  const returned = simulation().creatureAt()!;
  await act(async () => {
    pointer(root, 'pointerdown', returned.x, returned.y);
    pointer(window, 'pointerup', returned.x, returned.y);
  });
  expect(world.container.querySelector('.jar-char-press--lit')).not.toBeNull();
});

it.each(['/?compose=1', '/chat/new', '/?open=principles'])(
  'does not expose the background avatar on a direct %s page', async path => {
    world = await mountWorld(facts, { initialEntries: [path] });
    expect(world.container.querySelector('.jar-char-press')).toBeNull();
    const root = world.container.querySelector<HTMLElement>('.jar')!, spot = simulation().creatureAt()!;
    await act(async () => { pointer(window, 'pointermove', spot.x, spot.y); pointer(window, 'pointermove', spot.x, spot.y); });
    expect(root.style.cursor).toBe('');
  },
);

it('finishes navigation under a covered page before parking, including a cold list link', async () => {
  world = await mountWorld(facts, { initialEntries: ['/?open=saves'] });
  const sim = simulation();
  await act(async () => sim.toGround());
  expect(sim.navigationState().moving).toBe(true);
  await world.step(180);
  expect(sim.navigationState().section).toBe('field');
  expect(sim.isResting()).toBe(true);
  expect(world.container.querySelector('.waka-page')).not.toBeNull();
  const schedule = vi.spyOn(globalThis, 'requestAnimationFrame');
  await world.step(600);
  expect(schedule).not.toHaveBeenCalled();
});

it('does not restart a hidden tab when new data wakes the simulation', async () => {
  world = await mountWorld(facts);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  await act(async () => document.dispatchEvent(new Event('visibilitychange')));
  const schedule = vi.spyOn(globalThis, 'requestAnimationFrame');
  await act(async () => simulation().reflectionChanged('kept', 1));
  await world.step(120);
  expect(schedule).not.toHaveBeenCalled();
  hidden.mockReturnValue(false);
  await act(async () => document.dispatchEvent(new Event('visibilitychange')));
  await world.step(120);
  expect(schedule).toHaveBeenCalled();
});

/* ═══ THE VEIL FIRST, THEN THE BODY (founder, 2026-11-30; review) ═══════════
   Opening save, the page's veil comes in over `VEIL_MS` while the world
   still draws its creature under it (dimmed with everything else); once the
   veil is in, the world draws a frame without the body and rests. */
it('keeps drawing the creature under save\'s veil until it is in, then sets it aside and parks', async () => {
  /* The duration is the stylesheet's (`--veil-ms`); jsdom loads none. */
  document.documentElement.style.setProperty('--veil-ms', '260ms');
  world = await mountWorld(facts);
  const context = world.container.querySelector<HTMLCanvasElement>('.jar-canvas')!.getContext('2d')!;
  /* The body, eyes and glasses are drawn on the creature's own canvas
     (`canvas/creature-layer.ts`), right above the home canvas. */
  const creature = world.container.querySelector<HTMLCanvasElement>('.jar-creature')!.getContext('2d')!;
  const features = vi.fn(creature.ellipse);
  creature.ellipse = features;
  await act(async () => pressDockRow(world.container, 'Save an inspiration')); await world.step(2);
  expect(world.container.querySelector('.jar-inspiration-composer'), 'save did not open').not.toBeNull();
  features.mockClear();
  await act(async () => simulation().wake()); await world.step(3);
  expect(features, 'the creature vanished before the veil was in').toHaveBeenCalled();
  await act(async () => { vi.advanceTimersByTime(200); }); await world.step(3);
  expect(world.container.querySelector('.jar-inspiration-composer')?.hasAttribute('data-veiled'), 'the hand-off came before the veil was in').toBe(false);
  /* (no animation API in jsdom: the veil's own duration) */
  await act(async () => { vi.advanceTimersByTime(120); });
  expect(world.container.querySelector('.jar-inspiration-composer')?.hasAttribute('data-veiled'), 'the page still waits on the veil').toBe(true);
  await world.step(3);
  features.mockClear();
  const schedule = vi.spyOn(globalThis, 'requestAnimationFrame');
  await world.step(600);
  expect(features, 'the creature is still drawn under the page').not.toHaveBeenCalled();
  expect(schedule, 'the world did not rest under the page').not.toHaveBeenCalled();
  document.documentElement.style.removeProperty('--veil-ms');
});

/* A leave (Escape) gives the world back at its start, as the page goes. */
it('brings the world\'s creature back when a page starts to leave, not after', async () => {
  world = await mountWorld(facts, { initialEntries: ['/chat/new'] });
  await world.step(3);
  const context = world.container.querySelector<HTMLCanvasElement>('.jar-canvas')!.getContext('2d')!;
  /* The body, eyes and glasses are drawn on the creature's own canvas
     (`canvas/creature-layer.ts`), right above the home canvas. */
  const creature = world.container.querySelector<HTMLCanvasElement>('.jar-creature')!.getContext('2d')!;
  const features = vi.fn(creature.ellipse);
  creature.ellipse = features;
  const page = world.container.querySelector<HTMLElement>('.waka-over--talk')!;
  await act(async () => { page.dispatchEvent(new CustomEvent('waka-page-leaving', { bubbles: true })); });
  await world.step(3);
  expect(features, 'the world kept its creature aside while the page left').toHaveBeenCalled();
});
