/**
 * THE FIRST QUESTIONS LEAVE WITH THE DOCUMENT (2026-12-29).
 *
 * Every opening asks who this is, and home asks for its line, its first page
 * and its patterns. On a slow phone those waited two seconds for the script
 * that asks them to arrive. The line of script in the document
 * (`pages-ahead.ts`) asks the same addresses in the same words while the
 * script is still coming, and leaves the answers here for the client to take.
 *
 * NOTHING NEW IS KNOWN OR KEPT. The same cookie goes with them, so the server
 * decides as it always does; the answers live in this page's memory, each is
 * handed over once, and any write, or a few seconds, drops what nobody took.
 */
export interface AskedAhead { at: number; sent: Record<string, Promise<Response>> }
declare global { interface Window { __wakaAsked?: AskedAhead } }

/** An answer older than this is asked for again. */
export const ASKED_FRESH_MS = 20_000;

/** The answer already on its way for this read, or null: ask. */
export function askedAhead(url: string, init: RequestInit): Promise<Response> | null {
  if (typeof window === 'undefined' || !window.__wakaAsked) return null;
  const { at, sent } = window.__wakaAsked;
  if ((init.method ?? 'GET').toUpperCase() !== 'GET' || performance.now() - at > ASKED_FRESH_MS) { delete window.__wakaAsked; return null; }
  const found = sent[url];
  if (!found) return null;
  delete sent[url];
  const signal = init.signal;
  if (!signal) return found;
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) { stop(); return; }
    signal.addEventListener('abort', stop, { once: true });
    found.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}
