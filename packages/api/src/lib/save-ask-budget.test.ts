/** HOW OFTEN THE ONE QUESTION MAY BE ASKED, IN CODE (journeys audit M3q,
 * 2026-12-06): holdout, a daily budget, spacing that backs off after
 * unanswered questions, and silence in the middle of a run of saves.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The rules are pure: a history
 * and a clock in, a reason or null out. */
import { afterEach, describe, expect, it } from 'vitest';

import { ASK, askWithheld, inAskHoldout, setAskHoldoutForTests } from './save-ask-budget.js';

const NOW = new Date('2026-12-06T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3600_000);
const quiet = { asks: [], savesSinceLastAsk: 1, savesBefore: [] };

afterEach(() => setAskHoldoutForTests(null));

describe('the holdout', () => {
  it('holds back about one save in ten, the same way every time for the same save', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `save-${i}`);
    const held = ids.filter(inAskHoldout).length / ids.length;
    expect(held).toBeGreaterThan(0.07);
    expect(held).toBeLessThan(0.13);
    expect(ids.map(inAskHoldout)).toEqual(ids.map(inAskHoldout));
  });
});

describe('the rest of the rules', () => {
  it('asks a first question when nothing else says no', () => {
    setAskHoldoutForTests(() => false);
    expect(askWithheld('a', NOW, quiet)).toBeNull();
    setAskHoldoutForTests(() => true);
    expect(askWithheld('a', NOW, quiet)).toBe('holdout');
  });

  it('asks at most twice a day', () => {
    setAskHoldoutForTests(() => false);
    const asks = [{ askedAt: hoursAgo(2), answered: true }, { askedAt: hoursAgo(10), answered: true }];
    expect(askWithheld('a', NOW, { ...quiet, asks, savesSinceLastAsk: 20 })).toBe('budget');
    expect(askWithheld('a', NOW, { ...quiet, asks: [{ askedAt: hoursAgo(2), answered: true }, { askedAt: hoursAgo(30), answered: true }], savesSinceLastAsk: 20 })).toBeNull();
  });

  it('waits a few saves between questions, and longer after each one left unanswered', () => {
    setAskHoldoutForTests(() => false);
    const answered = [{ askedAt: hoursAgo(48), answered: true }];
    expect(askWithheld('a', NOW, { ...quiet, asks: answered, savesSinceLastAsk: ASK.savesBetween - 1 })).toBe('spacing');
    expect(askWithheld('a', NOW, { ...quiet, asks: answered, savesSinceLastAsk: ASK.savesBetween })).toBeNull();
    const ignoredTwice = [{ askedAt: hoursAgo(48), answered: false }, { askedAt: hoursAgo(96), answered: false }, { askedAt: hoursAgo(200), answered: true }];
    expect(askWithheld('a', NOW, { ...quiet, asks: ignoredTwice, savesSinceLastAsk: ASK.savesBetween * 4 - 1 })).toBe('spacing');
    expect(askWithheld('a', NOW, { ...quiet, asks: ignoredTwice, savesSinceLastAsk: ASK.savesBetween * 4 })).toBeNull();
    /* Never answered at all: rarely, but never never. */
    const never = Array.from({ length: 6 }, (_, i) => ({ askedAt: hoursAgo(48 * (i + 1)), answered: false }));
    expect(askWithheld('a', NOW, { ...quiet, asks: never, savesSinceLastAsk: ASK.savesBetween * 2 ** ASK.maxBackoffDoublings })).toBeNull();
  });

  it('stays quiet in the middle of a run of saves', () => {
    setAskHoldoutForTests(() => false);
    expect(askWithheld('a', NOW, { ...quiet, savesBefore: [hoursAgo(0.1), hoursAgo(0.2)] })).toBe('burst');
    expect(askWithheld('a', NOW, { ...quiet, savesBefore: [hoursAgo(0.1), hoursAgo(3)] })).toBeNull();
  });
});
