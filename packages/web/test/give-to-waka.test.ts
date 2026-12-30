// @vitest-environment jsdom
/**
 * WAKA TAKES WHAT THEY GIVE IT (2026-12-30): the person's own words, their
 * picture or their link travel to WAKA's hands, and it says it has them only
 * once it does. Any press ends it at once, with nothing lost or left behind.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): browser APIs only. jsdom lays nothing
 * out and animates nothing, so `getBoundingClientRect` states where the note
 * stands, `Element.prototype.animate` records the path and is finished by
 * hand, `requestAnimationFrame` runs a frame when asked, `performance.now` and
 * vitest's timers are the clock, and `matchMedia` answers for reduced motion. WAKA is `take`, told what it is
 * handed; `give` is the same call with it already named.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { catchTimes } from '../src/character/answers';
import { giveToWaka, layHeap, smallPaper } from '../src/lib/give-to-waka';

let frames: FrameRequestCallback[] = [], clock = 0, still = false, arrive: () => void = () => {};
let paths: Keyframe[][] = [];
const animate = vi.fn();
const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
const frame = (ms = 16) => { clock += ms; const due = frames; frames = []; for (const run of due) run(clock); };
const copy = () => document.querySelector<HTMLElement>('.waka-given');
const settled = () => vi.advanceTimersByTimeAsync(0);
const take = vi.fn();
const give = (says: () => void = vi.fn(), at: () => { x: number; y: number; size: number } | null = () => WAKA) => giveToWaka(note(), { at, take }, home(), says);
const WAKA = { x: 195, y: 300, size: 100 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); localStorage.clear(); take.mockReset();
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
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (Element.prototype as { animate?: unknown }).animate; document.body.innerHTML = ''; });

const home = () => document.querySelector<HTMLElement>('.jar')!;
const note = () => document.querySelector('section')!;
const write = (words: string) => { document.querySelector('textarea')!.value = words; };

it('carries the words to WAKA, one of them and never two, and says it has them only when it has', async () => {
  write('The bakery sign looks better unlit');
  const says = vi.fn(), { caught, says: after } = catchTimes(false, false);
  give(says);
  expect(copy()!.textContent).toBe('The bakery sign looks better unlit');
  expect(copy()!.getAttribute('aria-hidden'), 'a screen reader hears the words twice').toBe('true');
  expect(document.querySelector('textarea')!.style.visibility, 'the words are on the screen twice').toBe('hidden');
  expect(home().hasAttribute('data-given'), 'WAKA may speak before it has them').toBe(true);
  frame();
  expect(animate.mock.calls.map(call => call[1].duration)).toEqual([caught, caught, caught]);
  for (const step of paths.flat()) expect(Object.keys(step).filter(key => !['transform', 'opacity', 'offset'].includes(key)), 'something other than the compositor moves it').toEqual([]);
  /* it is reaching up already, or there is nothing there to catch it */
  expect(take).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), { picture: false, short: false, quiet: false });
  arrive(); await settled();
  expect(copy(), 'two of it: in its hands and over them').toBeNull();
  expect(document.querySelector('textarea')!.style.visibility).toBe('');
  expect(says).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(after);
  expect(says).toHaveBeenCalledTimes(1); expect(home().hasAttribute('data-given')).toBe(false);
  frame(); expect(frames, 'it still costs a frame at rest').toEqual([]);
});

it('takes words of pain slowly into its hands, the same way however many it has caught', () => {
  localStorage.setItem('waka:catches', '3'); write('I miss her so much today');
  giveToWaka(note(), { at: () => WAKA, take, quiet: true }, home(), vi.fn()); frame();
  expect(take).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), { picture: false, short: false, quiet: true });
  expect(animate.mock.calls[0]![1].duration, 'it is hurried').toBeGreaterThan(catchTimes(false, false).caught);
});

it('carries the picture where there is one, and a link that stands alone', () => {
  document.querySelector('img')!.src = 'blob:shot'; write('and a line');
  give(); frame();
  expect(copy()!.querySelector('img')!.src).toBe('blob:shot'); expect(take.mock.calls[0]![1].picture).toBe(true);
  copy()!.remove(); document.querySelector('img')!.remove(); write('');
  const link = document.createElement('a'); link.className = 'waka-compose-link-face'; link.textContent = 'bakery.test'; link.getBoundingClientRect = () => box(20, 80, 350, 60); note().append(link);
  give(); expect(copy()!.textContent).toBe('bakery.test');
});

it('is whole the first three times, and about a second after', () => {
  for (let i = 0; i < 4; i += 1) { write('words'); give(); frame(); copy()!.remove(); }
  expect(take.mock.calls.map(call => call[1].short)).toEqual([false, false, false, true]);
  expect(catchTimes(true, true).ends).toBeLessThan(1000);
});

it.each(['pointerdown', 'keydown'])('is over at the next %s, and WAKA says it at once', async kind => {
  write('words'); const says = vi.fn();
  give(says); frame();
  window.dispatchEvent(new Event(kind));
  expect(copy()).toBeNull(); expect(home().hasAttribute('data-given')).toBe(false); expect(says).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000); expect(says).toHaveBeenCalledTimes(1);
});

it('holds out a paper of what was not saved, with or without its words', () => {
  for (const words of ['Not saved yet', '']) expect(Number(smallPaper(words).dataset.wide)).toBeGreaterThan(0.3);
});

/* 2026-12-29: at the size it had on the page it stood over WAKA for a third of the way. */
it('never carries a picture taller than a quarter of the screen, from the middle of where it was', () => {
  document.querySelector('img')!.src = 'blob:shot';
  give();
  const px = (name: 'left' | 'top' | 'width' | 'height') => parseFloat(copy()!.style[name]), tall = window.innerHeight * 0.25;
  expect(px('height')).toBeCloseTo(tall); expect(px('width') / px('height')).toBeCloseTo(200 / 260);
  expect([px('left') + px('width') / 2, px('top') + px('height') / 2]).toEqual([120, 210]);
});

it('goes where WAKA is now: the keyboard going down moves it on the way', () => {
  write('words'); let at = WAKA;
  give(vi.fn(), () => at); frame(); frame();
  expect(paths, 'an unmoved WAKA was aimed at twice').toHaveLength(3);
  at = { ...WAKA, y: 360 }; frame();
  expect(paths).toHaveLength(4); expect(paths[3]!.at(-1)!.transform).not.toBe(paths[2]!.at(-1)!.transform); expect(take).toHaveBeenCalledTimes(1);
});

it('waits for a WAKA that stands out of sight, and not for long', () => {
  write('words'); const taken = vi.fn();
  give(taken, () => ({ ...WAKA, y: -1170 })); frame();
  expect(animate, 'the words flew off the screen').not.toHaveBeenCalled(); expect(taken).not.toHaveBeenCalled();
  frame(400);
  expect(taken).toHaveBeenCalledTimes(1); expect(copy()).toBeNull(); expect(home().hasAttribute('data-given')).toBe(false);
});

it.each([['less motion is asked for', () => { still = true; write('words'); }], ['there is nothing on the page to carry', () => write('  ')]])('has it at once when %s', (_when, set) => {
  set(); const taken = vi.fn();
  give(taken);
  expect(taken).toHaveBeenCalledTimes(1); expect(copy()).toBeNull(); expect(home().hasAttribute('data-given')).toBe(false);
});

it('is never in the way of a press, and WAKA’s bubble waits for it', () => {
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/material.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css.split('.waka-given {')[1]!.split('}')[0]).toMatch(/pointer-events: none;/);
  expect(css).toMatch(/\.jar\[data-given\]\[data-given\] \.jar-char-bubble > \.jar-char-bubble-body,[^{]*\{ animation-play-state: paused; \}/);
});

/* ═══ A HEAP LET GO OVER HOME, PIECE BY PIECE ═══ */
const lying = () => [...document.querySelectorAll<HTMLElement>('.waka-heap > span')];
const pick = (n: number) => Array.from({ length: n }, (_, i) => new File(['x'], `page ${i}.pdf`, { type: 'application/pdf' }));
const lay = (files: File[], at = { x: 700, y: 200 }) => layHeap(files, at, { at: () => WAKA, take });

it('lays every piece down, and WAKA takes one only once it is saved, in its turn', async () => {
  const files = pick(7), heap = lay(files), first = vi.fn(), second = vi.fn();
  expect(lying()).toHaveLength(7);
  expect(home().hasAttribute('data-heap'), 'the bubble stands where things are caught').toBe(true);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(take, 'it ate what is not saved').not.toHaveBeenCalled();
  heap.take(files[3]!, first); heap.take(files[0]!, second);
  await vi.advanceTimersByTimeAsync(0);
  expect(take, 'two at once').toHaveBeenCalledTimes(1);
  expect(first, 'it is counted before WAKA has it').not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(catchTimes(false, true).taken);
  expect(first).toHaveBeenCalledTimes(1); expect(second).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(take).toHaveBeenCalledTimes(2); expect(second).toHaveBeenCalledTimes(1);
});

it('leaves what was not saved lying until the end, and loses no saved one when home is left', async () => {
  const files = pick(7), heap = lay(files), saved = vi.fn();
  files.slice(0, 3).forEach(file => heap.take(file, saved));
  heap.clear();
  expect(saved, 'a saved piece was never told of').toHaveBeenCalledTimes(3);
  expect(document.querySelector('.waka-heap')).toBeNull(); expect(home().hasAttribute('data-heap')).toBe(false);
  await vi.advanceTimersByTimeAsync(5_000); expect(saved).toHaveBeenCalledTimes(3);
  const other = lay(files); other.clear();
  expect(lying(), 'it went without being seen to stay behind').toHaveLength(7); expect(take).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1_000); expect(document.querySelector('.waka-heap')).toBeNull();
});

it('lies beside WAKA when let go on it, inside the window, and moves nothing for less motion', async () => {
  const at = () => parseFloat(document.querySelector<HTMLElement>('.waka-heap')!.style.left);
  let heap = lay(pick(7), { x: WAKA.x + 5, y: WAKA.y }); expect(at() - WAKA.x).toBeGreaterThan(100); heap.clear(); await vi.advanceTimersByTimeAsync(1_000);
  heap = lay(pick(7), { x: 9_000, y: 9_000 }); expect(at()).toBeLessThan(window.innerWidth); heap.clear(); await vi.advanceTimersByTimeAsync(1_000);
  still = true; const files = pick(7), saved = vi.fn(); heap = lay(files); animate.mockClear();
  heap.take(files[0]!, saved); await vi.advanceTimersByTimeAsync(0);
  expect(saved).toHaveBeenCalledTimes(1); expect(lying()).toHaveLength(6); expect(animate).not.toHaveBeenCalled(); expect(take).not.toHaveBeenCalled();
});
