/**
 * A PLACE, SOMETHING SAID, A WANT: how often the rules are wrong.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Plain rules over invented lines
 * labelled by hand (`report-phrases.labels.ts` says which sets the rules were
 * mended against, and which not).
 */
import { describe, expect, it } from 'vitest';
import { FIRST_KINDS, FIRST_WANTS, LAST_KINDS, LAST_WANTS, PEOPLE_KINDS, PEOPLE_WANTS, SECOND_KINDS, SECOND_WANTS, THIRD_WANTS } from '../../test/fixtures/report-phrases.labels.js';
import { BLEAK, phraseKind, readsAsWant } from './report-phrases.js';

/** Wrong is a heading that is not so. Missed is no heading, which is allowed; the ceiling keeps it from becoming all of them. */
describe('a place, or something said', () => {
  it.each([['the nine people', PEOPLE_KINDS, 0], ['first', FIRST_KINDS, 1], ['second', SECOND_KINDS, 10], ['last', LAST_KINDS, 21]] as const)('%s: never the wrong heading', (_, lines, missed) => {
    expect(lines.filter(([line, kind]) => phraseKind(line) !== null && phraseKind(line) !== kind).map(([line]) => line)).toEqual([]);
    expect(lines.filter(([line, kind]) => kind && !phraseKind(line)).length).toBeLessThanOrEqual(missed);
  });
});
describe('a want that has not happened', () => {
  it.each([['the nine people', PEOPLE_KINDS.map(([line]) => [line, PEOPLE_WANTS.includes(line)] as const), 0, []], ['first', FIRST_WANTS, 1, []], ['second', SECOND_WANTS, 2, []], ['third', THIRD_WANTS, 4, []],
    /* Left as it was found: the one wrong of forty that are no such want. */
    ['last', LAST_WANTS, 9, ['I want to write a bad review of this place']]] as const)('%s', (_, lines, missed, wrong) => {
    expect(lines.filter(([line, want]) => readsAsWant(line) && !want).map(([line]) => line)).toEqual(wrong);
    expect(lines.filter(([line, want]) => want && !readsAsWant(line)).length).toBeLessThanOrEqual(missed);
  });
  it('is not one when what stands beside it takes it back', () => {
    expect(readsAsWant('언젠가 책방 열고 싶다')).toBe(true);
    for (const rest of ['근데 포기', '엄마가 그러래', '이미 늦었지만']) expect(readsAsWant('언젠가 책방 열고 싶다', rest), rest).toBe(false);
  });
});
it('dough is not low', () => { expect(BLEAK.test('반죽은 재촉하면 티가 난다')).toBe(false); expect(BLEAK.test('죽겠다 진짜')).toBe(true); });
