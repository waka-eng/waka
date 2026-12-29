/**
 * WHICH MOMENT IS IT (task E1): the talk on now; just after one ends, that
 * talk, until the next begins or the afterglow passes; before the day's
 * first, none. And the one-tap cycle: the day's talks, then none.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; pure functions over a fixed
 * schedule. Titles mix Korean and English.
 */
import { expect, it } from 'vitest';

import { MOMENT_AFTERGLOW_MS, momentAt, nextMoment, talksBegun } from '../src/lib/week-moment';

const at = (iso: string) => Date.parse(iso);
const day = [
  { id: 'a', title: '첫 talk', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
  { id: 'b', title: 'Lunch talk 점심', speaker: null, startsAt: '2027-01-24T11:30:00+09:00', endsAt: '2027-01-24T12:30:00+09:00' },
];

it('the talk on now, the one just ended until the next begins, and none before the first', () => {
  expect(momentAt(day, at('2027-01-24T09:59:00+09:00'))).toBeNull();
  expect(momentAt(day, at('2027-01-24T10:00:00+09:00'))?.id).toBe('a');
  expect(momentAt(day, at('2027-01-24T11:10:00+09:00'))?.id).toBe('a');
  expect(momentAt(day, at('2027-01-24T11:30:00+09:00'))?.id).toBe('b');
  expect(momentAt(day, at('2027-01-24T12:30:00+09:00') + MOMENT_AFTERGLOW_MS)?.id).toBe('b');
  expect(momentAt(day, at('2027-01-24T12:30:00+09:00') + MOMENT_AFTERGLOW_MS + 1)).toBeNull();
  expect(momentAt([], at('2027-01-24T10:30:00+09:00'))).toBeNull();
});

it('one tap goes through the day\'s talks, then none, then round again', () => {
  const now = at('2027-01-24T10:30:00+09:00');
  expect(nextMoment(day, 'a', now)).toBe('b');
  expect(nextMoment(day, 'b', now)).toBeNull();
  expect(nextMoment(day, null, now)).toBe('a');
});

it('a talk taken off the schedule is never the one that is on, nor one to choose (2026-12-29)', () => {
  const off = day.map((talk) => (talk.id === 'a' ? { ...talk, removed: true } : talk));
  expect(momentAt(off, at('2027-01-24T10:30:00+09:00'))).toBeNull();
  expect(momentAt(off, at('2027-01-24T12:00:00+09:00'))?.id).toBe('b');
  expect(nextMoment(off, null, at('2027-01-24T10:30:00+09:00'))).toBe('b');
  expect(talksBegun(off, at('2027-01-24T12:00:00+09:00')).map((talk) => talk.id)).toEqual(['b']);
});
