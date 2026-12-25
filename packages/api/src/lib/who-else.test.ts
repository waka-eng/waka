/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `meaningWeight` is arithmetic
 * on two sets of words. Who is named is held on a real database in
 * `routes/who-else.db.test.ts`.
 */
import { describe, expect, it } from 'vitest';

import { meaningWeight } from './who-else.js';

const korean = new Set(['수확량', '당도계', '농민']);
const english = new Set(['yield', 'sensor', 'farmer']);
const mixed = new Set(['수확량', 'sensor']);

describe('what closeness in meaning is worth between two people', () => {
  it('is worth most where they cannot share a word, and the same either way round', () => {
    expect(meaningWeight(korean, english)).toBeGreaterThan(meaningWeight(korean, mixed));
    expect(meaningWeight(korean, mixed)).toBeGreaterThan(meaningWeight(korean, korean));
    expect(meaningWeight(korean, english)).toBe(meaningWeight(english, korean));
  });

  it('two people writing in one language weigh the same whichever it is, and so does someone with no words yet', () => {
    expect(meaningWeight(korean, korean)).toBe(meaningWeight(english, english));
    expect(meaningWeight(korean, new Set())).toBe(meaningWeight(korean, korean));
  });
});
