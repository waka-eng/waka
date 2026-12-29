/**
 * WHICH MOMENT IS IT (task E1): the talk on now; just after one ends, that
 * talk, until the next begins or the afterglow passes; before the day's
 * first, none. And the one-tap cycle: the day's talks, then none.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; pure functions over a fixed
 * schedule. Titles mix Korean and English.
 */
import { expect, it } from 'vitest';

import { MOMENT_AFTERGLOW_MS, momentAt, momentNow, nextMoment, talksBegun, unsaidNow } from '../src/lib/week-moment';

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

/* The same table as the server's (`packages/api/src/lib/moment-clock.test.ts`). */
const hour = (h: number) => new Date(Date.UTC(2027, 0, 18, 0, h * 60)).toISOString();
const one = (id: string, from: number, to: number, mine?: boolean | null) => ({ id, title: id, speaker: null, startsAt: hour(from), endsAt: hour(to), ...(mine === undefined ? {} : { mine }) });
const talk = one('talk', 13, 13.5), dinner = one('dinner', 17, 18);
const tours = (a: boolean | null, b: boolean | null) => [talk, one('a', 14, 16, a), one('b', 14, 15.5, b), dinner];
const when = (day: ReturnType<typeof tours>, hours: number[]) => hours.map((h) => momentAt(day, Date.parse(hour(h)))?.id ?? null);

it('two tours at once: their own, during and just after; none when they said none (Phase 9)', () => {
  expect(when(tours(null, true), [13.2, 13.8, 14, 15.7, 16.2, 17])).toEqual(['talk', 'talk', 'b', null, 'b', 'dinner']);
  expect(when(tours(true, null), [14, 15.7, 16.2])).toEqual(['a', 'a', 'a']);
  expect(when(tours(null, null), [13.8, 14, 15.7, 16.2, 17])).toEqual(['talk', null, null, null, 'dinner']);
  expect(when(tours(true, true), [14, 16.2])).toEqual([null, null]);
  expect(when([talk, { ...talk, id: 'the same hour' }], [13, 13.8])).toEqual([null, null]);
});
it('another team\'s moment is as if it were not there; one they said nothing of is a doubt', () => {
  expect([false, null, true].map((mine) => when([talk, one('another', 13, 13.5, mine)], [13])[0])).toEqual(['talk', null, 'another']);
});
it('what only they can say is asked while it is on, and not once their own is', () => {
  const now = Date.parse(hour(14.5));
  expect(unsaidNow(tours(null, null), now).map((moment) => moment.id)).toEqual(['a', 'b']);
  expect(unsaidNow(tours(null, true), now)).toEqual([]); expect(momentNow(tours(null, true), now)?.id).toBe('b');
  expect(unsaidNow(tours(null, null), Date.parse(hour(13)))).toEqual([]);
});
