/**
 * ═══ WHAT THEY FELT AT A THOUGHT, IN ONE PRESS (founder, 2026-12-29: "user should be
 * able to react to these top of minds", "i want them to be able to react via emoji
 * somehow", "so reacting is so easy") ═══
 *
 * Five, and each changes something; one that would change nothing is not offered.
 * One system: whatever is reacted to later uses these and `lineReactions`.
 *
 *   moved  💓  it stands `MOVED_DAYS` days of being opened, not three (`lines-read`)
 *   me     😳  a yes (`feedback`): the line holds, and the next writer reads it
 *   try    🔥  its row opens a chat on one small thing to do; that day it is the way back
 *              to it, in the words they chose it in (`tried-today`), so that day it stands:
 *              a newer thought waits, or what they chose would be gone with it
 *   think  🤔  it gives its place now, and stands first once more after `THINK_DAYS`,
 *              on a day when nothing nearer does
 *   no     🙅  a no (`feedback`): never said again (`said-no.ts`)
 *
 * The rules below are asked by the server, which sends such a line though a newer
 * reading no longer holds it, and by home, which decides what stands. The days are the
 * person's own (`openingDay`), kept by the server so that every device counts the same.
 */
import { openingDay } from './opening-day';
import type { TriedToday } from './tried-today';

export const LINE_REACTIONS = ['moved', 'me', 'try', 'think', 'no'] as const;
export type LineReactionKind = (typeof LINE_REACTIONS)[number];
export interface LineReaction { kind: LineReactionKind; /** When it was given. */ at: string; /** The days it stood first since. */ days: string[];
  /** 🔥: the talk it began, and what they chose there. */ tried?: TriedToday }

export const MOVED_DAYS = 6;
export const THINK_DAYS = 7;
const DAY_MS = 86_400_000;

/** What a reaction makes of a line's place on `day`: `stays` first; comes `back` when nothing nearer
    stands; `rests` behind everything; or nothing of its own. */
export function placeFor(reaction: LineReaction | null | undefined, day: string, now = Date.now()): 'stays' | 'back' | 'rests' | null {
  if (!reaction) return null;
  const { kind, days } = reaction, today = days.includes(day);
  if (kind === 'moved') return today || days.length < MOVED_DAYS ? 'stays' : null;
  if (kind === 'try') return openingDay(Date.parse(reaction.at)) === day ? 'stays' : null;
  if (kind !== 'think') return null;
  if (now - Date.parse(reaction.at) < THINK_DAYS * DAY_MS) return 'rests';
  return today || !days.length ? 'back' : null;
}
