/**
 * WHICH WORDS OF A SAVE MAY BE LIT (founder law: light is the only meaning
 * channel; ruling of 2026-12-27: pressing home's sentence opens the saves it
 * stands on "with the words the two saves share lit").
 *
 * A lit word is a claim, so the rule is strict: a span the server sent is lit
 * only when `shown.slice(start, end) === text`.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure functions over strings.
 */
import { expect, it } from 'vitest';
import { anyLit, litParts } from '../src/lib/lit-words';

const KO = '여섯 시 이후에는 아무도 나를 찾지 않는 저녁을 갖고 싶다';
it('cuts the shown words into lit and unlit runs that join back to exactly the shown words', () => {
  const parts = litParts(KO, [{ start: 23, end: 25, text: '저녁' }]);
  expect(parts).toEqual([{ text: '여섯 시 이후에는 아무도 나를 찾지 않는 ', lit: false }, { text: '저녁', lit: true }, { text: '을 갖고 싶다', lit: false }]);
  expect(parts.map(part => part.text).join('')).toBe(KO);
  const two = litParts('The baker starts the ovens early', [{ start: 21, end: 26, text: 'ovens' }, { start: 4, end: 9, text: 'baker' }]);
  expect(two.filter(part => part.lit).map(part => part.text)).toEqual(['baker', 'ovens']);
  expect(two.map(part => part.text).join('')).toBe('The baker starts the ovens early');
});
it('lights a span only if the shown words hold exactly that text at exactly that place', () => {
  /* the string shown is not the one the spans index (a first line, an edit since) */
  expect(litParts('저녁을 갖고 싶다', [{ start: 23, end: 25, text: '저녁' }])).toEqual([{ text: '저녁을 갖고 싶다', lit: false }]);
  /* the right place, other words: never a near one */
  expect(anyLit('I want mornings where nobody needs me', [{ start: 7, end: 15, text: 'evenings' }])).toBe(false);
  /* case is part of the text */
  expect(anyLit('Evenings are mine', [{ start: 0, end: 8, text: 'evenings' }])).toBe(false);
  /* out of range, empty, backwards, not whole numbers */
  for (const span of [{ start: -1, end: 3, text: 'I w' }, { start: 3, end: 3, text: '' }, { start: 9, end: 4, text: '' }, { start: 0.5, end: 2, text: 'I' }, { start: 0, end: 999, text: 'I want' }])
    expect(anyLit('I want evenings', [span]), JSON.stringify(span)).toBe(false);
  /* one good span among bad ones is still lit, alone */
  expect(litParts('I want evenings', [{ start: 0, end: 6, text: 'I wish' }, { start: 7, end: 15, text: 'evenings' }]).filter(part => part.lit)).toEqual([{ text: 'evenings', lit: true }]);
});
it('never lights the same words twice, and says nothing is lit when nothing is', () => {
  const parts = litParts('answered at 2am', [{ start: 0, end: 8, text: 'answered' }, { start: 4, end: 11, text: 'ered at' }]);
  expect(parts.filter(part => part.lit).map(part => part.text)).toEqual(['answered']);
  expect(parts.map(part => part.text).join('')).toBe('answered at 2am');
  expect(litParts('plain', undefined)).toEqual([{ text: 'plain', lit: false }]);
  expect(litParts('plain', [])).toEqual([{ text: 'plain', lit: false }]);
  expect(litParts('', null)).toEqual([{ text: '', lit: false }]);
  expect(anyLit('plain', null)).toBe(false);
});
