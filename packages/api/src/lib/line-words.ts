/**
 * THE WORDS A LINE STANDS ON, NAMED BY WHO WROTE IT (2026-12-29; off unless
 * `WAKA_LINE_WORDS=1`). Code finds a word two inspirations share, or one the
 * line says. It cannot find "끝나고" and "아직" under a line about after and
 * before. The writer knew, so it is asked for them in the call it already
 * makes: the words in the new one, and the words in the earlier one it cites
 * first.
 *
 * Kept only if BOTH stand word for word in what is shown of their own
 * inspiration, begin and end where words do, and are short: a light is a
 * claim, and a sentence lit whole says nothing. Otherwise nothing is kept and
 * the light is code's own (`litPair`). Looked for again on every read, so
 * words since edited away are simply not lit.
 *
 * NO MIGRATION: they are in `save_reactions.moment`, which nothing has written
 * or read since 0130, under a key of their own. They are the person's words,
 * and go with the row, which goes when either inspiration changes or leaves.
 */
import { standsSpan } from './shared-words.js';

export interface LineWords { own: string; other: string }

/** A few words, never a passage. */
export const LINE_WORDS_MAX_CHARS = 40, LINE_WORDS_MAX_WORDS = 6;
const brief = (words: string) => words.length <= LINE_WORDS_MAX_CHARS && words.split(/\s+/u).length <= LINE_WORDS_MAX_WORDS;

/** What may be stored of what the writer named. */
export function keptLineWords(named: Partial<LineWords> | null | undefined, own: string, other: string): LineWords | null {
  const a = named?.own?.trim() ?? '', b = named?.other?.trim() ?? '';
  return a && b && brief(a) && brief(b) && standsSpan(own, a) && standsSpan(other, b) ? { own: a, other: b } : null;
}

/** As it is stored, and as it is read back: anything else in the column is not ours. */
export const storeLineWords = (words: LineWords) => ({ standsOn: words });
export function readLineWords(stored: unknown): LineWords | null {
  const on = (stored as { standsOn?: Partial<LineWords> } | null)?.standsOn;
  return typeof on?.own === 'string' && typeof on.other === 'string' ? { own: on.own, other: on.other } : null;
}
