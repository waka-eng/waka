// @vitest-environment jsdom
/**
 * THE VISUAL VIEWPORT IS READ ONCE IT SETTLES (code review, 2026-11-08).
 *
 * A raw `visualViewport` resize listener called the world's `measure`
 * directly, so a pinch re-read the zoom and re-baked every sprite on each
 * frame of the gesture, bypassing the 160ms settle. Height (iOS toolbars,
 * the keyboard) and zoom now share one settled listener.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing imported. jsdom has no
 * visual viewport, so the test stands one up (an EventTarget whose `scale`
 * and `height` it sets) and drives the timers; `onViewportSettle` is the
 * shipped one. The ratio tests also stand up `matchMedia` (jsdom has none)
 * as one query per call that the test can fire, and set `devicePixelRatio`,
 * because a web view changing its ratio under a page is the thing a desktop
 * browser cannot be made to do.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { onViewportSettle } from '../src/canvas/scale';

let viewport: EventTarget & { scale: number; height: number };
beforeEach(() => {
  vi.useFakeTimers();
  viewport = Object.assign(new EventTarget(), { scale: 1, height: 800 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
});
afterEach(() => { vi.useRealTimers(); Reflect.deleteProperty(window, 'visualViewport'); });
const resize = () => viewport.dispatchEvent(new Event('resize'));

it('re-measures once a pinch settles, never during it', () => {
  const measure = vi.fn();
  const off = onViewportSettle(measure);
  for (const scale of [1.1, 1.3, 1.6, 2]) { viewport.scale = scale; resize(); vi.advanceTimersByTime(50); }
  expect(measure, 'the world re-measured mid-pinch').not.toHaveBeenCalled();
  vi.advanceTimersByTime(200);
  expect(measure).toHaveBeenCalledTimes(1);
  off();
});

it('re-measures when only the visible height changes — the iPhone toolbar', () => {
  const measure = vi.fn();
  onViewportSettle(measure);
  viewport.height = 700; resize(); vi.advanceTimersByTime(200);
  expect(measure).toHaveBeenCalledTimes(1);
  resize(); vi.advanceTimersByTime(200);
  expect(measure, 'a resize that changed nothing re-measured').toHaveBeenCalledTimes(1);
});

it('leaves no raw viewport listener in the world that skips the settle', () => {
  const simulation = readFileSync(join('src', 'canvas', 'simulation.ts'), 'utf8');
  expect(simulation).not.toMatch(/visualViewport[\s\S]{0,80}addEventListener\("resize", measure\)/);
  expect(simulation).toContain('onViewportSettle(measure)');
});

/* Code review, 2026-11-08: a second helper (onZoomChange) repeated this one
   minus height. One helper, with height as an option. */
it('ignores a height change when asked to watch the zoom alone, and is the only viewport listener', () => {
  const measure = vi.fn();
  onViewportSettle(measure, { height: false });
  viewport.height = 600; resize(); vi.advanceTimersByTime(200);
  expect(measure, 'a zoom-only listener re-measured for height').not.toHaveBeenCalled();
  viewport.scale = 2; resize(); vi.advanceTimersByTime(200);
  expect(measure).toHaveBeenCalledTimes(1);
  const scale = readFileSync(join('src', 'canvas', 'scale.ts'), 'utf8');
  expect(scale.match(/addEventListener\("resize"/g), 'two viewport listeners again').toHaveLength(1);
  expect(scale).not.toContain('export function onZoomChange');
});

/* FOUNDER'S iPHONE, 2026-12-10: home's world was drawn at one sample per CSS
   pixel and magnified 3x, because a web view reported a ratio of 1 before it
   was shown and nothing re-measured when it became 3. */
function standUpRatio(start: number) {
  const queries: { media: string; target: EventTarget }[] = [];
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, writable: true, value: start });
  vi.stubGlobal('matchMedia', (media: string) => {
    const target = new EventTarget();
    queries.push({ media, target });
    return Object.assign(target, { media, matches: true });
  });
  return queries;
}
afterEach(() => { vi.unstubAllGlobals(); Reflect.deleteProperty(window, 'devicePixelRatio'); });

it('re-measures when the screen ratio changes under a page at rest, and keeps listening at the new one', () => {
  const queries = standUpRatio(1);
  const measure = vi.fn();
  const off = onViewportSettle(measure, { height: false });
  expect(queries.at(-1)?.media).toBe('(resolution: 1dppx)');
  (window as { devicePixelRatio: number }).devicePixelRatio = 3;
  queries.at(-1)!.target.dispatchEvent(new Event('change'));
  vi.advanceTimersByTime(200);
  expect(measure, 'the ratio went 1 -> 3 and nothing re-measured').toHaveBeenCalledTimes(1);
  expect(queries.at(-1)?.media, 'the query was not written again for the new ratio').toBe('(resolution: 3dppx)');
  (window as { devicePixelRatio: number }).devicePixelRatio = 2;
  queries.at(-1)!.target.dispatchEvent(new Event('change'));
  vi.advanceTimersByTime(200);
  expect(measure).toHaveBeenCalledTimes(2);
  off();
});

it('asks the ratio again when the page is shown, and does nothing when it has not moved', () => {
  standUpRatio(1);
  const measure = vi.fn();
  onViewportSettle(measure);
  document.dispatchEvent(new Event('visibilitychange'));
  vi.advanceTimersByTime(200);
  expect(measure, 'being shown with nothing changed re-measured').not.toHaveBeenCalled();
  (window as { devicePixelRatio: number }).devicePixelRatio = 3;
  window.dispatchEvent(new Event('pageshow'));
  vi.advanceTimersByTime(200);
  expect(measure, 'shown at a new ratio and not re-measured').toHaveBeenCalledTimes(1);
});

it('draws the re-measured world at rest rather than leaving the stretched picture', () => {
  const simulation = readFileSync(join('src', 'canvas', 'simulation.ts'), 'utf8');
  const measure = simulation.slice(simulation.indexOf('function measure()'));
  expect(measure.slice(0, measure.indexOf('DPR changed')), 'measure no longer draws the new size').toContain('repaint();');
  const sky = readFileSync(join('src', 'components', 'TimelessSky.tsx'), 'utf8');
  expect(sky, 'the sky does not hear a ratio change').toContain('onViewportSettle(');
});

/* FOUNDER'S iPHONE, 2026-12-14, with the query and the page-shown asks
   shipped: "why character in home still blurry when its fine in principles".
   The web view moved its ratio and fired neither, so the ratio is also read
   on a clock — and the film over the world follows the palette it came from. */
it('notices a ratio that moved with no event at all, once, and not while hidden', () => {
  standUpRatio(1);
  const measure = vi.fn();
  const off = onViewportSettle(measure, { height: false });
  vi.advanceTimersByTime(3000);
  expect(measure, 'nothing moved and the clock re-measured').not.toHaveBeenCalled();
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  (window as { devicePixelRatio: number }).devicePixelRatio = 3;
  vi.advanceTimersByTime(3000);
  expect(measure, 'a hidden page re-measured').not.toHaveBeenCalled();
  Reflect.deleteProperty(document, 'hidden');
  vi.advanceTimersByTime(3000);
  expect(measure, 'the ratio went 1 -> 3 silently and nothing re-measured').toHaveBeenCalledTimes(1);
  off();
  (window as { devicePixelRatio: number }).devicePixelRatio = 2;
  vi.advanceTimersByTime(3000);
  expect(measure, 'the clock outlived its unsubscribe').toHaveBeenCalledTimes(1);
});

it('lays the film again when the world re-bakes its palette at a new ratio', () => {
  const home = readFileSync(join('src', 'pages', 'Home.tsx'), 'utf8');
  const effect = home.slice(home.indexOf('const layFilm = (grainUrl: string | null) => {'));
  const body = effect.slice(0, effect.indexOf('}, []);'));
  expect(body, 'the film is laid once and never follows the palette').toMatch(/onViewportSettle\([\s\S]*layFilm\(paletteRef\.current/);
  expect(body, 'the settle listener is never removed').toMatch(/return \(\) => \{ off\(\);/);
  /* The first film comes when the first bake does, after the words (2026-12-29). */
  expect(home, 'the first bake lays no film').toMatch(/paletteRef\.current = step\.value;\s*filmRef\.current\(step\.value\.grainUrl\);/);
  expect(body, 'the first bake has no film to lay').toContain('filmRef.current = layFilm;');
});

/* Same phone, same day: the creature sat behind the Save pill, placed for a
   screen taller than the one shown. A size no event reported is read on the
   clock too, for the world (which watches height), not for a lone creature. */
it('notices a viewport size that moved with no event, for the world only', () => {
  const world = vi.fn();
  const lone = vi.fn();
  const offWorld = onViewportSettle(world);
  const offLone = onViewportSettle(lone, { height: false });
  vi.advanceTimersByTime(3000);
  expect(world, 'nothing moved and the clock re-measured').not.toHaveBeenCalled();
  const was = window.innerHeight;
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: was - 300 });
  vi.advanceTimersByTime(3000);
  expect(world, 'the window shrank silently and the world never re-measured').toHaveBeenCalledTimes(1);
  expect(lone, 'a zoom-only listener re-measured for size').not.toHaveBeenCalled();
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: was });
  offWorld(); offLone();
});
