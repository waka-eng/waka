import { useEffect } from 'react';

import { dayKey } from './archive-days';
import { lineMark } from './line-mark';
import { LINE_MET_MS } from './line-met';

/**
 * ═══ WHICH LINES WERE READ, AND ON WHAT DAY (2026-12-28) ══════════════════
 * Home opened the next morning on the line it had closed on, with another the
 * person had never been shown standing behind it. So the first line of a later
 * day is one not read yet, when the reading holds one (`homeLines`). What was
 * read TODAY changes nothing today: the first line never moves under them.
 * A mark of the words and the day, on this device only; never the words.
 */
const KEPT = 60;
const key = (scope: string) => `waka:lines-read:${scope}`;
type Read = Array<[mark: string, day: string]>;
function stored(scope: string): Read {
  try { const rows: unknown = JSON.parse(localStorage.getItem(key(scope)) ?? '[]'); return Array.isArray(rows) ? rows.filter(row => Array.isArray(row) && row.length === 2) as Read : []; }
  catch { return []; }
}

/** True for a line first read before `day`. */
export function readBefore(scope: string, day: string): (body: string) => boolean {
  const before = new Set(stored(scope).filter(row => row[1] < day).map(row => row[0]));
  return body => before.has(lineMark(body));
}

/** Keeps that this line was in front of them, once it has been for a moment. */
export function useLineRead(scope: string | null, body: string | null): void {
  useEffect(() => {
    if (!scope || !body) return undefined;
    const id = window.setTimeout(() => {
      if (document.visibilityState === 'hidden') return;
      const rows = stored(scope), mark = lineMark(body);
      if (rows.some(row => row[0] === mark)) return;
      try { localStorage.setItem(key(scope), JSON.stringify([...rows, [mark, dayKey(Date.now())]].slice(-KEPT))); } catch { /* the next day opens as this one did */ }
    }, LINE_MET_MS);
    return () => window.clearTimeout(id);
  }, [scope, body]);
}
