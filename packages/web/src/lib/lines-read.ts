import { useEffect } from 'react';

import { dayKey } from './archive-days';
import { lineMark } from './line-mark';
import { LINE_MET_MS, whenInFront } from './line-met';

/**
 * ═══ WHICH LINES WERE READ, AND ON WHAT DAY (2026-12-28) ══════════════════
 * Home opened the next morning on the line it had closed on, with another the
 * person had never been shown standing behind it. So the first line of a later
 * day is one not read yet, when the reading holds one (`homeLines`). What was
 * read TODAY changes nothing today: the first line never moves under them.
 *
 * AND WHEN ALL OF THEM WERE READ, THE ONE READ LONGEST AGO (2026-12-29). Someone who
 * saves nothing for a while met one sentence every day. So the last day a line was
 * read is kept, and the last day it stood first: the dots behind are read on the same
 * day as the first line, and that alone could not tell yesterday's first line apart.
 * Beside the last day stands the one before it, because a line read today must count
 * today as it did this morning, or the second opening would choose another.
 * A mark of the words and the days, on this device only; never the words.
 */
const KEPT = 60;
const key = (scope: string, first = false) => `waka:lines-${first ? 'first' : 'read'}:${scope}`;
type Read = [mark: string, day: string, before?: string];
function stored(at: string): Read[] {
  try { const rows: unknown = JSON.parse(localStorage.getItem(at) ?? '[]'); return Array.isArray(rows) ? rows.filter(row => Array.isArray(row) && (row.length === 2 || row.length === 3)) as Read[] : []; }
  catch { return []; }
}
function keep(at: string, mark: string, today: string): void {
  const rows = stored(at), had = rows.find(row => row[0] === mark);
  if (had?.[1] === today) return;
  try { localStorage.setItem(at, JSON.stringify([...rows.filter(row => row !== had), had ? [mark, today, had[1]] : [mark, today]].slice(-KEPT))); } catch { /* the next day opens as this one did */ }
}

/** When a line was last read before `day`, and last stood first: later sorts after. Null for one never read before it. */
export function readBefore(scope: string, day: string): (body: string) => string | null {
  const [read, led] = [false, true].map(first => new Map(stored(key(scope, first)).flatMap(([mark, last, before]) => {
    const on = last < day ? last : before;
    return on && on < day ? [[mark, on] as const] : [];
  })));
  return body => { const mark = lineMark(body), on = read!.get(mark); return on ? `${on} ${led!.get(mark) ?? ''}` : null; };
}

/** Whether these words stood first today: what home said as theirs this morning it does not doubt this afternoon. */
export function stoodToday(scope: string): (body: string) => boolean {
  const today = dayKey(Date.now()), marks = new Set(stored(key(scope, true)).filter(row => row[1] === today).map(row => row[0]));
  return body => marks.has(lineMark(body));
}

/** What they wrote themselves is read as they write it (`Not quite`), though it may not have stood first yet (`homeLines`). */
export function keepRead(scope: string, body: string): void { keep(key(scope), lineMark(body), dayKey(Date.now())); }

/** Keeps that this line was in front of them, once it has been for a moment; `first`: as the first line. */
export function useLineRead(scope: string | null, body: string | null, first = false): void {
  useEffect(() => {
    if (!scope || !body) return undefined;
    return whenInFront(LINE_MET_MS, () => {
      const mark = lineMark(body), today = dayKey(Date.now());
      keep(key(scope), mark, today);
      if (first) keep(key(scope, true), mark, today);
    });
  }, [scope, body, first]);
}
