/** A save that is only a link is quoted by its title (2026-12-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The rule is a function of the
 * save's text and the title; the reads that use it are held by their own
 * database tests (`save-close`, `ground-saves`, `claims`, `principles`).
 */
import { expect, it } from 'vitest';
import { onlyAddress, quotedText } from './quoted-save.js';

const AT = 'https://example.test/a/b?c=1', TITLE = '  가마를\n지키는 밤 ';
it('quotes an address by the title it is known by', () => {
  expect(quotedText(AT, TITLE)).toBe('가마를 지키는 밤');
  expect(quotedText(` ${AT}\n`, TITLE)).toBe('가마를 지키는 밤');
  expect(quotedText('https://example.test/wiki/가마', TITLE)).toBe('가마를 지키는 밤');
});
it('leaves their words, and an address with no title, as they are', () => {
  for (const text of [`${AT} 다시`, `다시 ${AT}`, 'https://example.test좋다', `${AT} 🌊`, '가마', '']) expect(quotedText(text, TITLE)).toBe(text);
  for (const title of [null, undefined, '  ']) expect(quotedText(AT, title)).toBe(AT);
  expect([onlyAddress(AT), onlyAddress(`(${AT})`), onlyAddress('가마'), onlyAddress('')]).toEqual([true, true, false, false]);
});
