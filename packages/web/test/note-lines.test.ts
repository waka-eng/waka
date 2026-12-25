/**
 * Which lines a tap marks (task E2): the caret's line; a selection's lines,
 * not counting a line it only touches at its very start.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; pure functions. Mixed Korean
 * and English lines.
 */
import { expect, it } from 'vitest';

import { linesAt, litLines } from '../src/lib/note-lines';

const text = '첫 줄 first\n둘째 second\n셋째 third';

it('the caret marks its own line; a selection marks the lines it covers', () => {
  expect(linesAt(text, 0, 0)).toEqual({ lineStart: 0, lineEnd: 0 });
  expect(linesAt(text, text.indexOf('둘째') + 1, text.indexOf('둘째') + 1)).toEqual({ lineStart: 1, lineEnd: 1 });
  expect(linesAt(text, 2, text.indexOf('셋째') + 2)).toEqual({ lineStart: 0, lineEnd: 2 });
  expect(linesAt(text, 0, text.indexOf('둘째'))).toEqual({ lineStart: 0, lineEnd: 0 });
  expect(linesAt('', 0, 0)).toEqual({ lineStart: 0, lineEnd: 0 });
});

it('a saved line stays lit while the page is typed in, and goes out only when its own words change', () => {
  const page = '첫 줄 one\n둘째 줄 two\n셋째', marks = [{ lineStart: 1, lineEnd: 1 }];
  const lit = (now: string) => [...litLines(page, marks, now)];
  expect(lit(page)).toEqual([1]);
  expect(lit(`${page} 더 쓰는 중`)).toEqual([1]);
  expect(lit(`${page}\n넷째`)).toEqual([1]);
  expect(lit(`새 줄 above\n${page}`)).toEqual([2]);
  expect(lit('첫 줄 one\n둘째 줄 바뀜\n셋째')).toEqual([]);
  expect([...litLines('', [{ lineStart: 0, lineEnd: 0 }], '')]).toEqual([]);
});
