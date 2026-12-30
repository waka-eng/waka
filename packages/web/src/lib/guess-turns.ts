/**
 * ═══ WHICH EARLY GUESS HOME SAYS (2026-12-30) ══════════════════════════════
 *
 * Before there is a reading home says one guess, and it said the same one on every
 * day until something new was saved. The server sends the guesses that still hold
 * (`readCurrentHunch`), and home chooses, as it does among the lines of a reading
 * (`home-lines`): which day it is, and what was in front of them, only the device knows.
 *
 * NO GUESS IS FIRST ON MORE THAN THREE DAYS, opened ones, or of the calendar once there is
 * another. The next is of other saves than the last where it can be. When all of them
 * have had their days home asks for more (`offerWhatWasSaid`), and with nothing more
 * it says so, lightly, rather than any of them again.
 *
 * AS THEY FELT AT IT (`line-reactions`). One that moved them stands its days; one they
 * are thinking over gives its place at once and comes back for one day after them.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import type { ApiHunch } from './api';
import { useVisitRef, type HomeVisit } from './home-visit';
import { placeFor, type LineReaction } from './line-reactions';
import { lineMark } from './line-mark';
import { LINE_MET_MS, whenInFront } from './line-met';
import { openingDay } from './opening-day';
import { isTheSameSentence } from './same-thought';

/** Every guess of an answer, the one the server would say first. */
const guessesOf = (heard: ApiHunch): ApiHunch[] => [heard, ...(heard.others ?? [])];

/** How many days of opening WAKA a guess stands first, and how many days of the calendar once there is another. */
const STANDS_DAYS = 3;
const KEPT = 60;
interface Stood { /** The days it was first here, before this one. */ days: readonly string[]; today: boolean }
const NEVER: Stood = { days: [], today: false };
type Row = [mark: string, days: string[]];
type Of = 'guess-stood' | 'pattern-asked';
const stored = (scope: string, of: Of): Row[] => { try { const rows: unknown = JSON.parse(localStorage.getItem(`waka:${of}:${scope}`) ?? '[]'); return Array.isArray(rows) ? rows.filter(row => Array.isArray(row) && typeof row[0] === 'string' && Array.isArray(row[1])) as Row[] : []; } catch { return []; } };
/** What stood first here (or was asked, `of`), and on which days. A mark of the words and the days, on this device only. */
export function stoodHere(scope: string | null, day: string, of: Of = 'guess-stood'): (body: string) => Stood {
  const rows = new Map(scope ? stored(scope, of) : []);
  return body => { const days = rows.get(lineMark(body)); return days ? { days: days.filter(on => on < day), today: days.includes(day) } : NEVER; };
}
/** It was in front of them for a moment: today is one of its days. */
export function useStood(scope: string | null, body: string | null, of: Of = 'guess-stood'): void {
  useEffect(() => {
    if (!scope || !body) return undefined;
    return whenInFront(LINE_MET_MS, () => {
      const rows = stored(scope, of), mark = lineMark(body), today = openingDay(), had = rows.find(row => row[0] === mark)?.[1] ?? [];
      if (had.includes(today)) return;
      try { localStorage.setItem(`waka:${of}:${scope}`, JSON.stringify([...rows.filter(row => row[0] !== mark), [mark, [...had, today].slice(-STANDS_DAYS - 1)]].slice(-KEPT))); } catch { /* the next day opens as this one did */ }
    });
  }, [scope, body, of]);
}
const DAY_MS = 86_400_000;
const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
/** It has had every day it may stand first: three it was opened on. */
export const hadItsDays = ({ days, today }: Stood): boolean => !today && days.length >= STANDS_DAYS;
/** Or three of the calendar, which end it once there is another. */
const isOld = (stood: Stood, day: string) => hadItsDays(stood) || !stood.today && stood.days.length > 0 && between(stood.days[0]!, day) >= STANDS_DAYS;
/** The very words WAKA answered yesterday's save with. */
export const saidYesterday = (row: ApiHunch, day: string): boolean => row.said !== undefined && between(openingDay(Date.parse(row.said)), day) === 1;
const shares = (a: ApiHunch, b: ApiHunch) => a.inspirationIds.some(id => b.inspirationIds.includes(id));

/**
 * The guess to say first on `day`, or none. In this order: what a reaction keeps; the
 * newest one written, which has not been first yet; the one that stands, for its days; one
 * not said yet, of other saves than the last where there is one; one that comes back. The
 * reply to yesterday's save goes behind all of those, and one that has had its days is
 * never said again. Their own words over one stand while the page does.
 * `short`: there is nothing after it, or it is time for something else already.
 */
function guessTurn(heard: ApiHunch | null, day: string, refused: readonly string[] = [], stood: (body: string) => Stood = () => NEVER): { first: ApiHunch | null; short: boolean } {
  if (!heard) return { first: null, short: false };
  if (heard.old) return { first: heard, short: false };
  const can = guessesOf(heard).filter(row => !isTheSameSentence(row.body, refused)), was = new Map(can.map(row => [row, stood(row.body)]));
  const place = new Map(can.map(row => [row, placeFor(row.reaction, day)])), at = (row: ApiHunch) => Date.parse(row.reaction!.at);
  const kept = can.filter(row => place.get(row) === 'stays').sort((a, b) => at(b) - at(a)), back = can.find(row => place.get(row) === 'back');
  if (kept[0]) return { first: kept[0], short: false };
  if (back?.reaction!.days.includes(day)) return { first: back, short: false };
  /* One they thought over comes back once, and that was it. */
  const free = can.filter(row => !place.get(row) && row.reaction?.kind !== 'think' && !hadItsDays(was.get(row)!)), young = free.filter(row => !isOld(was.get(row)!, day));
  const last = [...can].filter(row => was.get(row)!.days.length).sort((a, b) => was.get(b)!.days.at(-1)! < was.get(a)!.days.at(-1)! ? -1 : 1)[0];
  const fresh = young.filter(row => !was.get(row)!.days.length || was.get(row)!.today);
  const rank = (row: ApiHunch) => saidYesterday(row, day) ? 9 : was.get(row)!.today ? 0 : row.id === heard.newest && fresh.includes(row) ? 1 : row === last ? 2 : (fresh.includes(row) ? 3 : 5) + (last && shares(row, last) ? 1 : 0);
  const turns = [...young].sort((a, b) => rank(a) - rank(b)), next = turns[0];
  const first = next && !(back && saidYesterday(next, day)) ? next : back ?? free[0] ?? null;
  const ends = first === null || saidYesterday(first, day) || isOld(was.get(first)!, day) || was.get(first)!.days.length >= STANDS_DAYS - 1;
  return { first, short: ends && !turns.some(row => row !== first && !saidYesterday(row, day)) };
}
const guessFirst = (...asked: Parameters<typeof guessTurn>): ApiHunch | null => guessTurn(...asked).first;

/** Whether home may ask for something else to say, and that it did: once a day, on a server that knows the asking. */
export function asksForAnother(scope: string | null, heard: ApiHunch | null): boolean {
  if (!scope || heard?.others === undefined) return false;
  const day = openingDay(), key = `waka:guess-another:${scope}`;
  if (!guessTurn(heard, day, [], stoodHere(scope, day)).short) return false;
  try { if (localStorage.getItem(key) === day) return false; localStorage.setItem(key, day); } catch { return false; }
  return true;
}

/** The guess made from what they just saved, the newest one first: nothing made before a save rests on it. */
export const guessOf = (heard: ApiHunch | null, saves: ReadonlySet<string>): ApiHunch | null => !heard || heard.old ? null
  : guessesOf(heard).filter(row => row.inspirationIds.some(id => saves.has(id))).sort((a, b) => Number(b.id === heard.newest) - Number(a.id === heard.newest))[0] ?? null;

/** Which one is the newest written: a new one has landed when this changed. */
export const newestGuess = (heard: ApiHunch | null): string | null => !heard ? null : heard.newest === undefined ? heard.id : heard.newest;

/** One of them put right: their words stand in its place, and it is crossed out. */
export function putRight(heard: ApiHunch | null, line: string, words: string): ApiHunch | null {
  const row = heard && guessesOf(heard).find(one => one.body === line);
  return row ? { ...row, body: words, old: line, newest: heard.newest, others: guessesOf(heard).filter(one => one !== row).map(({ others: _, newest: __, ...one }) => one) } : heard;
}

/**
 * The guess home says, held for the visit: a reaction, another day of standing, or a page
 * opened and closed changes what is said the next time home is opened, never the sentence
 * they are reading (`stay-on-line`). A new guess home lets in, one refused, and another day
 * they come back to or press on into are not that. `busy`: they are putting it right.
 */
export function useGuess(heard: ApiHunch | null, state: { visit?: HomeVisit; scope: string | null; /** How often they pressed on. */ presses: number; busy: boolean; refused: readonly string[]; /** The one that answers what they just saved, until they press on: it goes before any turn. */ answers?: string | null; feltAt: (row: ApiHunch) => LineReaction | null }): ApiHunch | null {
  const { scope, presses, busy, refused, feltAt } = state, day = openingDay();
  const held = useVisitRef<{ key: string; id: string; day: string; presses: number } | null>(state.visit, 'guess', () => null), cameBack = useRef(false), [, comeBack] = useState(0);
  useEffect(() => {
    const seen = () => { if (document.visibilityState !== 'hidden') { cameBack.current = true; comeBack(count => count + 1); } };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);
  /* THE SAME ONE UNTIL SOMETHING ABOUT IT CHANGES (January 10 walked, 2026-12-30). Made again at every drawing,
     a guess with a face on it was news every time, and news takes back the line a dot was about to say: from the
     first face on, no dot and no press of WAKA did anything. */
  const faces = heard && JSON.stringify(guessesOf(heard).map(row => feltAt(row)));
  const felt = useMemo(() => {
    if (!heard || !faces) return heard;
    const [own, ...rest] = JSON.parse(faces) as Array<LineReaction | null>;
    return { ...heard, reaction: own ?? null, ...(heard.others ? { others: heard.others.map((row, at) => ({ ...row, reaction: rest[at] ?? null })) } : {}) };
  }, [heard, faces]);
  const key = `${scope}:${newestGuess(heard)}`, was = held.current, anotherDay = was !== null && was.day !== day && !busy && (cameBack.current || was.presses !== presses);
  const stands = was?.key === key && !anotherDay ? felt && guessesOf(felt).find(row => row.id === was.id && !isTheSameSentence(row.body, refused)) : undefined;
  const now = (state.answers && felt && guessesOf(felt).find(row => row.id === state.answers && !isTheSameSentence(row.body, refused))) || (stands ?? guessFirst(felt, day, refused, stoodHere(scope, day)));
  cameBack.current = false;
  /* Not heard yet is not none. */
  if (heard) held.current = now && { key, id: now.id, day: stands && was ? was.day : day, presses };
  return now;
}
