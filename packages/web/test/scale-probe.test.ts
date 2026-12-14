// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing imported. jsdom has no layout,
 * so the canvas's displayed width is set by hand (clientWidth is 0 there);
 * the probe itself is the shipped one.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { readScale, startScaleProbe } from '../src/lib/scale-probe';

afterEach(() => { document.body.innerHTML = ''; window.history.replaceState(null, '', '/'); });

it('prints each canvas at the scale it is really drawn, beside the screen ratio', () => {
  const c = document.createElement('canvas');
  c.className = 'jar-canvas';
  c.width = 402; c.height = 874;
  Object.defineProperty(c, 'clientWidth', { value: 402 });
  Object.defineProperty(c, 'clientHeight', { value: 874 });
  document.body.appendChild(c);
  expect(readScale()).toContain('jar-canvas: 402x874 for 402x874 = 1.00x');
});

it('does nothing unless the address asks for it, and leaves nothing behind', () => {
  vi.useFakeTimers();
  startScaleProbe()();
  expect(document.querySelector('pre')).toBeNull();
  window.history.replaceState(null, '', '/?scale-probe');
  const stop = startScaleProbe();
  expect(document.querySelector('pre')?.textContent).toMatch(/^ratio /);
  stop();
  expect(document.querySelector('pre')).toBeNull();
  vi.useRealTimers();
});
