import { useCallback, useEffect } from 'react';

import { reportLineMet } from './api/top-of-mind';
import { lineMark } from './line-mark';

/**
 * ═══ THE LINE WAS SEEN, AND THE LINE WAS OPENED (docs/what-lands.md) ══════
 *
 * What a person does with home's line is kept where they do it: an answer, a
 * chat, a dismissal. Two things were kept nowhere: that the line was in front
 * of them at all, and that they opened it to what it stands on. Without the
 * first, a line nobody saw looks like one they passed over.
 *
 * ONLY WHEN THE SERVER SAYS SO. The reading carries `lineReports` while
 * `WAKA_LINE_LANDING` is on; without it home passes no scope and nothing is
 * sent or stored.
 *
 * NOTHING ON SCREEN DEPENDS ON THIS. It is sent after the line is up, once
 * for each wording on this device, and a failure is dropped: the next visit
 * tries again. The words are not sent and not stored, only the line's id.
 */

/** In front of them this long, with the window showing, before it was seen. */
export const LINE_MET_MS = 2_000;

/** Runs once this has been on a showing window for `ms`: a window put away starts the wait again when it is back. Returns the undoing. */
export function whenInFront(ms: number, run: () => void): () => void {
  let timer: number | undefined;
  const wait = () => {
    window.clearTimeout(timer);
    if (document.visibilityState === 'hidden') return;
    if (ms) timer = window.setTimeout(run, ms); else run();
  };
  wait();
  document.addEventListener('visibilitychange', wait);
  return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', wait); };
}

const key = (scope: string, act: 'seen' | 'opened') => `waka:line-met:${act}:${scope}`;

function report(scope: string, line: { id: string; body: string }, act: 'seen' | 'opened'): void {
  const mark = lineMark(line.body);
  try {
    if (localStorage.getItem(key(scope, act)) === mark) return;
    localStorage.setItem(key(scope, act), mark);
  } catch { return; }
  void reportLineMet(line.id, act).catch(() => {
    try { if (localStorage.getItem(key(scope, act)) === mark) localStorage.removeItem(key(scope, act)); } catch { /* nothing to take back */ }
  });
}

/** `scope`: the person's own profile, or null where it is not their line to
 * report. Returns what to call when they open it. */
export function useLineMet(scope: string | null, line: { id: string; body: string } | null, looking: boolean): () => void {
  const id = line?.id ?? null, body = line?.body ?? null;
  useEffect(() => {
    if (!scope || !id || !body || !looking) return;
    return whenInFront(LINE_MET_MS, () => report(scope, { id, body }, 'seen'));
  }, [scope, id, body, looking]);
  return useCallback(() => { if (scope && id && body) report(scope, { id, body }, 'opened'); }, [scope, id, body]);
}

/**
 * A QUESTION WAS IN FRONT OF THEM, whichever dot said it: months on, one they
 * saved the answer to may come back (`WAKA_ASKED_BEFORE`), and only one that
 * was really seen. Once for each wording on this device; the server keeps the
 * first time.
 */
export function useQuestionShown(scope: string | null, line: { id: string; body: string } | null, looking: boolean): void {
  const id = line?.id ?? null, body = line?.body ?? null;
  useEffect(() => {
    if (!scope || !id || !body || !looking || !/[?？]/u.test(body)) return;
    return whenInFront(LINE_MET_MS, () => {
      const at = `waka:line-met:question:${scope}`, mark = `${id}:${lineMark(body)}`;
      const told = (): string[] => { try { const held: unknown = JSON.parse(localStorage.getItem(at) ?? '[]'); return Array.isArray(held) ? held.filter(row => typeof row === 'string') : []; } catch { return []; } };
      const keep = (rows: string[]) => { try { localStorage.setItem(at, JSON.stringify(rows.slice(-QUESTIONS_TOLD))); } catch { /* it is told again next time */ } };
      if (told().includes(mark)) return;
      keep([...told(), mark]);
      void reportLineMet(id, 'seen').catch(() => keep(told().filter(row => row !== mark)));
    });
  }, [scope, id, body, looking]);
}
/** How many this device remembers telling. */
const QUESTIONS_TOLD = 24;
