/**
 * THE CHAT A FIRST MESSAGE MADE IS THERE FOR ITS PAGE (2026-12-31).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The rule is two plain functions, and the order home is drawn in, with a
 * drawing that is never shown between two that are, is given here as it was seen in the browser.
 */
import { expect, it } from 'vitest';
import type { ApiConversation } from '../src/lib/api/conversations';
import { arrives, stillCommitted } from '../src/lib/committed-talk';

const row = { id: 'made' } as ApiConversation, makes = () => ({ owner: 'me', row });
/* 2026-12-31, in the browser, one help answer in four: the page with its address came up empty. */
it('is there for the page with its address, however often home is drawn before that is shown', () => {
  /* its address, drawn and not shown; the old one once more; then what is shown */
  let held = stillCommitted(makes(), 'me', null); held = stillCommitted(held, 'me', 'made'); held = stillCommitted(held, 'me', null); held = stillCommitted(held, 'me', 'made'); expect(held?.row).toBe(row);
  expect(arrives(held, 'made')).toBe(held); expect(stillCommitted(held, 'me', 'made')?.row).toBe(row);
});
it('is let go as they go home from it, and not before it was there', () => {
  const held = makes(); expect(arrives(held, null)).toBe(held); expect(arrives(held, 'new')).toBe(held); arrives(held, 'made'); expect(arrives(held, null)).toBeNull();
});
it('is gone once they left it, for another chat, for a new one, or as somebody else', () => {
  const held = makes(); arrives(held, 'other'); expect(stillCommitted(held, 'me', null)).not.toBeNull(); arrives(held, 'made'); for (const open of [null, 'other']) expect(stillCommitted(held, 'me', open)).toBeNull();
  expect(stillCommitted(makes(), 'me', 'other')).toBeNull(); expect(stillCommitted(makes(), 'you', null)).toBeNull(); expect(stillCommitted(null, 'me', null)).toBeNull();
});
