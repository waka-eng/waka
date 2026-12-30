import { dayKey } from './archive-days';

/** The hour a day begins at, for what home says first. */
const DAY_BEGINS_HOUR = 4;
/** The day a moment belongs to, for what home says first. */
export const openingDay = (ms = Date.now()): string => { const at = new Date(ms); at.setHours(at.getHours() - DAY_BEGINS_HOUR); return dayKey(at.getTime()); };

/** With WAKA this lately, coming back is going on with what they were reading. */
const STILL_AT_IT_MS = 30 * 60_000;
/**
 * WHETHER COMING BACK OPENS ANOTHER DAY (2026-12-30). A later day than the one that stands, and never under somebody who
 * was here a moment ago: at four in the morning, or where a flight had landed, one glance at another window put the first
 * line in the place of the second. An earlier day (a journey west, a clock set back) opens nothing. `was`: when they last
 * pressed anything here, or left it.
 */
export const opensAnotherDay = (stands: string, was: number, now = Date.now()): boolean => openingDay(now) > stands && Math.abs(now - was) >= STILL_AT_IT_MS;
