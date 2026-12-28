import { dayKey } from './archive-days';

/**
 * ═══ "LATER" IS NOT AGAIN TODAY (2026-12-29) ══════════════════════════════
 *
 * "나중에" under a question home asked put the bubble back on its first line and
 * left the question on its dot, and a reload asked it again. Now it is not asked
 * again that day, on this device, by this person; the next day it may be. Nothing
 * is sent: it is no answer. Only that button says it; leaving any other way does not.
 * The questions' ids and the day, never their words.
 */
const key = (scope: string) => `waka:put-off:${scope}`;
function today(scope: string): string[] {
  try { const held = JSON.parse(localStorage.getItem(key(scope)) ?? 'null') as { day?: unknown; ids?: unknown } | null;
    return held?.day === dayKey(Date.now()) && Array.isArray(held.ids) ? held.ids.filter(id => typeof id === 'string') : []; }
  catch { return []; }
}
export function putOff(scope: string | null | undefined, id: string): void {
  if (!scope) return;
  try { localStorage.setItem(key(scope), JSON.stringify({ day: dayKey(Date.now()), ids: [...new Set([...today(scope), id])] })); } catch { /* it is only gone until a reload */ }
}
/** The rows they have not put off today. */
export function notPutOff<Row extends { id: string }>(scope: string | null | undefined, rows: readonly Row[]): Row[] {
  const held = scope ? new Set(today(scope)) : new Set<string>();
  return rows.filter(row => !held.has(row.id));
}
