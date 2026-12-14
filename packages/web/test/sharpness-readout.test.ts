// @vitest-environment jsdom
/**
 * `?sharpness` shows what each canvas was drawn at, and nothing otherwise.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing imported. jsdom lays nothing
 * out, so the test sets each canvas's `clientWidth`/`clientHeight`, and sets
 * `devicePixelRatio` and the address itself.
 */
import { afterEach, expect, it } from 'vitest';

import { readSharpness, startSharpnessReadout } from '../src/lib/sharpness-readout';

afterEach(() => { document.body.innerHTML = ''; window.history.replaceState(null, '', '/'); });

function canvas(className: string, width: number, height: number, cssW: number, cssH: number) {
  const c = document.createElement('canvas');
  c.className = className; c.width = width; c.height = height;
  Object.defineProperty(c, 'clientWidth', { value: cssW });
  Object.defineProperty(c, 'clientHeight', { value: cssH });
  document.body.append(c);
}

it('says each shown canvas against its size on screen, and the screen scale', () => {
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 3 });
  canvas('jar-canvas', 402, 874, 402, 874);
  canvas('jar-creature', 792, 792, 264, 264);
  canvas('hidden', 10, 10, 0, 0);
  const lines = readSharpness(document);
  expect(lines[0]).toMatch(/^screen scale 3 /);
  expect(lines.slice(1)).toEqual(['jar-canvas: 402x874 for 402x874 = 1.00x', 'jar-creature: 792x792 for 264x264 = 3.00x']);
});

it('draws nothing unless the address asks', () => {
  startSharpnessReadout()();
  expect(document.querySelector('pre')).toBeNull();
  window.history.replaceState(null, '', '/?sharpness');
  const stop = startSharpnessReadout();
  expect(document.querySelector('pre')?.textContent).toMatch(/screen scale/);
  stop();
  expect(document.querySelector('pre')).toBeNull();
});
