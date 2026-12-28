/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The rule is pure; the lines are invented. */
import { expect, it } from 'vitest';
import { nothingStated } from './nothing-stated.js';

const now = new Date('2027-01-05T00:00:00Z'), yesterday = new Date('2027-01-03T23:00:00Z');
const line = (body: string, more: object = {}) => ({ body, dismissedAt: null, lockedAt: null, pinnedAt: null, ...more });
const asks = line('도자기 수업에서 뭘 먼저 만들어 볼까요?'), states = line('도자기는 잘 만드는 것보다 매주 가는 게 먼저일지도 몰라요.');

it('writes again a reading that only asks, once a day at most', () => {
  expect(nothingStated([asks], yesterday, now)).toBe(true);
  expect(nothingStated([asks], new Date('2027-01-04T12:00:00Z'), now)).toBe(false);
  expect(nothingStated([asks], null, now)).toBe(false);
  expect(nothingStated([], yesterday, now)).toBe(false);
});
it('leaves one that states something anywhere, and one holding a line that is theirs', () => {
  expect(nothingStated([asks, states], yesterday, now)).toBe(false);
  expect(nothingStated([asks, line(asks.body, { pinnedAt: now })], yesterday, now)).toBe(false);
  expect(nothingStated([asks, line(states.body, { dismissedAt: now })], yesterday, now)).toBe(true);
});
