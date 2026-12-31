/**
 * Which lines a tap marks (task E2): the caret's line; a selection's lines,
 * not counting a line it only touches at its very start.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; pure functions. Mixed Korean
 * and English lines.
 */
import { expect, it } from 'vitest';

import { linesAt, linesToSave, litLines } from '../src/lib/note-lines';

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
  expect([...litLines('같은 말\n', [{ lineStart: 0, lineEnd: 0 }], '같은 말\n같은 말\n')], 'written again, it is not saved yet').toEqual([0]);
  expect([...litLines('', [{ lineStart: 0, lineEnd: 0 }], '')]).toEqual([]);
});

it('on an empty line it is the last line they wrote, and the moment only where nothing new is written', () => {
  const take = (page: string, line: number, had: number[] = []) => { const { words, lineStart, lineEnd } = linesToSave(page, { lineStart: line, lineEnd: line }, new Set(had)); return words ? page.split('\n').slice(lineStart, lineEnd + 1).join('|') : null; };
  expect(take('옆자리 one\n', 1)).toBe('옆자리 one');
  expect(take('첫 줄\n둘째 two\n\n  \n\n', 5)).toBe('둘째 two');
  expect(take('첫 줄\n\n셋째', 1), 'the caret in the middle: the line above it').toBe('첫 줄');
  expect(take('\n\n첫 줄\n둘째\n', 0), 'nothing above it').toBe('둘째');
  expect(take('첫 줄\n둘째', 0), 'on a line with words it is that line').toBe('첫 줄');
  /* Saved already: what is above it is older than that press. */
  expect(take('첫 줄\n둘째\n', 2, [1])).toBeNull();
  expect(take('첫 줄\n둘째\n셋째\n', 3, [1])).toBe('셋째');
  for (const page of ['', '\n\n', '   ']) expect(take(page, 0)).toBeNull();
  /* A list's next mark, or a break, is nothing written yet. */
  for (const begun of ['- ', '•', '---', '## ', '2. ']) { expect(take(`들은 말\n${begun}`, 1), begun).toBe('들은 말'); expect(take(begun, 0), begun).toBeNull(); }
  for (const page of ['🔥', '?!', '3', '- 셋']) expect(take(page, 0)).toBe(page);
});
