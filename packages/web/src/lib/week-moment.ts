/**
 * WHICH MOMENT IS IT (goal `the-week-comes-home`, task E1)?
 *
 * A save made during a talk belongs to that talk without the student saying
 * so. The schedule's times are instants, so "now" is compared as an instant;
 * the cohort's timezone only decides how a time is written. Between talks the
 * one that ended last today still holds (a thought often lands just after),
 * until the next begins. Before the first talk of the day, none. A talk the
 * organizer took off the schedule is never the one that is on: it is still
 * listed for whoever wrote in it, and that is all.
 *
 * TOURS RUN AT THE SAME TIME (Phase 9). The first in the list was taken, so a
 * save made on one tour stood under another. Now their own wins (`mine`, the
 * word they gave), and where they said nothing, or two could be it, there is
 * none. The server asks the same (`packages/api/src/lib/moment-clock.ts`).
 */
import type { ApiCohortMoment } from "./api/cohorts";

/** How long after a talk ends a save still belongs to it, if nothing has begun since. */
export const MOMENT_AFTERGLOW_MS = 90 * 60 * 1000;

/** Of several at one time: their own, or the only one if it is everybody's. Else none. */
function theOne(together: readonly ApiCohortMoment[]): ApiCohortMoment | null {
  const own = together.filter((moment) => moment.mine === true);
  const from = own.length ? own : together;
  return from.length === 1 && from[0]!.mine !== null ? from[0]! : null;
}
/** What may be theirs: not taken off, and not surely another team's or bus's. */
const theirs = (every: readonly ApiCohortMoment[]) => every.filter((moment) => !moment.removed && moment.mine !== false);

/** On the schedule and on right now, whoever it is for. */
export const isOn = (moment: ApiCohortMoment, now: number): boolean => !moment.removed && Date.parse(moment.startsAt) <= now && now < Date.parse(moment.endsAt);

export function momentAt(every: readonly ApiCohortMoment[], now: number): ApiCohortMoment | null {
  const begun = theirs(every).filter((moment) => Date.parse(moment.startsAt) <= now);
  if (begun.some((moment) => isOn(moment, now))) return momentNow(begun, now);
  if (!begun.length) return null;
  const last = begun.reduce((a, b) => (Date.parse(b.endsAt) > Date.parse(a.endsAt) ? b : a));
  const held = theOne(begun.filter((moment) => Date.parse(moment.startsAt) < Date.parse(last.endsAt) && Date.parse(last.startsAt) < Date.parse(moment.endsAt)));
  return held && now - Date.parse(held.endsAt) <= MOMENT_AFTERGLOW_MS ? held : null;
}

/** The next choice in the one-tap cycle: each moment of the day around now, then none. */
export function nextMoment(moments: readonly ApiCohortMoment[], current: string | null, now: number): string | null {
  const day = moments.filter((moment) => !moment.removed && Math.abs(Date.parse(moment.startsAt) - now) < 24 * 60 * 60 * 1000).map((moment) => moment.id);
  const ring: Array<string | null> = [...day, null];
  const at = ring.indexOf(current);
  return ring[(at + 1) % ring.length] ?? null;
}

/** Strict start-to-end check for what is live on stage right now (no afterglow). */
export function momentNow(moments: readonly ApiCohortMoment[], now: number): ApiCohortMoment | null {
  return theOne(theirs(moments).filter((moment) => isOn(moment, now)));
}

/** On now, for a team, bus or tour they said nothing of, and none of their own is on: only they can say. */
export function unsaidNow(moments: readonly ApiCohortMoment[], now: number): ApiCohortMoment[] {
  const on = theirs(moments).filter((moment) => isOn(moment, now));
  return on.some((moment) => moment.mine) ? [] : on.filter((moment) => moment.mine === null);
}

/** The talks already begun and still on the schedule, the latest first; none before the first. */
export function talksBegun(moments: readonly ApiCohortMoment[], now: number): ApiCohortMoment[] {
  return moments.filter((moment) => !moment.removed && Date.parse(moment.startsAt) <= now).sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
}
