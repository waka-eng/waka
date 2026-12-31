// @vitest-environment jsdom
/**
 * WHAT THEY SAVED IN BETWEEN LANDS ON WAKA (founder, 2026-12-31: "how to make this experience of
 * viewing how my top of mind evolved more prettier"; `lib/it-landed`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing of ours. It stands in for the browser's layout and
 * its animations, which jsdom has neither of: where each part stands is given, and every animation asked for is written down. And
 * whether less motion is asked for. The page is a plain one with the parts the real one names.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { landed, stood } from '../src/lib/it-landed';

interface Asked { node: Element; frames: Keyframe[]; options: KeyframeAnimationOptions; cancelled: boolean }
let asked: Asked[] = [], still = false;
const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top } as DOMRect);
const put = (node: HTMLElement, at: DOMRect) => { node.getBoundingClientRect = () => at; Object.defineProperties(node, { offsetWidth: { value: at.width }, offsetHeight: { value: at.height } }); return node; };
const hadAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
beforeEach(() => {
  asked = []; still = false; vi.useFakeTimers(); window.innerWidth = 390;
  window.matchMedia = ((query: string) => ({ matches: still && query.includes('reduce'), addEventListener() {}, removeEventListener() {} })) as never;
  Element.prototype.animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) { const one = { node: this, frames, options, cancelled: false }; asked.push(one); return { cancel: () => { one.cancelled = true; } } as Animation; } as never;
});
afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); if (hadAnimate) Object.defineProperty(Element.prototype, 'animate', hadAnimate); else delete (Element.prototype as { animate?: unknown }).animate; });

const OLD = box(45, 100, 300, 64);
function page(falls: number) {
  document.body.innerHTML = `<main><div id="stage"><button data-part="before">Before</button><div data-part="bubble"><button data-part="words" data-thought="x">Now</button></div><ul>${'<li data-part="fell"><button data-ground-save="s">Saved</button></li>'.repeat(falls)}</ul></div><div id="waka"></div></main>`;
  const over = document.querySelector('main')!, stage = put(document.querySelector('#stage')!, box(0, 60, 390, 320)), waka = put(document.querySelector('#waka')!, box(135, 400, 120, 92));
  put(stage.querySelector('[data-part="before"]')!, OLD); put(stage.querySelector('[data-part="bubble"]')!, box(35, 280, 320, 100)); put(stage.querySelector('[data-part="words"]')!, box(35, 280, 320, 100));
  stage.querySelectorAll<HTMLElement>('[data-part="fell"]').forEach((node, index) => put(node, box(70 + index * 130, 180, 120, 96)));
  return { over, stage, waka, was: stood(stage, over) };
}
const inAir = () => asked.filter(one => one.node.hasAttribute('data-falls'));
const shift = (frame: Keyframe) => (/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(String(frame.transform)) ?? []).slice(1).map(Number) as [number, number];

it('falls onto WAKA, which feels each at that moment, and never over the words of the thought before', () => {
  const { over, stage, waka, was } = page(2), hit = vi.fn();
  landed(stage, over, waka, was, true, hit);
  expect(inAir()).toHaveLength(2);
  for (const [index, { frames }] of inAir().entries()) {
    const rest = { x: 70 + index * 130, y: 180 };
    for (const frame of frames) {
      const [x, y] = shift(frame), at = box(rest.x + x, rest.y + y, 120, 96);
      expect(at.top >= OLD.bottom - 12 || at.left >= OLD.right || at.right <= OLD.left, `over the old words at ${frame.offset}`).toBe(true);
    }
    const lowest = Math.max(...frames.map(frame => rest.y + shift(frame)[1] + 96));
    expect(lowest, 'it never reached its head').toBeGreaterThan(395); expect(lowest).toBeLessThan(430);
    expect(shift(frames.at(-1)!)).toEqual([0, 0]);
  }
  vi.advanceTimersByTime(470); expect(hit).not.toHaveBeenCalled();
  vi.advanceTimersByTime(40); expect(hit).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(400); expect(hit).toHaveBeenCalledTimes(2);
});

it('is short enough to press again and again', () => {
  for (const [falls, most] of [[0, 650], [1, 1000], [3, 1300]] as const) {
    asked = []; const { over, stage, waka, was } = page(falls); landed(stage, over, waka, was, true, vi.fn());
    expect(Math.max(...asked.map(one => Number(one.options.duration) + Number(one.options.delay))), `${falls} of them`).toBeLessThan(most);
  }
});

it('what is in the air is read by nobody and pressed by nobody, and a press ends all of it at once', () => {
  const { over, stage, waka, was } = page(1), hit = vi.fn(), stop = landed(stage, over, waka, was, true, hit);
  const copies = [...over.children].filter(node => node !== stage && node !== waka);
  expect(copies).toHaveLength(2);
  for (const copy of copies) { expect(copy.getAttribute('aria-hidden')).toBe('true'); expect(copy.hasAttribute('inert')).toBe(true); expect(copy.querySelector('[data-thought], [data-ground-save], [data-part]')).toBeNull(); }
  stop();
  expect([...over.children]).toEqual([stage, waka]);
  expect(asked.every(one => one.cancelled)).toBe(true);
  vi.advanceTimersByTime(3000); expect(hit, 'WAKA felt one that was taken away').not.toHaveBeenCalled();
});

it('nothing falls where nothing was saved, nor on the way back', () => {
  for (const [falls, onward] of [[0, true], [1, false]] as const) {
    asked = []; const { over, stage, waka, was } = page(falls), hit = vi.fn(); landed(stage, over, waka, was, onward, hit);
    vi.advanceTimersByTime(3000);
    expect(inAir()).toEqual([]); expect(hit).not.toHaveBeenCalled();
  }
});

it('with less motion asked for, things light where they stand and nothing travels', () => {
  still = true;
  const { over, stage, waka, was } = page(1), hit = vi.fn(); landed(stage, over, waka, was, true, hit);
  vi.advanceTimersByTime(3000);
  expect(asked.length).toBeGreaterThan(0); expect(hit).not.toHaveBeenCalled();
  for (const { frames } of asked) for (const frame of frames) expect(Object.keys(frame)).toEqual(['opacity']);
  expect([...over.children]).toEqual([stage, waka]);
});

it('a photo falls with its picture on it, though its own place has not opened it yet', () => {
  const { over, stage, waka } = page(1), li = stage.querySelector<HTMLElement>('[data-part="fell"]')!;
  li.dataset.picture = 'p1'; li.innerHTML = '<button><span class="waka-saved-photo">Photo</span></button>';
  over.insertAdjacentHTML('beforeend', '<div><span data-ahead="p1"><img src="data:,x"></span></div>');
  landed(stage, over, waka, stood(stage, over), true, vi.fn());
  expect(over.querySelector('[data-falls] .waka-saved-photo img')).toBeTruthy();
});

it('with WAKA beside its words it comes straight down on WAKA, and not across its face', () => {
  const { over, stage, was } = page(1), beside = put(document.createElement('div'), box(-300, 200, 120, 92));
  landed(stage, over, beside, was, true, vi.fn());
  const down = inAir()[0]!.frames.filter(frame => Number(frame.offset) * 700 <= 320).map(shift);
  for (const [, y] of down) expect(180 + y + 96, 'over its face').toBeLessThanOrEqual(200 + 30);
  expect(Math.max(...down.map(([x]) => x)) - Math.min(...down.map(([x]) => x)), 'it came from the side').toBeLessThanOrEqual(40);
});
