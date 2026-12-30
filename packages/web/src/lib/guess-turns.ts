/**
 * ═══ WHICH EARLY GUESS HOME SAYS (2026-12-30) ══════════════════════════════
 *
 * Before there is a reading home says one guess, and it said the same one on every
 * day until something new was saved. The server sends the guesses that still hold
 * (`readCurrentHunch`), and home chooses, as it does among the lines of a reading
 * (`home-lines`): which day it is, and what was in front of them, only the device knows.
 *
 * AS THEY FELT AT IT (`line-reactions`). One that moved them stands its days; one they
 * are thinking over gives its place at once and comes back for one day after them.
 */
import { useEffect, useRef, useState } from 'react';

import type { ApiHunch } from './api';
import { placeFor, type LineReaction } from './line-reactions';
import { openingDay } from './opening-day';
import { isTheSameSentence } from './same-thought';

/** Every guess of an answer, the one the server would say first. */
export const guessesOf = (heard: ApiHunch): ApiHunch[] => [heard, ...(heard.others ?? [])];

/** The guess to say first on `day`, or none. Their own words over one stand while the page does. */
export function guessFirst(heard: ApiHunch | null, day: string, refused: readonly string[] = []): ApiHunch | null {
  if (!heard) return null;
  if (heard.old) return heard;
  const can = guessesOf(heard).filter(row => !isTheSameSentence(row.body, refused));
  const place = new Map(can.map(row => [row, placeFor(row.reaction, day)])), at = (row: ApiHunch) => Date.parse(row.reaction!.at);
  const kept = can.filter(row => place.get(row) === 'stays').sort((a, b) => at(b) - at(a));
  const back = can.find(row => place.get(row) === 'back');
  if (kept[0]) return kept[0];
  if (back?.reaction!.days.includes(day)) return back;
  const newest = can.find(row => row.id === heard.newest && !place.get(row));
  return newest ?? back ?? can.find(row => place.get(row) !== 'rests') ?? null;
}

/** Which one is the newest written: a new one has landed when this changed. */
export const newestGuess = (heard: ApiHunch | null): string | null => !heard ? null : heard.newest === undefined ? heard.id : heard.newest;

/** One of them put right: their words stand in its place, and it is crossed out. */
export function putRight(heard: ApiHunch | null, line: string, words: string): ApiHunch | null {
  const row = heard && guessesOf(heard).find(one => one.body === line);
  return row ? { ...row, body: words, old: line, newest: heard.newest, others: guessesOf(heard).filter(one => one !== row).map(({ others: _, newest: __, ...one }) => one) } : heard;
}

/**
 * The guess home says, held while it is looked at: a reaction, or another day of standing,
 * changes what is said the next time home is come back to, never the sentence under the
 * press. A new guess, one refused, and another day are not that. `busy`: they are putting it right.
 */
export function useGuess(heard: ApiHunch | null, state: { scope: string | null; away: boolean; busy: boolean; refused: readonly string[]; feltAt: (row: ApiHunch) => LineReaction | null }): ApiHunch | null {
  const { scope, away, busy, refused, feltAt } = state, day = openingDay();
  const held = useRef<{ key: string; id: string } | null>(null), left = useRef(false), [, comeBack] = useState(0);
  useEffect(() => {
    const seen = () => { if (document.visibilityState === 'hidden') left.current = true; else comeBack(count => count + 1); };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);
  const felt = heard && [heard, ...heard.others ?? []].some(row => feltAt(row) !== (row.reaction ?? null))
    ? { ...heard, reaction: feltAt(heard), others: heard.others?.map(row => ({ ...row, reaction: feltAt(row) })) } : heard;
  const key = `${scope}:${day}:${newestGuess(heard)}`, was = held.current;
  const stands = was?.key === key && (busy || !away && !left.current) ? felt && guessesOf(felt).find(row => row.id === was.id && !isTheSameSentence(row.body, refused)) : undefined;
  const now = stands ?? guessFirst(felt, day, refused);
  if (document.visibilityState !== 'hidden') left.current = false;
  held.current = now && { key, id: now.id };
  return now;
}
