/**
 * WHICH MOMENT THE CLOCK SAYS, FOR ONE PERSON (`moment-clock.ts`). The web holds
 * the same table over its own copy (`packages/web/test/week-moment.test.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; pure functions over a schedule.
 */
import { expect, it } from 'vitest';

import { momentAt, momentOn, type ClockMoment } from './moment-clock.js';

/** 14:00 to 16:00, two tours; 13:00, everybody's talk; 17:00, everybody's dinner. */
const at = (h: number) => new Date(Date.UTC(2027, 0, 18, 0, h * 60)).toISOString();
const talk = { id: 'talk', startsAt: at(13), endsAt: at(13.5) }, dinner = { id: 'dinner', startsAt: at(17), endsAt: at(18) };
const tours = (a: boolean | null, b: boolean | null) => [talk, { id: 'a', startsAt: at(14), endsAt: at(16), mine: a }, { id: 'b', startsAt: at(14), endsAt: at(15.5), mine: b }, dinner];
const when = (day: readonly ClockMoment[], hours: number[]) => hours.map((h) => momentAt(day, Date.parse(at(h)))?.id ?? null);

it('one after another: the one on, or the one just ended unless another has begun', () => {
  const day = [{ id: 'a', startsAt: at(1), endsAt: at(2) }, { id: 'b', startsAt: at(3), endsAt: at(4) }];
  expect(when(day, [0.5, 1, 1.9, 2.5, 3, 4.5, 5.6])).toEqual([null, 'a', 'a', 'a', 'b', 'b', null]);
  expect(momentOn(day, Date.parse(at(2.5)))).toBeNull();
});
it('two tours at once: their own, during and just after; none when they said none', () => {
  expect(when(tours(null, true), [13.2, 13.8, 14, 15.7, 16.2, 17])).toEqual(['talk', 'talk', 'b', null, 'b', 'dinner']);
  expect(when(tours(true, null), [14, 15.7, 16.2])).toEqual(['a', 'a', 'a']);
  expect(when(tours(null, null), [13.8, 14, 15.7, 16.2, 17])).toEqual(['talk', null, null, null, 'dinner']);
});
it('two of theirs, or two of everybody\'s, at once are nobody\'s guess to make', () => {
  expect(when(tours(true, true), [14, 16.2])).toEqual([null, null]);
  expect(when([talk, { ...talk, id: 'the same hour' }], [13, 13.8])).toEqual([null, null]);
});
it('another team\'s moment is as if it were not there; one they said nothing of is a doubt', () => {
  const beside = (mine: boolean | null) => [talk, { ...talk, id: 'another', mine }];
  expect([false, null, true].map((mine) => when(beside(mine), [13])[0])).toEqual(['talk', null, 'another']);
  expect(when([{ ...talk, removed: true }], [13])).toEqual([null]);
});
