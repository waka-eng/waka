/**
 * ═══ HOW LONG "KEPT" STAYS (design E4) ═══════════════════════════════════
 *
 * The creature's other lines are a whisper and go after four seconds. "Kept"
 * carries two acts worth reaching for (Talk about it, See all) and, for a
 * screenshot, the words the server reads AFTER the save — a read that takes
 * a few seconds to land. So it stays twenty seconds, and while the words are
 * still being read it waits for them, up to half a minute; once they land
 * it still gives them four seconds to be read. Past the cap the words are
 * not lost: they are on the saved note.
 */
import type { CloseSave, SaveReaction, SaveReactionAsk } from './api';
import { formatMessage, type SupportedLocale } from './locales';
import { wroteBefore } from './same-words';
import { dateWords } from './words';

export const LINE_STAY_MS = 4_000;
/* Twenty seconds since the save became a question (founder meeting,
   2026-11-20): an invitation to talk has to stay long enough to be taken. */
export const KEPT_STAY_MS = 20_000;
export const KEPT_WORDS_CAP_MS = 30_000;

/* ═══ HOW LONG "SAVED" WAITS FOR ITS REACTION (founder, 2026-11-28;
   lengthened 2026-12-06) ═══════════════════════════════════════════════
   The save itself asked for one line back. It used to be looked for for
   three seconds only, while "Saved" stood twenty: a model call that took
   four missed, and the person saw the generic "Saved" nearly every time
   (journeys audit, 2026-12-06). Now the bubble keeps looking for most of
   the time it stands: every 400ms at first, for the fast call, then
   gently less often, for as long as "Saved" stands (`KEPT_STAY_MS`; it
   was fifteen seconds, which cut off the one second ask a refused line now
   gets, 2026-12-15). A line later still is asked for once the bubble is
   free (`lateAsked`). A screenshot or a link is read
   by the server first, so it starts slower over the same span. The server
   says "none" once no line will come, and the looking stops at once. */
const REACTION_POLL_MS = 400;
const REACTION_FAST_MS = 3_000;
const REACTION_WAIT_MS = KEPT_STAY_MS;

/** The pauses between looks for a save's reaction, in order. */
export function reactionLooks(media: boolean): number[] {
  const waits: number[] = [];
  let total = 0;
  if (!media) for (; total + REACTION_POLL_MS <= REACTION_FAST_MS; total += REACTION_POLL_MS) waits.push(REACTION_POLL_MS);
  for (let wait = 600; total + wait <= REACTION_WAIT_MS; total += wait, wait = Math.min(2_500, Math.round(wait * 1.35))) waits.push(wait);
  return waits;
}

/** Milliseconds left for the bubble, from when it began saying what it says. */
export function bubbleStayMs(input: { kept: boolean; waitingForWords: boolean; elapsedMs: number }): number {
  if (!input.kept) return LINE_STAY_MS;
  if (input.waitingForWords) return Math.max(0, KEPT_WORDS_CAP_MS - input.elapsedMs);
  return Math.max(LINE_STAY_MS, KEPT_STAY_MS - input.elapsedMs);
}

/**
 * ═══ WHAT THE BUBBLE SHOWS AFTER "SAVED" (founder, 2026-12-26) ═══════════
 * "Light while it looks, but also if it found nothing, make clear what
 * happened. Also the light should make clear what its trying to do so the
 * user has anticipations. But i dont want to kill those expectations and
 * anticipation with nothing found every time."
 *
 * REPLACED IN PART, 2026-12-28 (WAKA brings the thought): a check that found
 * no earlier save used to be the answer, said at once. But the check lands
 * seconds before the thought written about THIS save, so on a first day, when
 * every save is one sitting and none is "earlier", each of the first three was
 * told "Nothing like this yet" and the looking stopped with the real thought
 * unsaid. The plain line waits until there is truly nothing, and "Saved"
 * stands meanwhile. Read from one answer of the
 * server:
 *
 *   null      nothing yet, or nothing known: "Saved" stands alone, no lights
 *   looking   what it is doing, said, and the lights: `comparing` while it has
 *             earlier inspirations to look through, `reading` while a picture,
 *             a link or a recording is still being read (founder, 2026-12-28:
 *             "이 과정이 대체 뭘 위한 과정인지가 너무 뭐가 없어서"). Neither: null, so it
 *             never says it is looking when it is not
 *   link      the earlier save, with its one line why or without. `kept`:
 *             that save had been the first of its kind, told it would be
 *             kept close, and this is the promise kept: the save arrives
 *             lit, and when no why stands the one line says so
 *   thought   WAKA's own thought about what they just saved, alone (founder,
 *             2026-12-28: WAKA brings the thought). It goes before an earlier
 *             save with no line of its own, and before the question
 *   first     nothing like it, and no thought came: one plain line, a
 *             beginning and not a failure
 *   ask       no earlier save, and the one question
 *
 * `gaveUp`: the looking outlasted the bubble's patience. It still ends in
 * the first of the saves it was looking through; with none, "Saved" stands
 * and the thought is said once the bubble is free (`fetchUnsaidReaction`),
 * so nothing is marked as said that was not.
 *
 * `reading`: a picture, a link or a recording, which the server has to read
 * before it can look: it says so, because it is the longest wait there is.
 */
export type SavedMoment =
  | { kind: 'looking'; at: 'comparing' | 'reading' }
  /** `own`: the new save's words as the server shows them, the string its lit words are read in. */
  | { kind: 'link'; save: CloseSave; own?: string; why: string | null; kept: boolean; /** These very words, on another day (`wroteBefore`). */ again?: true; asks?: readonly string[] }
  | { kind: 'thought'; line: string; /** The person's next questions after it, when it opens any. */ asks?: readonly string[] }
  | { kind: 'first' }
  | { kind: 'ask'; ask: SaveReactionAsk };

export function savedMoment(answer: SaveReaction | null, gaveUp = false, reading = false): SavedMoment | null {
  if (!answer) return null;
  const own = answer.own ? { own: answer.own.words } : {};
  if (answer.phase === 'pending') {
    const [nearest] = answer.candidates ?? [];
    if (!nearest) return !gaveUp && reading ? { kind: 'looking', at: 'reading' } : null;
    return gaveUp ? { kind: 'link', save: nearest, ...own, why: null, kept: false } : { kind: 'looking', at: 'comparing' };
  }
  const thought = answer.phase === 'ready' && !answer.link?.why && !answer.link?.keptPromise ? answer.thought : undefined;
  const asks = answer.phase === 'ready' && answer.asks?.length ? { asks: answer.asks } : {};
  if (thought) return { kind: 'thought', line: thought, ...asks };
  if (answer.link) return { kind: 'link', save: answer.link.save, ...own, why: answer.link.why, kept: answer.link.keptPromise === true, ...(!answer.link.why && wroteBefore(answer.own?.words ?? '', answer.link.save) ? { again: true as const } : {}), ...(answer.link.why ? asks : {}) };
  const ask = answer.phase === 'ready' ? answer.ask ?? null : null;
  if (ask) return { kind: 'ask', ask };
  return answer.outcome === 'first_of_kind' ? { kind: 'first' } : null;
}

/** Whether what is shown is final: nothing more is looked for. */
export const momentSettled = (answer: SaveReaction) => answer.phase !== 'pending';

/** WAKA's line when an earlier day's words are these very words: a fact, and the day it was. */
export const wroteThen = (save: CloseSave, locale: SupportedLocale) => formatMessage(locale, 'worldBubbleWroteThen', { when: dateWords(Date.parse(save.savedAt), Date.now(), locale) });
