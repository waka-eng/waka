/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. These are fixtures; the test
 * reads them as data, so the long-history eval cannot run on a year that is
 * out of order, overlaps the persona's own saves or runs past its window.
 */
import { describe, expect, it } from 'vitest';
import { personas } from '../index.js';
import { laterSaves } from './index.js';

describe('a year of saves', () => {
  for (const [id, later] of Object.entries(laterSaves)) {
    it(`${id}: 45 saves after the persona's own, in order, by 2027-07-31`, () => {
      const persona = personas.find(entry => entry.id === id);
      expect(persona).toBeDefined();
      const own = Math.max(...persona!.saves.map(save => Date.parse(save.at)));
      const times = later.map(save => Date.parse(save.at));
      expect(later).toHaveLength(45);
      expect(times.every(Number.isFinite)).toBe(true);
      expect(times[0]!).toBeGreaterThan(own);
      expect(times.every((time, index) => index === 0 || time > times[index - 1]!)).toBe(true);
      expect(times.at(-1)!).toBeLessThanOrEqual(Date.parse('2027-08-01T00:00:00Z'));
      expect(later.some(save => save.kind === 'onboarding')).toBe(false);
    });
  }
});
