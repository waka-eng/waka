// @vitest-environment jsdom
/**
 * THEIR WORDS STAND LEVEL WITH WHAT WAKA SAYS, AND NEXT TO IT (founder, 2026-12-30: "못생겼고 헷갈림").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing global is replaced. jsdom has no layout, so the boxes the page is
 * measured by are given on the elements themselves, and `Range.prototype.getClientRects`, which it does not have,
 * answers with one line.
 */
import { afterEach, beforeEach, expect, it } from 'vitest';
import { holdAgain, holdOver, leavePair, standPair, standTheirs, standWord } from '../src/lib/theirs-in-place';

const box = (at: Element, left: number, top: number, width: number, height: number) => {
  Object.defineProperties(at, { offsetWidth: { configurable: true, value: width }, clientWidth: { configurable: true, value: width }, offsetHeight: { configurable: true, value: height } });
  at.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
};
let page: HTMLElement; const at = (name: string) => page.querySelector<HTMLElement>(name)!, held = (name: string) => page.style.getPropertyValue(name);
const made = HTMLElement.prototype, high = Object.getOwnPropertyDescriptor(made, 'offsetHeight')!;
beforeEach(() => {
  document.body.innerHTML = `<article><h2 class="waka-note-day"></h2><div class="waka-note-two"><div class="waka-note-seen"></div><div class="waka-note-said"><textarea class="waka-note-page"></textarea><div class="waka-became-says"><div class="jar-char-bubble-body"></div><div class="waka-became-waka"></div></div></div></div></article>`;
  page = document.querySelector('article')!;
  Object.defineProperty(made, 'offsetHeight', { configurable: true, get: () => 80 });
  Range.prototype.getClientRects = () => [{ width: 406 }] as unknown as DOMRectList;
  box(at('.waka-note-day'), 224, 100, 480, 15); box(at('.waka-note-page'), 224, 125, 480, 80); box(at('.waka-became-waka'), 740, 340, 440, 88); box(at('.jar-char-bubble-body'), 740, 200, 440, 120);
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
});
afterEach(() => { Object.defineProperty(made, 'offsetHeight', high); delete (Range.prototype as Partial<Range>).getClientRects; document.body.innerHTML = ''; });

it('the column is as wide as their lines, and their middle is level with the bubble', () => {
  standTheirs(page, at('.waka-note-page'), 'words', true);
  expect(held('--theirs-wide')).toBe('408px');
  /* The bubble's middle is 400 - 44 - 60 = 296; the words are 80 high, 25 under the day, and the day stands at 100. */
  expect(held('--theirs-top')).toBe('131px');
  expect(document.querySelectorAll('.waka-note-said > *'), 'what measured them was left on the page').toHaveLength(2);
});
it('with nothing to say they are level with WAKA itself, and a single letter still has a column', () => {
  Range.prototype.getClientRects = () => [{ width: 20 }] as unknown as DOMRectList;
  standTheirs(page, at('.waka-note-page'), 'a', false);
  expect(held('--theirs-top')).toBe('235px'); expect(held('--theirs-wide')).toBe('300px');
});
it('words higher than the window begin at its top', () => {
  Object.defineProperty(made, 'offsetHeight', { configurable: true, get: () => 900 });
  standTheirs(page, at('.waka-note-page'), 'words', true);
  expect(held('--theirs-top')).toBe('-76px');
});
it('beside a picture the two stay where they stood, for the close ones and for a press to write', () => {
  box(page, 0, 0, 1440, 800); box(at('.waka-note-two'), 0, 92, 1440, 616); box(at('.waka-note-seen'), 336, 108, 467, 584); box(at('.waka-became-says'), 868, 108, 236, 584); box(at('.waka-became-waka'), 868, 358, 236, 88);
  standPair(page); standWord(page);
  expect(['--pair-top', '--seen-top', '--says-high', '--pair-left', '--seen-wide', '--under-waka'].map(held)).toEqual(['92px', '16px', '584px', '336px', '467px', '246px']);
  leavePair(page); expect(page.getAttribute('style') ?? '').toBe('');
});
it('the close ones opened under WAKA push nothing up: what was free over it, and over the picture, is held until they close', () => {
  const part = at('.waka-became-says'), body = at('.jar-char-bubble-body'), seen = at('.waka-note-seen'), became = at('.waka-note-said');
  at('.waka-note-two').style.display = 'grid'; body.style.marginTop = '138px';
  box(at('.waka-note-two'), 0, 92, 1440, 616); box(seen, 336, 140, 467, 360);
  const css = document.head.appendChild(document.createElement('style')); css.textContent = '.waka-became-says { margin-top: 31px; }';
  holdOver(became, true);
  expect([part, body, seen].map(one => one.style.marginTop)).toEqual(['31px', '138px', '48px']); expect(seen.style.alignSelf).toBe('start');
  holdOver(became, false);
  expect([part, body, seen].map(one => one.style.marginTop)).toEqual(['', '', '']); expect(seen.style.alignSelf).toBe('');
  css.remove();
});
/* Found in review, 2026-12-31: with the close ones open the window was made wide, or one of them was opened and closed
   again, and the two were measured with the list among them: WAKA stood 100 to 170px off, and moved at every press. */
it('laid out again with the close ones open, all of it is measured with them shut', () => {
  const said = at('.waka-note-said'), says = at('.waka-became-says'), list = document.createElement('div');
  said.classList.add('waka-became'); list.className = 'waka-became-part'; said.append(list);
  box(at('.waka-note-two'), 0, 92, 1440, 616); box(at('.waka-note-seen'), 336, 140, 467, 504);
  Object.defineProperty(says, 'offsetHeight', { configurable: true, get: () => (list.style.display === 'none' ? 584 : 336) });
  says.style.marginTop = '99px';
  standPair(page);
  expect(page.style.getPropertyValue('--says-high'), 'measured with the list among them').toBe('584px');
  expect(list.style.display).toBe('');
  says.style.marginTop = '99px'; holdAgain(said);
  expect(says.style.marginTop, 'what was held for the window before is let go').not.toBe('99px');
  list.remove(); holdOver(said, false);
});
