/**
 * Which lines a tap marks (task E2): the caret's line; a selection's lines,
 * not counting a line it only touches at its very start.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; pure functions. Mixed Korean
 * and English lines.
 */
import { expect, it } from 'vitest';

import { isMarked, linesAt } from '../src/lib/note-lines';

const text = '첫 줄 first\n둘째 second\n셋째 third';

it('the caret marks its own line; a selection marks the lines it covers', () => {
  expect(linesAt(text, 0, 0)).toEqual({ lineStart: 0, lineEnd: 0 });
  expect(linesAt(text, text.indexOf('둘째') + 1, text.indexOf('둘째') + 1)).toEqual({ lineStart: 1, lineEnd: 1 });
  expect(linesAt(text, 2, text.indexOf('셋째') + 2)).toEqual({ lineStart: 0, lineEnd: 2 });
  expect(linesAt(text, 0, text.indexOf('둘째'))).toEqual({ lineStart: 0, lineEnd: 0 });
  expect(linesAt('', 0, 0)).toEqual({ lineStart: 0, lineEnd: 0 });
});

it('a line is marked when a mark covers it', () => {
  expect(isMarked([{ lineStart: 1, lineEnd: 2 }], 2)).toBe(true);
  expect(isMarked([{ lineStart: 1, lineEnd: 2 }], 0)).toBe(false);
});
