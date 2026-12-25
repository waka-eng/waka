/**
 * WHICH MOMENT IS IT (goal `the-week-comes-home`, task E1)?
 *
 * A save made during a talk belongs to that talk without the student saying
 * so. The schedule's times are instants, so "now" is compared as an instant;
 * the cohort's timezone only decides how a time is written. Between talks the
 * one that ended last today still holds (a thought often lands just after),
 * until the next begins. Before the first talk of the day, none.
 */
import type { ApiCohortMoment } from "./api/cohorts";

/** How long after a talk ends a save still belongs to it, if nothing has begun since. */
export const MOMENT_AFTERGLOW_MS = 90 * 60 * 1000;

export function momentAt(moments: readonly ApiCohortMoment[], now: number): ApiCohortMoment | null {
  let held: ApiCohortMoment | null = null;
  for (const moment of moments) {
    const starts = Date.parse(moment.startsAt), ends = Date.parse(moment.endsAt);
    if (starts <= now && now < ends) return moment;
    if (ends <= now && now - ends <= MOMENT_AFTERGLOW_MS && (!held || Date.parse(held.endsAt) < ends)) held = moment;
  }
  if (held && moments.some((moment) => Date.parse(moment.startsAt) > Date.parse(held!.endsAt) && Date.parse(moment.startsAt) <= now)) return null;
  return held;
}

/** The next choice in the one-tap cycle: each moment of the day around now, then none. */
export function nextMoment(moments: readonly ApiCohortMoment[], current: string | null, now: number): string | null {
  const day = moments.filter((moment) => Math.abs(Date.parse(moment.startsAt) - now) < 24 * 60 * 60 * 1000).map((moment) => moment.id);
  const ring: Array<string | null> = [...day, null];
  const at = ring.indexOf(current);
  return ring[(at + 1) % ring.length] ?? null;
}

/** The talk on now, or the last one begun; none before the first. */
export function latestTalk(moments: readonly ApiCohortMoment[], now: number): ApiCohortMoment | null {
  return moments.reduce<ApiCohortMoment | null>((latest, moment) =>
    (Date.parse(moment.startsAt) <= now && (!latest || Date.parse(moment.startsAt) > Date.parse(latest.startsAt)) ? moment : latest), null);
}
