/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 *
 * Nothing. `sidesOf` and `sameChoice` are pure: sentences in, a number out.
 * The sentences are written here, in Korean and English.
 */
import { expect, it } from 'vitest';

import { sameChoice, sidesOf } from './principle-sides.js';

const one = () => 1;
const side = (statement: string, over: string | null) => sidesOf(statement, over)!;

it('the same choice in the same words is above zero, and the opposite choice in the same words is below', () => {
  const farmer = side('Trust the farmer’s own yield numbers over the middleman’s price', 'the middleman’s price');
  const again = side('A farmer’s own forecast before the middleman’s offer', 'the middleman’s offer');
  const middleman = side('Trust the middleman’s price over the farmer’s own yield numbers', 'the farmer’s own yield numbers');
  expect(sameChoice(farmer, again, one)).toBeGreaterThan(0);
  expect(sameChoice(farmer, middleman, one)).toBeLessThan(0);
  expect(sameChoice(middleman, farmer, one)).toBe(sameChoice(farmer, middleman, one));
});

it('reads Korean with its particles off', () => {
  const a = side('중간상이 부르는 값보다 농민이 직접 잰 수확량을 믿는다', '중간상이 부르는 값');
  const b = side('중간상의 제안보다 농민의 예측이 먼저다', '중간상의 제안');
  const opposite = side('농민이 직접 잰 수확량보다 중간상이 부르는 값을 믿는다', '농민이 직접 잰 수확량');
  expect(sameChoice(a, b, one)).toBeGreaterThan(0);
  expect(sameChoice(a, opposite, one)).toBeLessThan(0);
});

it('a principle with no passed-over side is compared with nobody: nothing is guessed', () => {
  expect(sidesOf('Trust the farmer’s numbers over the middleman’s price', null)).toBeNull();
  expect(sidesOf('Trust the farmer’s numbers', '   ')).toBeNull();
  /* a passed-over side that is the whole sentence leaves nothing chosen */
  expect(sidesOf('small tools', 'small tools')).toBeNull();
});

it('a word everybody holds counts for nothing, and unrelated choices say nothing', () => {
  const a = side('Small tools over big platforms', 'big platforms');
  const b = side('Small teams over big companies', 'big companies');
  expect(sameChoice(a, b, () => 0)).toBe(0);
  expect(sameChoice(a, side('Sleep after the night shift over one more overtime hour', 'one more overtime hour'), one)).toBe(0);
});
