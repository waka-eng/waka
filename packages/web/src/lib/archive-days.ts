/**
 * THE ARCHIVE BY DAY: months, then the days in them, then what was saved.
 *
 * Founder, 2026-11-30, choosing "C · Days": "I feel like inspiration the time
 * and sequence matters ... how often this is saved ... time is a very
 * important axis, therefore it should be emphasized in how people see
 * inspirations."
 *
 * So the archive is grouped by the calendar the person lives in (their own
 * clock, not the server's), newest first, and each month carries a strip of
 * day lights. A light says only that something was kept that day and, in
 * two or three steps of brightness, roughly how much. It never says how many:
 * states render, numerals never.
 */

/** The rows this reads: anything with a capture moment. */
export interface Dated { id: string; capturedMs: number }

export interface ArchiveDay<T extends Dated> {
  /** `YYYY-MM-DD` on the reader's own clock. */
  key: string;
  /** Local midnight of this date. */
  ms: number;
  rows: T[];
}

export interface ArchiveMonth<T extends Dated> {
  /** `YYYY-MM` on the reader's own clock. */
  key: string;
  /** Local midnight on the first of the month. */
  ms: number;
  /** Newest day first, as the rows arrived. */
  days: ArchiveDay<T>[];
}

/** One dot on a month's strip. `level` 0 is a day with nothing kept. */
export interface DayLight {
  key: string;
  ms: number;
  level: 0 | 1 | 2 | 3;
  today: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `YYYY-MM-DD` of a moment, as the reader's own clock names it. */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** `YYYY-MM` of a moment, as the reader's own clock names it. */
export function monthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/**
 * Rows, newest first, into months and days (see `byTime`). The order the rows already have
 * is kept: no sort here, so there is no second opinion about which of two
 * saves came first.
 */
export function archiveMonths<T extends Dated>(rows: readonly T[], now = Number.POSITIVE_INFINITY): ArchiveMonth<T>[] {
  const months: ArchiveMonth<T>[] = [];
  for (const row of rows) {
    /* A save stamped after "now" (a clock a little ahead of this one) is
       today's: the strip stops at today, so the thread must too. */
    const at = Math.min(row.capturedMs, now);
    const d = new Date(at);
    const mKey = monthKey(at), dKey = dayKey(at);
    let month = months.find((one) => one.key === mKey);
    if (!month) {
      month = { key: mKey, ms: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), days: [] };
      months.push(month);
    }
    let day = month.days.find((one) => one.key === dKey);
    if (!day) {
      day = { key: dKey, ms: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), rows: [] };
      month.days.push(day);
    }
    day.rows.push(row);
  }
  return months;
}

/**
 * HOW BRIGHT A DAY BURNS, in three steps and never a number. One save is a
 * light; two is a brighter one; three or more is the brightest the strip
 * draws. Absolute rather than relative to the busiest day: the strip is read
 * a month at a time, and a quiet month should not light up just because it
 * was quiet everywhere.
 */
export function lightLevel(count: number): 0 | 1 | 2 | 3 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  return 3;
}

/**
 * Every date of a month as a light, oldest first, the way a month is read.
 * The month you are in stops at today: a day that has not happened is not a
 * quiet day.
 */
export function monthLights<T extends Dated>(month: Pick<ArchiveMonth<T>, "ms" | "days">, now: number): DayLight[] {
  const first = new Date(month.ms);
  const year = first.getFullYear(), index = first.getMonth();
  const length = new Date(year, index + 1, 0).getDate();
  const today = new Date(now);
  const thisMonth = today.getFullYear() === year && today.getMonth() === index;
  const last = thisMonth ? today.getDate() : length;
  const counts = new Map(month.days.map((day) => [day.key, day.rows.length]));
  const out: DayLight[] = [];
  for (let date = 1; date <= last; date += 1) {
    const ms = new Date(year, index, date).getTime();
    const key = dayKey(ms);
    out.push({ key, ms, level: lightLevel(counts.get(key) ?? 0), today: thisMonth && date === today.getDate() });
  }
  return out;
}

/**
 * A row put where its moment belongs among rows that are newest first,
 * replacing any row with the same id. A row brought back from Trash keeps
 * its original date, so appending it would file it on the wrong day of the
 * thread; this is the one way a single row joins the list.
 */
export function byTime<T extends Dated>(rows: readonly T[], row: T): T[] {
  const rest = rows.filter((one) => one.id !== row.id);
  const at = rest.findIndex((one) => one.capturedMs < row.capturedMs);
  return at < 0 ? [...rest, row] : [...rest.slice(0, at), row, ...rest.slice(at)];
}
