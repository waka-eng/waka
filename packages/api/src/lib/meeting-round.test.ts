/**
 * WHO MEETS WHOM IN A ROUND, AND WHEN THEY COULD (`meeting-round.ts`; goal
 * `the-week-comes-home`, Phase 9).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The rule is a pure function;
 * the pulls, the week and the clock are given to it. The last tests run the
 * offline simulation (`tools/eval/meeting-round.ts`), whose students are dice:
 * they hold what the rule costs against the others, not what a real cohort
 * will do. The rows it reads and keeps are in `routes/cohort-groupings.db.test.ts`.
 */
import { describe, expect, it } from 'vitest';

import { COHORT, FIVE, FIVE_ROUNDS, runWeeks } from '../../../../tools/eval/meeting-round.js';
import { chancesIn, MEETING_MIN_PULL, NEAR_WEIGHT, nearRound, type GroupingKind, type NearRoundInput, type Week } from './meeting-round.js';

const on = (day: number, clock: string) => new Date(`2027-01-${day}T${clock}:00+09:00`);
const GROUPINGS = new Map<string, GroupingKind>([['team-1', 'team'], ['team-2', 'team'], ['bus-1', 'bus'], ['bus-2', 'bus'], ['tour-1', 'tour'], ['tour-2', 'tour']]);
type Row = [id: string, day: number, from: string, to: string, groupingId?: string];
const week = (moments: Row[], memberOf: Record<string, string[]> = {}): Week => ({ zone: 'Asia/Seoul', groupings: GROUPINGS,
  moments: moments.map(([id, day, from, to, groupingId]) => ({ id, startsAt: on(day, from), endsAt: on(day, to), groupingId: groupingId ?? null })),
  memberOf: new Map(Object.entries(memberOf).map(([id, theirs]) => [id, new Set(theirs)])) });
const pulls = (table: Record<string, number>) => (a: string, b: string) => table[[a, b].sort().join('')] ?? 0;
const round = (input: Partial<NearRoundInput> & Pick<NearRoundInput, 'people' | 'between'>) => nearRound({ before: [], mutual: [], round: 'r', now: on(25, '12:00'), week: week([]), ...input });
const names = (pairs: Array<{ first: string; second: string }>) => pairs.map((pair) => pair.first + pair.second).sort();
/** The first two take the tour together this afternoon; the week goes on tomorrow. */
const TOUR: Row[] = [['tour', 25, '14:00', '17:00', 'tour-1'], ['last', 26, '10:00', '11:00']];

describe('who', () => {
  it('no place lifts a pair over the floor: nobody is matched for the bus alone', () => {
    const together = { a: ['bus-1', 'tour-1'], b: ['bus-1', 'tour-1'] };
    expect(round({ people: ['a', 'b'], between: () => MEETING_MIN_PULL - 0.001, week: week(TOUR, together) })).toEqual([]);
    expect(round({ people: ['a', 'b'], between: () => 0, week: week(TOUR, together) })).toEqual([]);
    expect(round({ people: ['a', 'b'], between: () => MEETING_MIN_PULL, week: week(TOUR, together) })).toHaveLength(1);
  });

  it('a shared place passes a pull nearly the same, and never one stronger than its weight', () => {
    const of = (far: number) => names(round({ people: ['a', 'b', 'c'], between: pulls({ ab: 1, ac: far }), week: week(TOUR, { a: ['tour-1'], b: ['tour-1'], c: ['tour-2'] }) }));
    expect(of(1 + NEAR_WEIGHT - 0.01)).toEqual(['ab']);
    expect(of(1 + NEAR_WEIGHT + 0.01)).toEqual(['ac']);
  });

  it('a place on a later day does not count yet, and a team already has each other', () => {
    const later: Row[] = [['talk', 25, '14:00', '15:00'], ['tour', 26, '14:00', '17:00', 'tour-1'], ['last', 27, '10:00', '11:00']];
    const between = pulls({ ab: 1, ac: 1.1 });
    expect(names(round({ people: ['a', 'b', 'c'], between, week: week(later, { a: ['tour-1'], b: ['tour-1'] }) }))).toEqual(['ac']);
    expect(names(round({ people: ['a', 'b', 'c'], between, week: week(TOUR, { a: ['tour-1', 'team-1'], b: ['tour-1', 'team-1'] }) }))).toEqual(['ac']);
    /* and still suggested when what they share is clearly the strongest */
    expect(round({ people: ['a', 'b', 'c'], between: pulls({ ab: 2, ac: 1.1 }), week: week(TOUR, { a: ['tour-1', 'team-1'], b: ['tour-1', 'team-1'] }) })).toMatchObject([{ first: 'a', second: 'b', near: false }]);
  });

  it('never a pair suggested before, in either order, and each person once a round', () => {
    expect(round({ people: ['a', 'b'], between: () => 5, before: [['b', 'a']] })).toEqual([]);
    const pairs = round({ people: ['a', 'b', 'c', 'd', 'e', 'f'], between: () => 1 });
    expect(new Set(names(pairs).join('')).size).toBe(6);
  });

  it('the same whatever order people, pairs and moments arrive in', () => {
    const people = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const between = pulls({ ab: 1, bc: 1, cd: 1, de: 1, ef: 1, fg: 1, ag: 1, ad: 0.5 });
    const input = { people, between, before: [['a', 'b'], ['c', 'd']] as Array<[string, string]>, week: week(TOUR, { a: ['tour-1'], g: ['tour-1'] }) };
    const turned = { ...input, people: [...people].reverse(), before: [['d', 'c'], ['b', 'a']] as Array<[string, string]>, week: { ...input.week, moments: [...input.week.moments].reverse() } };
    expect(round(turned)).toEqual(round(input));
  });
});

describe('turns', () => {
  it('one pair is parted when that leaves nobody alone', () => {
    /* b and c are strongest, and would leave a and d with nobody */
    expect(names(round({ people: ['a', 'b', 'c', 'd'], between: pulls({ bc: 3, ab: 1, cd: 1 }) }))).toEqual(['ab', 'cd']);
  });

  it('of three, a different one sits out each time, and all three pairs are had', () => {
    const before: Array<[string, string]> = [];
    const sat = [1, 2, 3].map((n) => {
      const [pair] = round({ people: ['a', 'b', 'c'], between: pulls({ ab: 3, ac: 2, bc: 1 }), before, round: String(n) });
      before.push([pair!.first, pair!.second]);
      return ['a', 'b', 'c'].find((id) => id !== pair!.first && id !== pair!.second);
    });
    expect([...sat].sort()).toEqual(['a', 'b', 'c']);
  });

  it('when somebody must sit out, it is one who has already found somebody', () => {
    const before: Array<[string, string]> = [['a', 'x'], ['b', 'y'], ['c', 'z']];
    const of = (mutual: Array<[string, string]>) => names(round({ people: ['a', 'b', 'c'], between: pulls({ ab: 3, ac: 2, bc: 1 }), before, mutual }));
    expect(of([])).toEqual(['ab']);
    expect(of([['b', 'y']])).toEqual(['ac']);
  });
});

describe('the next chance', () => {
  const chance = (moments: Row[], memberOf: Record<string, string[]>, now: Date) => chancesIn(week(moments, memberOf), now)('a', 'b').chance;
  const both = (...ids: string[]) => ({ a: ids, b: ids });

  it('is the small place they are both about to be in, whose moment it names', () => {
    expect(chance(TOUR, both('tour-1'), on(25, '12:00'))).toEqual({ kind: 'tour', momentId: 'tour', at: on(25, '14:00') });
    expect(chance([['ride', 25, '18:00', '19:00', 'bus-1'], ['last', 26, '10:00', '11:00']], both('bus-1'), on(25, '12:00'))).toMatchObject({ kind: 'bus', momentId: 'ride' });
  });

  it('is never one that has begun, or that begins before anybody could act on it', () => {
    expect(chance(TOUR, both('tour-1'), on(25, '13:30'))).toMatchObject({ kind: 'tour' });
    for (const late of ['13:31', '14:00', '15:00']) expect(chance(TOUR, both('tour-1'), on(25, late))).toEqual({ kind: 'evening', momentId: null, at: on(25, '18:00') });
  });

  it('is not a tour only one of them is on, nor one somebody never said is theirs', () => {
    expect(chance(TOUR, { a: ['tour-1'], b: ['tour-2'] }, on(25, '12:00'))).toMatchObject({ kind: 'evening' });
    expect(chance(TOUR, { a: ['tour-1'] }, on(25, '12:00'))).toMatchObject({ kind: 'evening' });
  });

  it('is an evening only where the schedule leaves one', () => {
    const dinner = (from: string, to: string): Row[] => [['dinner', 25, from, to], ['last', 26, '10:00', '11:00']];
    const evening = (rows: Row[], memberOf = {}, now = on(25, '17:00')) => { const one = chance(rows, memberOf, now); return one?.kind === 'evening' ? one.at : one?.kind; };
    expect(evening(dinner('18:00', '20:00'))).toEqual(on(25, '20:00'));
    /* a gap before it long enough to talk in */
    expect(evening(dinner('19:30', '22:30'))).toEqual(on(25, '18:00'));
    /* filled to the end: the next thing is tomorrow, with everybody */
    expect(evening(dinner('17:45', '22:00'), {}, on(25, '17:30'))).toBe('everyone');
    /* pressed in the evening, it is what is left of it; then it is over */
    expect(evening(dinner('18:00', '20:00'), {}, on(25, '20:30'))).toEqual(on(25, '21:00'));
    expect(evening(dinner('18:00', '20:00'), {}, on(25, '21:15'))).toBe('everyone');
    /* a night out with another tour fills the evening of who is on it, and of who never said they are not */
    const night: Row[] = [['night', 25, '18:00', '22:30', 'tour-2'], ['last', 26, '10:00', '11:00']];
    expect(evening(night, both('tour-1'))).toEqual(on(25, '18:00'));
    expect(evening(night, { a: ['tour-1'], b: ['tour-2'] })).toBe('everyone');
    expect(evening(night, { a: ['tour-1'] })).toBe('everyone');
  });

  it('is not the evening of the last day, nor anything once the week is over', () => {
    expect(chance([['last', 25, '10:00', '11:00']], {}, on(25, '12:00'))).toBeNull();
    expect(chance([], both('team-1'), on(25, '12:00'))).toBeNull();
    /* before the week begins it is the week's own first day, not tonight */
    expect(chance(TOUR, {}, on(20, '12:00'))).toEqual({ kind: 'evening', momentId: null, at: on(25, '18:00') });
  });

  it('keeps the cohort\'s clock through a change of the hour', () => {
    const spring: Week = { zone: 'America/Los_Angeles', groupings: GROUPINGS, memberOf: new Map(), moments: [
      { id: 'one', startsAt: new Date('2027-03-14T17:00:00Z'), endsAt: new Date('2027-03-14T18:00:00Z'), groupingId: null },
      { id: 'two', startsAt: new Date('2027-03-15T17:00:00Z'), endsAt: new Date('2027-03-15T18:00:00Z'), groupingId: null }] };
    expect(chancesIn(spring, new Date('2027-03-14T19:00:00Z'))('a', 'b').chance).toEqual({ kind: 'evening', momentId: null, at: new Date('2027-03-15T01:00:00Z') });
  });

  it('every pair of a round carries one while the week has one', () => {
    const people = Array.from({ length: 12 }, (_, n) => `p${String(n).padStart(2, '0')}`);
    const pairs = round({ people, between: () => 1, week: week(TOUR, { p00: ['tour-1'], p01: ['tour-1'] }) });
    expect(pairs).toHaveLength(6);
    for (const pair of pairs) { expect(pair.pull).toBe(1); expect(pair.chance!.at.getTime()).toBeGreaterThan(on(25, '12:00').getTime()); }
  });
});

describe('a cohort of 150, invented (the table is in the goal\'s log)', () => {
  it('reaches the goal\'s 95%, keeps what people share, and puts more of them in one place than the hard filter does', async () => {
    const [today, filter, near] = [await runWeeks(COHORT, 4, 'today'), await runWeeks(COHORT, 4, 'only those who share a place'), await runWeeks(COHORT, 4, 'near')];
    expect(near.inTheWeek).toBeGreaterThan(0.95);
    expect(near.inARound).toBeGreaterThanOrEqual(today.inARound);
    expect(near.pull).toBeGreaterThan(0.92 * today.pull);
    expect(near.pull).toBeGreaterThan(filter.pull);
    expect(near.placeToday).toBeGreaterThan(today.placeToday + 0.08);
    expect(near.ownTeam).toBeLessThan(today.ownTeam);
    /* nobody is always last */
    expect(near.satOut).toBeLessThanOrEqual(1);
  }, 60_000);

  it('of five people it does no worse than today\'s', async () => {
    const [today, near] = [await runWeeks(FIVE, 40, 'today', { rounds: FIVE_ROUNDS }), await runWeeks(FIVE, 40, 'near', { rounds: FIVE_ROUNDS })];
    expect(near.inARound).toBeGreaterThanOrEqual(today.inARound);
    expect(near.inTheWeek).toBeGreaterThanOrEqual(today.inTheWeek);
  });
});
