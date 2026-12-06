/** THE TIME AXIS (founder, 2026-12-06: "x axis should be time and y axis
 * should be magnitude"). Heat is how much a signal is on your mind now;
 * endurance is how many separate times it has come back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The readings are pure: dates
 * and a clock in, numbers out. */
import { describe, expect, it } from 'vitest';

import { ENDURING, HEAT_HALF_LIFE_DAYS, heatShare, personalHalfLifeDays, readThemeTrajectory, readTrajectory } from './signal-trajectory.js';

const NOW = new Date('2026-12-06T12:00:00Z');
const ago = (days: number, hours = 0) => new Date(NOW.getTime() - (days * 24 + hours) * 3600_000);

describe('heat: how much it is on your mind now', () => {
  it('counts a fresh save as one, and halves it every half-life', () => {
    expect(readTrajectory([ago(0)], NOW).heat).toBeCloseTo(1, 5);
    expect(readTrajectory([ago(HEAT_HALF_LIFE_DAYS)], NOW).heat).toBeCloseTo(0.5, 5);
    expect(readTrajectory([ago(HEAT_HALF_LIFE_DAYS * 2)], NOW).heat).toBeCloseTo(0.25, 5);
  });

  it('reads a burst as hot: tonight\'s rabbit hole is on your mind', () => {
    const burst = readTrajectory([ago(0, 1), ago(0, 2), ago(0, 3), ago(0, 4), ago(0, 5)], NOW);
    const spread = readTrajectory([ago(1), ago(15), ago(30), ago(45), ago(60)], NOW);
    expect(burst.heat).toBeGreaterThan(spread.heat * 2);
  });

  it('ignores a save dated after the clock', () => {
    expect(readTrajectory([ago(-2)], NOW).heat).toBe(0);
  });

  it('turns heat into a share below one', () => {
    expect(heatShare(0)).toBe(0);
    expect(heatShare(1)).toBeGreaterThan(0.3);
    expect(heatShare(3)).toBeGreaterThan(heatShare(1));
    expect(heatShare(100)).toBeLessThanOrEqual(1);
  });
});

describe('endurance: how many separate times it came back', () => {
  it('reads one night of saves as one episode, never as endurance', () => {
    const burst = readTrajectory([ago(40, 1), ago(40, 2), ago(40, 3), ago(40, 4), ago(40, 5), ago(40, 6)], NOW);
    expect(burst.episodes).toBe(1);
    expect(burst.enduring).toBe(false);
  });

  it('does not take two endpoints a month apart for a signal that lasted', () => {
    const two = readTrajectory([ago(35), ago(2)], NOW);
    expect(two.spanDays).toBeGreaterThanOrEqual(ENDURING.minSpanDays);
    expect(two.episodes).toBe(2);
    expect(two.enduring, 'two saves read as endurance').toBe(false);
  });

  it('needs a return after going quiet: three episodes in one fortnight are a phase', () => {
    const phase = readTrajectory([ago(40), ago(35), ago(30), ago(26)], NOW);
    expect(phase.episodes).toBeGreaterThanOrEqual(3);
    expect(phase.returns).toBe(0);
    expect(phase.enduring).toBe(false);
  });

  it('calls a signal enduring when it comes back across weeks after a forgetting', () => {
    const lasting = readTrajectory([ago(70), ago(66), ago(30), ago(4)], NOW);
    expect(lasting.episodes).toBe(4);
    expect(lasting.returns).toBeGreaterThanOrEqual(ENDURING.minReturns);
    expect(lasting.enduring).toBe(true);
  });

  it('keeps endurance while heat cools: fading never deletes', () => {
    const dates = [ago(70), ago(66), ago(30), ago(4)];
    const later = new Date(NOW.getTime() + 120 * 24 * 3600_000);
    const then = readTrajectory(dates, later);
    expect(then.enduring).toBe(true);
    expect(then.heat).toBeLessThan(readTrajectory(dates, NOW).heat);
    expect(then.phase).toBe('dormant');
  });

  it('reads a theme across its patterns as one line', () => {
    const theme = readThemeTrajectory([[{ inspirationId: 'a', at: ago(70) }], [{ inspirationId: 'b', at: ago(40) }], [{ inspirationId: 'c', at: ago(5) }]], NOW);
    expect(theme.episodes).toBe(3);
    expect(theme.enduring).toBe(true);
    expect(readTrajectory([ago(70)], NOW).enduring).toBe(false);
  });

  it('counts a save cited by two of a theme\'s patterns once', () => {
    const shared = { inspirationId: 'same', at: ago(1) };
    const theme = readThemeTrajectory([[shared], [shared]], NOW);
    expect(theme.heat).toBeCloseTo(readTrajectory([ago(1)], NOW).heat, 5);
  });
});

describe('phase: which way it is moving', () => {
  it('says new, rising, steady, cooling and dormant', () => {
    expect(readTrajectory([ago(1)], NOW).phase).toBe('new');
    expect(readTrajectory([ago(60), ago(45), ago(30), ago(3), ago(2), ago(1), ago(0)], NOW).phase).toBe('rising');
    expect(readTrajectory([ago(63), ago(56), ago(49), ago(42), ago(35), ago(28), ago(21), ago(14), ago(7), ago(0)], NOW).phase).toBe('steady');
    expect(readTrajectory([ago(50), ago(48), ago(46), ago(44), ago(42), ago(40), ago(38), ago(36), ago(30)], NOW).phase).toBe('cooling');
    expect(readTrajectory([ago(120), ago(90)], NOW).phase).toBe('dormant');
    expect(readTrajectory([], NOW).phase).toBe('dormant');
  });

  it('does not call two saves in one evening on a cold signal a trend', () => {
    expect(readTrajectory([ago(80), ago(50), ago(0, 1), ago(0, 2)], NOW).phase).not.toBe('dormant');
    expect(readTrajectory([ago(1, 2), ago(1, 1)], NOW).phase).toBe('new');
  });

  it('does not call a monthly signal asleep between its months', () => {
    expect(readTrajectory([ago(150), ago(120), ago(90), ago(60), ago(30)], NOW).phase).not.toBe('dormant');
  });
});

describe('a return is a forgetting, not a holiday (research review, 2026-12-06)', () => {
  const signalSaves = [ago(70), ago(66), ago(30), ago(4)];

  it('counts the gap only when the person kept saving other things through it', () => {
    const busy = [...signalSaves, ago(60), ago(55), ago(50), ago(45), ago(40)];
    expect(readTrajectory(signalSaves, NOW, { allSavesAt: busy }).returns).toBe(1);
    expect(readTrajectory(signalSaves, NOW, { allSavesAt: busy }).enduring).toBe(true);
    /* Away from the app the whole month: nothing was forgotten. */
    const away = readTrajectory(signalSaves, NOW, { allSavesAt: signalSaves });
    expect(away.returns).toBe(0);
    expect(away.enduring).toBe(false);
  });

  it('does not count a gap that is usual for this signal', () => {
    /* Fed about monthly: a month's quiet is its rhythm, not a forgetting. */
    const monthly = [ago(150), ago(120), ago(90), ago(60), ago(30)];
    const busy = [...monthly, ...Array.from({ length: 30 }, (_, i) => ago(i * 5 + 2))];
    expect(readTrajectory(monthly, NOW, { allSavesAt: busy }).returns).toBe(1);
  });

  it('calls nothing asleep while the person is away too', () => {
    expect(readTrajectory([ago(120), ago(90)], NOW, { allSavesAt: [ago(120), ago(90)] }).phase).not.toBe('dormant');
    const busy = [ago(120), ago(90), ago(70), ago(60), ago(40), ago(20), ago(10)];
    expect(readTrajectory([ago(120), ago(90)], NOW, { allSavesAt: busy }).phase).toBe('dormant');
  });
});

describe('the person\'s own clock', () => {
  it('runs heat slower for someone who saves rarely, within a week and a month', () => {
    const daily = Array.from({ length: 30 }, (_, i) => ago(i));
    const monthly = Array.from({ length: 6 }, (_, i) => ago(i * 30));
    expect(personalHalfLifeDays(daily)).toBe(7);
    expect(personalHalfLifeDays(monthly)).toBe(30);
    expect(personalHalfLifeDays([ago(1)])).toBe(HEAT_HALF_LIFE_DAYS);
    expect(readTrajectory([ago(28)], NOW, { halfLifeDays: 30 }).heat).toBeGreaterThan(readTrajectory([ago(28)], NOW).heat);
  });
});
