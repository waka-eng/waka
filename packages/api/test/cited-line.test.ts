/**
 * WHAT AN ANSWER USED, IN ONE LINE (founder's laptop, 2026-12-30: the row read "- … - … - …").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It is words in and words out; every one is invented.
 */
import { expect, it } from 'vitest';
import { citedLine } from '../src/lib/cited-line.js';

it('a saved list is known by its first line, without its mark', () => {
  expect(citedLine('- 아침에 창문 열기\n- 하루에 한 줄\n- 휴대폰은 멀리')).toBe('아침에 창문 열기');
  expect(citedLine('\n1. Open the window\n2) Write a line')).toBe('Open the window');
  expect(citedLine('- [ ] 화분에 물 주기\n- [x] 편지 쓰기')).toBe('화분에 물 주기');
  expect(citedLine('아침에 하는 것\n• 창문\n• 커피')).toBe('아침에 하는 것');
});
it('anything else is as it was, on one line', () => {
  expect(citedLine('우리 골목 빵집은\n새벽에 불을 켠다')).toBe('우리 골목 빵집은 새벽에 불을 켠다');
  expect(citedLine('-5도인데 창문을 열었다')).toBe('-5도인데 창문을 열었다');
  expect(citedLine('2026. 봄에 쓴 것')).toBe('2026. 봄에 쓴 것');
});
