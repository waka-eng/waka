// @vitest-environment jsdom
/**
 * WHAT IS SAVED GOES TO WAKA (2026-12-29): the person's own words, or their
 * picture, travel into WAKA, and only then does it say it has them.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): browser APIs only. jsdom lays nothing
 * out and animates nothing, so `getBoundingClientRect` states where the note
 * stands, `Element.prototype.animate` records the path and is finished by
 * hand, `requestAnimationFrame` runs a frame when asked, `performance.now` is
 * the clock, and `matchMedia` answers for reduced motion.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GIVE_MS, giveToWaka } from '../src/lib/give-to-waka';

let frames: FrameRequestCallback[] = [], clock = 0, still = false, arrive: () => void = () => {};
let paths: Keyframe[][] = [];
const animate = vi.fn();
const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
const frame = (ms = 16) => { clock += ms; const due = frames; frames = []; for (const run of due) run(clock); };
const copy = () => document.querySelector<HTMLElement>('.waka-given');
const settled = () => new Promise(done => setTimeout(done, 0));
const WAKA = { x: 195, y: 300, size: 100 };

beforeEach(() => {
  frames = []; clock = 0; still = false; paths = [];
  document.body.innerHTML = '<div class="jar"></div><section><img alt=""><textarea></textarea></section>';
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: still && query.includes('reduced-motion'), addEventListener: () => {}, removeEventListener: () => {} }));
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  animate.mockReset().mockImplementation((path: Keyframe[]) => { paths.push(path);
    return { finished: new Promise<void>(done => { arrive = done; }), effect: { setKeyframes: (next: Keyframe[]) => paths.push(next) } }; });
  (Element.prototype as { animate: unknown }).animate = animate;
  vi.spyOn(HTMLTextAreaElement.prototype, 'getBoundingClientRect').mockReturnValue(box(20, 80, 350, 480));
  vi.spyOn(HTMLImageElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLImageElement) { return this.src ? box(20, 80, 200, 260) : box(0, 0, 0, 0); });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (Element.prototype as { animate?: unknown }).animate; document.body.innerHTML = ''; });

const home = () => document.querySelector<HTMLElement>('.jar')!;
const note = () => document.querySelector('section')!;
const write = (words: string) => { document.querySelector('textarea')!.value = words; };

it('carries the words into WAKA, one of them and never two, and says it has them only when they are there', async () => {
  write('The bakery sign looks better unlit');
  const taken = vi.fn();
  expect(giveToWaka(note(), () => WAKA, home(), taken), 'WAKA is not told where to look').not.toBeNull();
  expect(copy()!.textContent).toBe('The bakery sign looks better unlit');
  expect(copy()!.getAttribute('aria-hidden'), 'a screen reader hears the words twice').toBe('true');
  expect(document.querySelector('textarea')!.style.visibility, 'the words are on the screen twice').toBe('hidden');
  expect(home().hasAttribute('data-given'), 'WAKA may speak before it has them').toBe(true);
  frame();
  expect(animate.mock.calls[0]![1]).toMatchObject({ duration: GIVE_MS });
  expect(GIVE_MS).toBeLessThan(1000);
  for (const step of paths[0]!) expect(Object.keys(step).filter(key => !['transform', 'opacity', 'offset'].includes(key)), 'something other than the compositor moves it').toEqual([]);
  expect(taken).not.toHaveBeenCalled();
  arrive(); await settled();
  expect(taken).toHaveBeenCalledTimes(1);
  expect(copy()).toBeNull(); expect(home().hasAttribute('data-given')).toBe(false);
  expect(document.querySelector('textarea')!.style.visibility).toBe('');
  frame(); expect(frames, 'it still costs a frame at rest').toEqual([]);
});

it('carries the picture where there is one', () => {
  document.querySelector('img')!.src = 'blob:shot'; write('and a line');
  giveToWaka(note(), () => WAKA, home(), vi.fn());
  expect(copy()!.tagName).toBe('IMG'); expect((copy() as HTMLImageElement).src).toBe('blob:shot');
});

/* 2026-12-29: at the size it had on the page it stood over WAKA for a third of the way. */
it('never carries a picture taller than a quarter of the screen, from the middle of where it was', () => {
  document.querySelector('img')!.src = 'blob:shot';
  giveToWaka(note(), () => WAKA, home(), vi.fn());
  const px = (name: 'left' | 'top' | 'width' | 'height') => parseFloat(copy()!.style[name]), tall = window.innerHeight * 0.25;
  expect(px('height')).toBeCloseTo(tall); expect(px('width') / px('height')).toBeCloseTo(200 / 260);
  expect([px('left') + px('width') / 2, px('top') + px('height') / 2]).toEqual([120, 210]);
});

it('goes where WAKA is now: the keyboard going down moves it on the way', () => {
  write('words'); let at = WAKA;
  giveToWaka(note(), () => at, home(), vi.fn()); frame(); frame();
  expect(paths, 'an unmoved WAKA was aimed at twice').toHaveLength(1);
  at = { ...WAKA, y: 360 }; frame();
  expect(paths).toHaveLength(2); expect(paths[1]!.at(-1)!.transform).not.toBe(paths[0]!.at(-1)!.transform);
});

it('waits for a WAKA that stands out of sight, and not for long', () => {
  write('words'); const taken = vi.fn();
  giveToWaka(note(), () => ({ ...WAKA, y: -1170 }), home(), taken); frame();
  expect(animate, 'the words flew off the screen').not.toHaveBeenCalled(); expect(taken).not.toHaveBeenCalled();
  frame(400);
  expect(taken).toHaveBeenCalledTimes(1); expect(copy()).toBeNull(); expect(home().hasAttribute('data-given')).toBe(false);
});

it.each([['less motion is asked for', () => { still = true; write('words'); }], ['there is nothing on the page to carry', () => write('  ')]])('has it at once when %s', (_when, set) => {
  set(); const taken = vi.fn();
  expect(giveToWaka(note(), () => WAKA, home(), taken)).toBeNull();
  expect(taken).toHaveBeenCalledTimes(1); expect(copy()).toBeNull(); expect(home().hasAttribute('data-given')).toBe(false);
});

it('is never in the way of a press, and WAKA’s bubble waits for it', () => {
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/material.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css.split('.waka-given {')[1]!.split('}')[0]).toMatch(/pointer-events: none;/);
  expect(css).toMatch(/\.jar\[data-given\]\[data-given\] \.jar-char-bubble > \.jar-char-bubble-body,[^{]*\{ animation-play-state: paused; \}/);
});
