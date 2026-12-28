/** A save that is only a link is quoted by its title (2026-12-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The rule is a function of the
 * save's text and the title; the reads that use it are held by their own
 * database tests (`save-close`, `ground-saves`, `claims`, `principles`).
 */
import { expect, it } from 'vitest';
import { besideAddress, onlyAddress, quotedText } from './quoted-save.js';

const AT = 'https://example.test/a/b?c=1', TITLE = '  가마를\n지키는 밤 ';
it('quotes an address by the title it is known by', () => {
  expect(quotedText(AT, TITLE)).toBe('가마를 지키는 밤');
  expect(quotedText(` ${AT}\n`, TITLE)).toBe('가마를 지키는 밤');
  expect(quotedText('https://example.test/wiki/가마', TITLE)).toBe('가마를 지키는 밤');
});
it('is quoted by their words when there are any, and leaves an address with no title as it is', () => {
  for (const text of ['https://example.test좋다', '가마', '']) expect(quotedText(text, TITLE)).toBe(text);
  for (const title of [TITLE, null]) expect([quotedText(`${AT} 다시`, title), quotedText(`다시\n${AT}`, title), quotedText(`${AT} 🌊`, title)]).toEqual(['다시', '다시', '🌊']);
  for (const title of [null, undefined, '  ']) expect(quotedText(AT, title)).toBe(AT);
  expect([onlyAddress(AT), onlyAddress(`(${AT})`), onlyAddress('가마'), onlyAddress('')]).toEqual([true, true, false, false]);
});

/* 2026-12-28, seven months of use: WAKA's bubble said "…제일 좋았다 https://…". The same cases stand in both halves. */
it('quotes their words without the address pasted beside them', () => {
  const at = 'https://example.test/a/b?c=1';
  for (const [text, said] of [
    [`종이 넘기는 소리가 제일 좋았다\n${at}`, '종이 넘기는 소리가 제일 좋았다'], [`종이 넘기는 소리가 제일 좋았다 ${at}`, '종이 넘기는 소리가 제일 좋았다'],
    [`${at} 다시 읽기`, '다시 읽기'], [`${at}\n\n다시 읽기`, '다시 읽기'], [`첫 줄\n${at}\n끝 줄`, '첫 줄\n끝 줄'], [`A shop that never opens. (${at})`, 'A shop that never opens.'],
    [`두 개 ${at} https://other.test/x`, '두 개'], [`🌊 ${at}`, '🌊'], ['쉬는 법 www.example.test/rest', '쉬는 법'], [`길게 쓴 글 https://example.test/a…`, '길게 쓴 글'],
  ] as const) expect(besideAddress(text), text).toBe(said);
});
it('leaves an address that is what the sentence says, and never empties one', () => {
  const at = 'https://example.test/a';
  for (const text of [`제일 좋은 곳은 ${at}`, `나중에 읽을 것:\n${at}`, `Read this at ${at}`, `The best one is ${at}.`, `${at} 에서 봤다`, `${at}에서 봤다`, `${at} is the whole idea`,
    `어제 ${at} 읽고 잤다`, at, '주소가 없는 말', '', '  들여 쓴 말 ']) expect(besideAddress(text), text).toBe(text);
});
