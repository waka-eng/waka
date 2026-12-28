/** A CALL READS ITS OWN DRAFTS BACK AND MARKS THEM; CODE PICKS
 * (2026-12-28, docs/goals/lines-worth-reading.md round two).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. */
import { describe, expect, it } from 'vitest';
import { parseHunchDrafts, parseSaveReaction } from './gemini.js';

describe('the checks a call puts on its own drafts', () => {
  const mark = (level: number, extra = {}) => ({ doubt: 'd', new: level, holds: level, matters: level, clear: level, ...extra });
  const draft = (line: string) => ({ line, anchor: 'bench', connectsTo: [] });
  it('orders by the marks, puts a draft with one low mark last, and says so', () => {
    const read = parseSaveReaction({ drafts: [draft('first bench'), draft('second bench'), draft('third bench')], checks: [mark(3), mark(5, { clear: 2 }), mark(4)] });
    expect([read, ...read.others!].map(({ line, belowBar }) => [line, Boolean(belowBar)])).toEqual([['third bench', false], ['first bench', false], ['second bench', true]]);
  });
  it('keeps the order written when the checks do not line up with the drafts', () => {
    expect(parseSaveReaction({ drafts: [draft('first bench'), draft('second bench')], checks: [mark(1)] })).toMatchObject({ line: 'first bench' });
  });
  /* Failing open here published a draft nobody had marked (reviewer, 2026-12-28). */
  it('puts a draft whose own checks cannot be read behind every one whose can, as not known to be above the bar', () => {
    const read = parseSaveReaction({ drafts: [draft('first bench'), draft('second bench'), draft('third bench')], checks: [mark(5, { clear: 'yes' }), mark(3), mark(2)] });
    expect([read, ...read.others!].map(({ line, belowBar }) => [line, Boolean(belowBar)])).toEqual([['second bench', false], ['third bench', true], ['first bench', true]]);
  });
  it('is as it was before there were checks when none can be read', () => {
    for (const checks of [undefined, 'none', [{}, {}]]) {
      const read = parseSaveReaction({ drafts: [draft('first bench'), draft('second bench')], checks });
      expect(read.line).toBe('first bench'); expect(read.belowBar).toBeUndefined();
    }
  });
  it('holds a guess the same way, and drops a draft that fails the guess checks alone', () => {
    const saves = [{ id: 'a', text: 'the bench under the plane trees', prompt: null }], guess = (hunch: string) => ({ hunch, inspirationIds: ['a'] });
    const read = parseHunchDrafts({ drafts: [guess('Is it the bench you like?'), guess('Maybe the bench is where the letter gets written.')], checks: [mark(5), mark(4)] },
      { preferredLocale: 'en-US', saves, declined: [] });
    expect(read).toEqual({ hunch: 'Maybe the bench is where the letter gets written.', inspirationIds: ['a'] });
  });
  it('keeps the next questions written with the line that is said, and never the doubt', () => {
    const read = parseSaveReaction({ drafts: [{ ...draft('one bench'), next: ['Which bench is quiet?'] }, { ...draft('two bench'), next: ['Whose bench is it?'] }], checks: [mark(3), mark(4)] });
    expect(read).toMatchObject({ line: 'two bench', next: ['Whose bench is it?'] });
    expect(JSON.stringify(read)).not.toMatch(/doubt/);
  });
});
