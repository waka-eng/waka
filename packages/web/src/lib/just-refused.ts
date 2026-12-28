/**
 * ═══ WHAT THEY JUST SAID NO TO IS NOT SAID AGAIN (2026-12-29) ═══════════════
 *
 * They pressed No on a pattern, home closed the sitting, and the next thing in
 * its bubble was that sentence, named "lately on your mind". The server had
 * already taken it off (`hidden-lines`); this page went on showing the reading it
 * held. So the page takes it off itself, at the press, by the same rule
 * (`isTheSameSentence`), and asks for the reading again. A line they pinned,
 * rewrote or put right is theirs and stays, as it does there.
 */
import type { Entry } from './data';
import { isTheSameSentence } from './same-thought';

export function withoutRefused<Rows extends readonly Entry[] | null>(entries: Rows, refused: readonly string[]): Rows | Entry[] {
  if (!entries || !refused.length) return entries;
  return entries.filter(row => row.pinned || row.locked || row.old || !isTheSameSentence(row.body, refused)).map(row => {
    const under = row.citedSignals.filter(cited => !isTheSameSentence(cited.statement, refused));
    const gone = Boolean(row.states && !row.states.old && isTheSameSentence(row.states.text, refused));
    return gone || under.length !== row.citedSignals.length ? { ...row, citedSignals: under, ...(gone ? { states: null } : {}) } : row;
  });
}
