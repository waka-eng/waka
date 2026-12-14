/**
 * The founder's twin labels: the file written for them survives a
 * spreadsheet (commas, quotes and line breaks inside a save stay in their
 * cell), and the verdicts read back decide what the founder agreed:
 * thirty labels, at least half `seen` to unlock the line.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; pure functions over strings.
 */
import { describe, expect, it } from 'vitest';

import { excerpt, parseCsv, renderTwinLabels, twinLabelsCsv, twinLabelVerdict, TWIN_LABELS_NEEDED, type TwinPairForLabel } from './twin-labels.js';

const pair = (n: number, over: Partial<TwinPairForLabel> = {}): TwinPairForLabel => ({
  pair: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, savedAt: new Date('2026-12-01T00:00:00Z'), twinSavedAt: new Date('2026-09-02T00:00:00Z'),
  save: 'The bakery owner remembers every regular by their order.', twin: 'He built the cabin alone, one beam a weekend.',
  saveWhy: 'someone living inside the work of their own hands', twinWhy: 'someone living inside the thing they made', whyRank: 0.95, topicRank: 0.2, relation: null, ...over,
});
const filled = (verdicts: string[]) => {
  const rows = parseCsv(twinLabelsCsv(verdicts.map((_, n) => pair(n))));
  return [rows[0]!.join(','), ...rows.slice(1).map((row, n) => [row[0], verdicts[n], ...row.slice(2)].map(c => `"${c!.replace(/"/g, '""')}"`).join(','))].join('\n');
};

describe('the file to label', () => {
  it('keeps a save with commas, quotes and line breaks in one cell, and leaves the verdict empty', () => {
    const awkward = 'She said, "keep it"\nand then left.';
    const [head, row] = parseCsv(twinLabelsCsv([pair(1, { save: awkward })]));
    expect(head).toEqual(['pair', 'verdict', 'save', 'twin', 'days_apart', 'save_why', 'twin_why', 'relation']);
    expect(row![1]).toBe('');
    expect(row![2]).toBe('She said, "keep it" and then left.');
    expect(row![4]).toBe('90');
  });

  /* Security audit (2026-12-10): a cell that starts like a formula runs as
     one when the founder opens the file in a spreadsheet. */
  it('makes a cell that starts like a formula plain text, and leaves the rest alone', () => {
    const [, row] = parseCsv(twinLabelsCsv([pair(1, { save: '=HYPERLINK("http://x.invalid","hi")', relation: '+1 for this', saveWhy: '@everyone' })]));
    expect(row![0]).toBe(pair(1).pair);
    expect(row![2]).toBe('\'=HYPERLINK("http://x.invalid","hi")');
    expect(row![5]).toBe('\'@everyone');
    expect(row![7]).toBe('\'+1 for this');
    expect(row![3]).toBe(pair(1).twin);
  });

  it('cuts a long save at a word and names a save that has none', () => {
    const long = excerpt(`${'word '.repeat(200)}end`);
    expect(long.length).toBeLessThanOrEqual(281);
    expect(long.endsWith('…')).toBe(true);
    expect(long).not.toMatch(/wor…$/);
    expect(excerpt('   ')).toMatch(/no words/);
  });
});

describe('what the labels decide', () => {
  it('asks for more until thirty are labeled, empty verdicts not counted', () => {
    const verdict = twinLabelVerdict(filled([...Array(29).fill('seen'), '']));
    expect(verdict).toMatchObject({ labeled: 29, seen: 29, decision: 'keep labeling' });
  });

  it('unlocks at half seen, and tightens below it', () => {
    const half = Array.from({ length: TWIN_LABELS_NEEDED }, (_, n) => (n < 15 ? 'seen' : n < 25 ? 'generic' : 'wrong'));
    expect(twinLabelVerdict(filled(half))).toMatchObject({ seen: 15, generic: 10, wrong: 5, decision: 'unlock' });
    const fewer = half.map((v, n) => (n === 0 ? 'wrong' : v));
    expect(twinLabelVerdict(filled(fewer)).decision).toBe('tighten');
  });

  it('reads verdicts in any case and sets aside a word that is not one of the three', () => {
    const verdict = twinLabelVerdict(filled(['Seen', ' GENERIC ', 'maybe']));
    expect(verdict).toMatchObject({ seen: 1, generic: 1, unreadable: 1, labeled: 2 });
    expect(renderTwinLabels(verdict).join('\n')).toMatch(/1 verdicts were not seen, generic or wrong/);
  });

  it('refuses a file with no verdict column', () => {
    expect(() => twinLabelVerdict('pair,save\nx,y\n')).toThrow(/verdict column/);
  });

  it('reports counts and never a save\'s words', () => {
    const text = renderTwinLabels(twinLabelVerdict(filled(Array(TWIN_LABELS_NEEDED).fill('seen')))).join('\n');
    expect(text).toMatch(/may be built/);
    expect(text).not.toMatch(/bakery|cabin/);
  });
});
