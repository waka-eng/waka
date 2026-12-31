/**
 * HELP NEVER WAITS, WHEREVER SOMETHING IS SAVED (2026-12-31). Home asks the server whether what was
 * saved says plainly that they may not want to live, or that somebody is hurting them. A page that saves
 * with no home on it asks here, on the device: the same words, read by the same lists (the server's own files,
 * not a copy), with no network and nothing sent. What `routes/inspirations-reaction.ts` answers, this answers.
 */
import { saveSaysHurt } from '../../../api/src/lib/save-says-hurt';
import { hurtJustNow, wearyAmong } from '../../../api/src/lib/weary-words';

/** `now`: something was just done, so the emergency number is first. */
export type Help = 'now' | 'any';
export const helpIn = (...saved: readonly string[]): Help | null =>
  wearyAmong(saved) === 'plain' || saved.some(saveSaysHurt) ? saved.some(hurtJustNow) ? 'now' : 'any' : null;
/** What was heard before, and what is heard now: once somebody has just done something, that stands. */
export const orHeard = (was: Help | null, now: Help | null): Help | null => was === 'now' ? was : now ?? was;
