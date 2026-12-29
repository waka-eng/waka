// @vitest-environment jsdom
/** WHAT HOME BAKES BEFORE IT CAN SHOW ANYTHING (a slow phone, 2026-12-28).
 * Every sprite is dithered by reading its pixels back, which on a slow phone
 * was half a second of an opening home. Most of what was read back was never
 * drawn: two clouds for a sky that is gone, and two bodies dimmer than the
 * creature ever is. Counted in pixels, never on a clock.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The canvas alone (`helpers/canvas-stub`),
 * because jsdom has none; the bakes are the real ones. */
import { expect, it, vi } from 'vitest';
import { installCanvasStub } from './helpers/canvas-stub';
import { bakeBeing, buildPalette } from '../src/canvas/palette';
import { BODY_FLOOR, BODY_PX, BODY_TIERS } from '../src/character/raster';
import { OWNER_BEING } from '../src/character/body';

it('reads back only what home draws: two bodies, the glow’s four layers, and the vignette', () => {
  installCanvasStub();
  const pen = document.createElement('canvas').getContext('2d')!;
  const read: number[] = [];
  const real = HTMLCanvasElement.prototype.getContext;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, ...args: unknown[]) {
    const context = (real as (...all: unknown[]) => CanvasRenderingContext2D).apply(this, args);
    return new Proxy(context, { get: (target, key) => key === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => { read.push(w); return { data: new Uint8ClampedArray(4), width: w, height: h }; } : Reflect.get(target, key), set: (target, key, value) => Reflect.set(target, key, value) });
  } as never);
  const pal = buildPalette(document.body, 3, pen);
  const body = BODY_PX * 3;
  expect([...read].sort((a, b) => a - b)).toEqual([495, 495, 495, 495, body, body, 768]);
  /* every tier the creature can be at is a body of its own light, and none is missing */
  expect(pal.body).toHaveLength(BODY_TIERS);
  const quietest = Math.round(BODY_FLOOR * (BODY_TIERS - 1));
  expect(new Set(pal.body.slice(quietest)).size).toBe(BODY_TIERS - quietest);
  /* another being is its bodies and nothing else: the glow is the world's */
  read.length = 0;
  bakeBeing(pal, 'agent:1', OWNER_BEING, true, true);
  expect(read).toEqual([body, body]);
});
