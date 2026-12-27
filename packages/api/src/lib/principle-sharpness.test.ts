/** HOW SHARP IS A PRINCIPLE, WITHOUT A MODEL (goal `principles-find-people`, phase 1).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The module is pure functions
 * over strings, and the fixture is sixty hand-written statements with the
 * saves they would rest on.
 *
 * THE COUNTS BELOW ARE THE BASELINE, not a wish. They are what the
 * production gate and the cheap fits-anyone check say about the fixture on
 * 2026-12-27, written in the goal's Log. A change that moves one must change
 * the number here and say so in the Log, so a sharper gate is a recorded
 * result and a blunter one cannot land quietly. */
import { describe, expect, it } from 'vitest';
import { principleVoiceIssue } from './principle-quality.js';
import { FITS_ANYONE_MIN_OWN_WORDS, fitsAnyone, hasGroundedTradeoff, ownWordCount, principleSharpness } from './principle-sharpness.js';
import { principleSharpnessFixtures, type PrincipleSharpnessFixture } from '../../test/fixtures/principle-sharpness.js';

const saves = ['Deleted the project suite again. A text file and one small tool did the job.', 'Third time this year a small tool beat the platform we pay for.'];
const of = (kind: PrincipleSharpnessFixture['kind'], locale?: PrincipleSharpnessFixture['locale']) =>
  principleSharpnessFixtures.filter(row => row.kind === kind && (!locale || row.locale === locale));
const sharpness = (row: PrincipleSharpnessFixture) =>
  principleSharpness({ statement: row.statement, locale: row.locale, sources: row.saves, contrast: { over: row.over } });
const gate = (row: PrincipleSharpnessFixture) =>
  principleVoiceIssue(row.statement, row.saves, row.locale, { over: row.over })?.reason ?? 'pass';
const tally = <T extends string>(values: T[]) => values.reduce<Record<string, number>>((sum, value) => ({ ...sum, [value]: (sum[value] ?? 0) + 1 }), {});

describe('hasGroundedTradeoff', () => {
  it('is the production gate\'s answer about a named passed-over option', () => {
    expect(hasGroundedTradeoff('Reach for the small tool over the platform.', saves, { over: 'the platform' })).toBe(true);
    // no option named: one-sided, as the writer leaves it when the saves show none
    expect(hasGroundedTradeoff('Reach for the small tool.', saves, {})).toBe(false);
    expect(hasGroundedTradeoff('Reach for the small tool over the platform.', saves, { over: '  ' })).toBe(false);
    // named but never faced in the saves: an invention
    expect(hasGroundedTradeoff('Reach for the small tool over the committee.', saves, { over: 'the committee' })).toBe(false);
    // the preferred option negated is not an option
    expect(hasGroundedTradeoff('Reach for the small tool, not a big tool.', saves, { over: 'not a small tool' })).toBe(false);
    // named by the writer, never said in the statement as a choice
    expect(hasGroundedTradeoff('Reach for the small tool.', saves, { over: 'the platform' })).toBe(false);
  });
});

describe('fitsAnyone', () => {
  it('names why the cheap check thinks so', () => {
    expect(fitsAnyone('Stay true to yourself with a small tool.', saves, 'en-US')).toBe('stock_phrase');
    expect(fitsAnyone('Choose courage over comfort.', saves, 'en-US')).toBe('names_nothing');
    expect(fitsAnyone('Use the right tool.', saves, 'en-US')).toBe('one_word');
    expect(fitsAnyone('Reach for the small tool over the platform.', saves, 'en-US')).toBeNull();
  });

  it('is silent where the gate is silent: nothing to name, or another script', () => {
    expect(fitsAnyone('Choose courage over comfort.', [], 'en-US')).toBeNull();
    expect(fitsAnyone('편안함보다 용기를 고른다.', saves, 'ko-KR')).toBeNull();
  });

  it('counts each of the owner\'s words once', () => {
    expect(ownWordCount('A tool, the tool, tools.', saves)).toBe(1);
    expect(ownWordCount('The small tool and the platform.', saves)).toBe(3);
    expect(FITS_ANYONE_MIN_OWN_WORDS).toBe(2);
  });
});

describe('the fixture, scored (the baseline of 2026-12-27)', () => {
  it('is sixty statements, ten of each kind in each language, with no id twice', () => {
    expect(principleSharpnessFixtures).toHaveLength(60);
    expect(new Set(principleSharpnessFixtures.map(row => row.id)).size).toBe(60);
    for (const kind of ['tradeoff', 'one_sided', 'generic'] as const) {
      expect(of(kind, 'en-US')).toHaveLength(10);
      expect(of(kind, 'ko-KR')).toHaveLength(10);
    }
    expect(of('tradeoff').every(row => row.over)).toBe(true);
    expect(of('one_sided').every(row => !row.over)).toBe(true);
  });

  it('every hand-written trade-off passes the gate and carries a grounded option', () => {
    expect(tally(of('tradeoff').map(gate))).toEqual({ pass: 20 });
    expect(tally(of('tradeoff').map(sharpness))).toEqual({ tradeoff: 20 });
  });

  it('the gate passes every one-sided rule; the cheap check wrongly calls two of twenty anyone\'s', () => {
    expect(tally(of('one_sided').map(gate))).toEqual({ pass: 20 });
    expect(tally(of('one_sided').map(sharpness))).toEqual({ one_sided: 18, fits_anyone: 2 });
    expect(of('one_sided').filter(row => sharpness(row) === 'fits_anyone').map(row => row.id)).toEqual(['pantry-jars', 'ko-river-run']);
  });

  it('the gate refuses seventeen of twenty generic lines and passes three; the cheap check flags all twenty', () => {
    expect(tally(of('generic', 'en-US').map(gate))).toEqual({ stock_phrase: 2, names_nothing: 6, pass: 2 });
    expect(tally(of('generic', 'ko-KR').map(gate))).toEqual({ stock_phrase: 2, names_nothing: 7, pass: 1 });
    expect(of('generic').filter(row => gate(row) === 'pass').map(row => row.id)).toEqual(['keep-learning', 'good-friend', 'ko-good-friend']);
    expect(tally(of('generic').map(row => fitsAnyone(row.statement, row.saves, row.locale) ?? 'none')))
      .toEqual({ stock_phrase: 4, names_nothing: 13, one_word: 3 });
  });

  it('a horoscope in a trade-off\'s shape is never counted as a trade-off', () => {
    const shaped = of('generic').filter(row => row.over);
    expect(shaped).toHaveLength(4);
    expect(shaped.map(row => hasGroundedTradeoff(row.statement, row.saves, { over: row.over }))).toEqual([false, false, false, false]);
  });
});
