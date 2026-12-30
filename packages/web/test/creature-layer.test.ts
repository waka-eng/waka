// @vitest-environment jsdom
/**
 * Home's creature draws on a canvas of its own, sized from the screen's ratio
 * every time it draws — Principles' rule, kept every frame (founder,
 * 2026-12-14: "look at how the character is rendered in the principles page
 * and do that same exact code ... in the home page as well").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing imported. jsdom has no 2D context, so
 * `getContext` is stood in by a recorder of the calls the layer makes, and
 * `devicePixelRatio` is set by the test, because a web view changing its
 * ratio under a page is what a desktop browser cannot be made to do.
 * `creatureLayer` and `renderScale` are the shipped ones.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { creatureLayer } from '../src/canvas/creature-layer';

const transforms: number[][] = [];
beforeEach(() => {
  transforms.length = 0;
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1 });
  (HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ({
    setTransform: (...m: number[]) => transforms.push(m),
    clearRect: () => {},
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  });
});
afterEach(() => { document.body.innerHTML = ''; });

function home() {
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  return canvas;
}

it('sits right after the home canvas and goes away with it', () => {
  const canvas = home();
  const layer = creatureLayer(canvas);
  expect(canvas.nextElementSibling?.className).toBe('jar-creature');
  layer.dispose();
  expect(document.querySelector('.jar-creature')).toBeNull();
});

it('follows the screen\'s ratio on the next frame, with no event to tell it', () => {
  const layer = creatureLayer(home());
  layer.begin(200, 400, 100, 0, 0);
  const node = document.querySelector('.jar-creature') as HTMLCanvasElement;
  /* a web view not yet shown reports 1, and gets 1 */
  expect(node.width).toBe(240);
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 3 });
  layer.begin(200, 400, 100, 0, 0);
  expect(node.width).toBe(240 * 3);
  expect(node.style.width).toBe('240px');
});

it('lies on whole device pixels and draws world coordinates where they were', () => {
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 3 });
  const layer = creatureLayer(home());
  layer.begin(200.2, 400.1, 100, 10, 50);
  const node = document.querySelector('.jar-creature') as HTMLCanvasElement;
  const [, left, top] = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(node.style.transform)!.map(Number);
  expect(Math.abs(left! * 3 - Math.round(left! * 3))).toBeLessThan(1e-9);
  expect(Math.abs(top! * 3 - Math.round(top! * 3))).toBeLessThan(1e-9);
  /* a world point at the body's centre lands at the body's centre on screen */
  const [a, , , d, e, f] = transforms.at(-1)!;
  const worldX = 200.2 + 10, worldY = 400.1 + 50;
  expect((a! * worldX + e!) / 3 + left!).toBeCloseTo(200.2, 6);
  expect((d! * worldY + f!) / 3 + top!).toBeCloseTo(400.1, 6);
});

it('is hidden when the body is not drawn', () => {
  const layer = creatureLayer(home());
  layer.begin(200, 400, 100, 0, 0);
  const node = document.querySelector('.jar-creature') as HTMLCanvasElement;
  expect(node.style.visibility).toBe('visible');
  layer.idle();
  expect(node.style.visibility).toBe('hidden');
});

it('is what the home loop draws the body, eyes and glasses on, and the loop asks the screen every frame', () => {
  const loop = readFileSync(join(__dirname, '../src/canvas/simulation.ts'), 'utf8');
  expect(loop).toMatch(/const pen = creatureLayer\.begin\(/);
  expect(loop).toMatch(/if \(renderScale\(view\.w, view\.h\) !== view\.dpr\) measure\(\);/);
  expect(loop).toMatch(/if \(!drewBody\) creatureLayer\.idle\(\);/);
});

it('is as large as the body is stretched, a whole body at a time', () => {
  const layer = creatureLayer(home());
  const node = document.querySelector('.jar-creature') as HTMLCanvasElement;
  layer.begin(200, 400, 100, 0, 0, 1.15); expect(node.width).toBe(240);
  layer.begin(200, 400, 100, 0, 0, 4.2); expect(node.width).toBe(600);
  layer.begin(200, 400, 100, 0, 0, 4.4); expect(node.width, 'a new backing store on every frame of the way').toBe(600);
  layer.begin(200, 400, 100, 0, 0); expect(node.width).toBe(240);
  /* on a phone's screen: coarse on the way, sharp once it is there */
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 3 });
  layer.begin(200, 400, 100, 0, 0, 4.2, true); expect(node.width).toBe(750);
  layer.begin(200, 400, 100, 0, 0, 4.2); expect(node.width).toBe(1800);
  layer.begin(200, 400, 100, 0, 0, 1.2, true); expect(node.width, 'an ordinary move is as sharp as it was').toBe(720);
});
