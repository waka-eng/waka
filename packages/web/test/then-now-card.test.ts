/** ME THEN, ME NOW: where everything stands on the picture (`lib/then-now-card`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing of ours. A plain measure stands in for the canvas's
 * (every letter as wide as it is tall, which is wider than any real one). All words are invented.
 */
import { expect, it } from 'vitest';
import { blankFields, CLEAR, LEADING, thenNowPlaces, type ThenNowContent } from '../src/lib/then-now-card';

const measure = (text: string, size: number) => Array.from(text).length * size * 0.9;
const THEN = { label: '그때 나', text: '손님이 많은 가게보다 이름을 아는 가게를 하고 싶어요.' }, NOW = { label: '지금 나', text: '문 닫는 날이 있어서 오래 할 수 있는 거였어요.' };
const SHORT = { label: '그때 나', text: '조용해요.' }, SAID = { label: '지금 나', text: '말해요.' };
const SHAPES = ['portrait', 'square'] as const;
type Box = { x: number; y: number; w: number; h: number };
const over = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const cases: Array<[string, Omit<ThenNowContent, 'format' | 'save'> & { save?: { words: string; photo?: { width: number; height: number } } }]> = [
  ['two', { then: THEN, now: NOW }], ['very short', { then: SHORT, now: SAID }], ['only now', { then: null, now: NOW }], ['only then', { then: THEN, now: null }],
  ['with words of theirs', { then: THEN, now: NOW, save: { words: '엄마가 화요일마다 가게 문을 닫고 산에 갔던 게 기억난다. 그날은 전화도 받지 않았다.' } }],
  ['with a photo', { then: THEN, now: NOW, save: { words: '', photo: { width: 4, height: 3 } } }], ['one and a photo', { then: null, now: SAID, save: { words: '', photo: { width: 4, height: 3 } } }]];

for (const format of SHAPES) for (const [name, content] of cases) it(`keeps all of it clear of the app's own edges and off each other: ${name}, ${format}`, () => {
  const at = thenNowPlaces({ format, ...content }, measure), clear = CLEAR[format];
  const bodies = [at.small, at.large].flatMap(one => one ? [{ x: one.x - one.size * 0.55, y: one.y - one.size * 0.36, w: one.size * 1.1, h: one.size * 0.72 }] : []);
  const said = [at.then, at.now].flatMap(one => one ? [one] : []), card = at.save ? [at.save] : [];
  for (const box of [...said, ...bodies, ...card]) {
    expect(box.x).toBeGreaterThanOrEqual(clear.left - 1); expect(box.x + box.w).toBeLessThanOrEqual(clear.right + 1);
    expect(box.y).toBeGreaterThanOrEqual(clear.top - 30); expect(box.y + box.h).toBeLessThanOrEqual(clear.bottom);
  }
  for (const one of said) { expect(one.textY + one.lines.length * one.size * LEADING, 'words past their bubble').toBeLessThanOrEqual(one.h); for (const body of bodies) expect(over(one, body), 'a body over words').toBe(false); }
  if (said.length === 2) expect(over(said[0]!, said[1]!)).toBe(false);
  for (const box of card) for (const body of bodies) expect(over(box, body), 'their save over a body').toBe(false);
  /* The name is under WAKA, not in a corner of its own. */
  expect(at.mark.x).toBe(at.large.x); expect(at.mark.y).toBeGreaterThan(at.large.y + at.large.size * 0.36 + 20); expect(at.mark.y).toBeLessThanOrEqual(clear.bottom);
});

it('stands in the middle of what can be seen of a story, not at its top', () => {
  const at = thenNowPlaces({ format: 'portrait', then: THEN, now: NOW }, measure), clear = CLEAR.portrait;
  expect(Math.abs((at.then!.y - clear.top) - (clear.bottom - at.mark.y - 13))).toBeLessThan(4);
});
it('says the days only where it was given them, and no words that were not handed to it', () => {
  const at = thenNowPlaces({ format: 'portrait', then: THEN, now: NOW }, measure);
  expect([at.then, at.now].map(one => [one!.label, one!.lines.join(' ')])).toEqual([[THEN.label, THEN.text], [NOW.label, NOW.text]]);
});
it('never cuts a line of theirs: it gets smaller, then says that it is too long, or that there is nothing', () => {
  const long = { label: '지금 나', text: '모르겠다는 말을 먼저 하는 사람이 있어요. '.repeat(3).trim() };
  const at = thenNowPlaces({ format: 'portrait', then: THEN, now: long }, measure);
  expect(at.now!.lines.join(' ')).toBe(long.text);
  expect(() => thenNowPlaces({ format: 'square', then: long, now: { ...long, text: `${long.text} `.repeat(8) } }, measure)).toThrow(expect.objectContaining({ code: 'too_long' }));
  expect(() => thenNowPlaces({ format: 'square', then: { ...THEN, text: '  ' }, now: NOW }, measure)).toThrow(expect.objectContaining({ code: 'empty' }));
  expect(() => thenNowPlaces({ format: 'square', then: null, now: null }, measure)).toThrow(expect.objectContaining({ code: 'empty' }));
});
it('has a place to change each line even where nothing could be drawn', () => {
  const { then, now } = blankFields('square', true, true);
  expect(then!.edit.y + then!.edit.h).toBeLessThan(now!.edit.y);
  expect(Object.keys(blankFields('portrait', false, true))).toEqual(['now']);
});
it('has no length that is too long where a longer line goes in', () => {
  for (const format of ['portrait', 'square'] as const) for (const text of ['모르겠다는 말을 먼저 하는 사람이 있어요. ', 'You like it when somebody says they do not know. ']) {
    const fits = [...Array(9)].map((_, at) => { const line = text.repeat(9).slice(0, 20 + at * 15).trim(); try { thenNowPlaces({ format, then: { ...THEN, text: line }, now: { ...NOW, text: line } }, measure); return true; } catch { return false; } });
    expect(fits.slice(0, fits.lastIndexOf(true) + 1), `${format} ${text}`).not.toContain(false);
  }
});
