/**
 * The weekly "that's me" reading's arithmetic: net seen, kappa, the exact
 * binomial tail, and the founder's two hand-written files.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure functions over numbers
 * and strings; the database read has its own suite (`seen-evaluation.db.test.ts`).
 */
import { describe, expect, it } from 'vitest';

import { binomialTailP, cohensKappa, judgeKappas, lineupResults, median, netSeenRate } from './seen-evaluation.js';

describe('net seen', () => {
  it('charges confident wrongness: true minus not true, over all given', () => {
    expect(netSeenRate({ true: 6, partly: 2, notTrue: 2 })).toBeCloseTo(0.4);
    expect(netSeenRate({ true: 0, partly: 0, notTrue: 0 })).toBeNull();
  });
});

describe("Cohen's kappa", () => {
  it('is 1 for perfect agreement, 0 at chance, and negative below it', () => {
    expect(cohensKappa(['seen', 'wrong', 'generic'], ['seen', 'wrong', 'generic'])).toBe(1);
    expect(cohensKappa(['seen', 'seen', 'wrong', 'wrong'], ['seen', 'wrong', 'seen', 'wrong'])).toBeCloseTo(0);
    expect(cohensKappa(['seen', 'wrong'], ['wrong', 'seen'])!).toBeLessThan(0);
  });
  it('matches a worked example (Cohen 1960 style 2x2: 20/5/10/15 gives 0.4)', () => {
    const a = [...Array(20).fill('y'), ...Array(5).fill('y'), ...Array(10).fill('n'), ...Array(15).fill('n')];
    const b = [...Array(20).fill('y'), ...Array(5).fill('n'), ...Array(10).fill('y'), ...Array(15).fill('n')];
    expect(cohensKappa(a, b)).toBeCloseTo(0.4);
  });
  it('is undefined when both raters only ever used one label', () => {
    expect(cohensKappa(['seen', 'seen'], ['seen', 'seen'])).toBeNull();
  });
});

describe('the lineup test', () => {
  it('is the exact upper tail against 20% chance', () => {
    expect(binomialTailP(0, 10)).toBeCloseTo(1);
    expect(binomialTailP(10, 10)).toBeCloseTo(Math.pow(0.2, 10));
    expect(binomialTailP(1, 1)).toBeCloseTo(0.2);
    // 5 of 7 at chance 0.2: sum k=5..7 C(7,k).2^k .8^(7-k)
    expect(binomialTailP(5, 7)).toBeCloseTo(21 * 0.00032 * 0.64 + 7 * 0.000064 * 0.8 + 0.0000128, 6);
  });
  it('refuses impossible counts', () => {
    expect(() => binomialTailP(4, 3)).toThrow();
  });
});

describe("the founder's files", () => {
  it('scores each judge against the founder, skipping blank cells', () => {
    const judges = judgeKappas('id,founder,grounding,base-rate\na,seen,seen,seen\nb,wrong,wrong,\nc,generic,generic,seen\n');
    expect(judges.map(j => [j.judge, j.items])).toEqual([['grounding', 3], ['base-rate', 2]]);
    expect(judges[0]!.kappa).toBe(1);
  });
  it('names a label it does not know', () => {
    expect(() => judgeKappas('id,founder,j\na,seen,maybe\n')).toThrow(/maybe/);
  });
  it('tests each design in a lineup file', () => {
    const [row] = lineupResults('design,hits,trials\nreturn,6,8\n');
    expect(row).toMatchObject({ design: 'return', hits: 6, trials: 8 });
    expect(row!.p).toBeLessThan(0.01);
  });
  it('takes the median of what it is given', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});
