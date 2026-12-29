/**
 * WHICH MOMENT THE CLOCK SAYS, FOR ONE PERSON (goal `the-week-comes-home`,
 * Phase 9). Tours run at the same time, and a save made on one of them was put
 * under whichever stood first in the schedule: somebody else's tour. So the
 * clock is asked together with what the person said of themselves.
 *
 *   mine: undefined  everybody's moment
 *   mine: true       of the team, bus or tour they said is theirs
 *   mine: false      surely another's: they said a different team or bus
 *   mine: null       one they said nothing of. A tour stays this even when they
 *                    said another, because a week may hold several
 *
 * Their own wins. Without one there must be a single moment, and everybody's.
 * Anything else is nobody's guess to make: none.
 *
 * The web asks the same of the same schedule (`packages/web/src/lib/week-moment.ts`).
 */
export type Mine = boolean | null;
export interface ClockMoment { id: string; startsAt: string | Date; endsAt: string | Date; mine?: Mine; removed?: boolean }

/** A talk holds this long after it ends, if nothing has begun since: a thought often lands just after. */
export const MOMENT_AFTERGLOW_MS = 90 * 60 * 1000;
const ms = (at: string | Date) => new Date(at).getTime();

function theOne<T extends ClockMoment>(together: readonly T[]): T | null {
  const own = together.filter((one) => one.mine === true);
  const from = own.length ? own : together;
  return from.length === 1 && from[0]!.mine !== null ? from[0]! : null;
}
const theirs = <T extends ClockMoment>(every: readonly T[]) => every.filter((one) => !one.removed && one.mine !== false);

/** On at that moment, and no longer than it was on. */
export function momentOn<T extends ClockMoment>(every: readonly T[], at: number): T | null {
  return theOne(theirs(every).filter((one) => ms(one.startsAt) <= at && at < ms(one.endsAt)));
}

/** The one on, or just after it the one that ended last. */
export function momentAt<T extends ClockMoment>(every: readonly T[], at: number): T | null {
  const begun = theirs(every).filter((one) => ms(one.startsAt) <= at);
  if (begun.some((one) => at < ms(one.endsAt))) return momentOn(begun, at);
  if (!begun.length) return null;
  const last = begun.reduce((a, b) => (ms(b.endsAt) > ms(a.endsAt) ? b : a));
  const held = theOne(begun.filter((one) => ms(one.startsAt) < ms(last.endsAt) && ms(last.startsAt) < ms(one.endsAt)));
  return held && at - ms(held.endsAt) <= MOMENT_AFTERGLOW_MS ? held : null;
}
