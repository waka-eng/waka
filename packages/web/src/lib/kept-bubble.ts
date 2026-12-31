/**
 * ═══ WHAT STAYS, AND WHAT PASSES (founder law: the world never moves unless
 * the person moved it; 2026-12-28) ═══════════════════════════════════════
 *
 * A whisper goes after four seconds: a link was copied, an answer was kept.
 *
 * "SAVED" STANDS UNTIL THEY PRESS (2026-12-30). It passed after twenty seconds and
 * what stood before the save came back by itself: over a save WAKA had no line for,
 * the sentence about the one BEFORE it, named a guess and with faces to press. It
 * read as the answer to what they had just written. What stood is one press away.
 *
 * WHAT WAKA SAYS OF THE SAVE IS NOT A WHISPER. It had twenty seconds, and then
 * went by itself in the middle of being read. Once it has been said it is a
 * line like the others (`promptLines`, pages/Home) and has no clock.
 *
 * While it is still being written "Saved" waits for it, so nothing older
 * comes back in between.
 */
import type { CloseSave, SaveReaction, SaveReactionAsk } from './api';
import { formatMessage, type SupportedLocale } from './locales';
import { wroteBefore } from './same-words';
import { dateWords } from './words';

export const LINE_STAY_MS = 4_000;
/* With an earlier save in hand, as long as it is looked for (`lookedEnough`). */
export const KEPT_STAY_MS = 20_000;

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
/* AND FOR AS LONG AS THE SERVER SAYS IT IS BEING WRITTEN (2026-12-28): at
   twenty seconds it gave up on lines that were seconds away. A minute is the
   most it waits, with its lights and its word; one later still comes as a dot behind
   (`lib/slow-looks`), or the next time they are home. */
export const REACTION_WAIT_MS = 60_000;

/** The pauses between looks for a save's reaction, in order. */
export function reactionLooks(media: boolean): number[] {
  const waits: number[] = [];
  let total = 0;
  if (!media) for (; total + REACTION_POLL_MS <= REACTION_FAST_MS; total += REACTION_POLL_MS) waits.push(REACTION_POLL_MS);
  for (let wait = 600; total + wait <= REACTION_WAIT_MS; total += wait, wait = Math.min(total < KEPT_STAY_MS ? 2_500 : 5_000, Math.round(wait * 1.35))) waits.push(wait);
  return waits;
}

/** With an earlier save in hand, twenty seconds of comparing is enough: it
    ends in that one, and a line written later is still said (`fetchUnsaidReaction`).
    AND WHEN THE SERVER SAYS `later`, AT ONCE (2026-12-29): past an hour's work for one
    account the line is written up to an hour on, and the lights went for a minute over
    something nobody was writing. "Saved" is what is true, and it stands alone. */
export const lookedEnough = (answer: SaveReaction, waitedMs: number) =>
  answer.phase === 'pending' && (answer.later === true || waitedMs >= KEPT_STAY_MS && Boolean(answer.link));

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
 * unsaid. AND SINCE 2026-12-29 NOTHING FOUND IS NOT SAID AT ALL: that line fits
 * anything, so it was said of 181 in 184 invented painful ones, and no list of
 * words closes that. "Saved" stands. Read from one answer of the
 * server:
 *
 *   null      nothing yet, or nothing known: "Saved" stands alone, no lights. So too with
 *             `saved`: no line came, and it waits only to hear whether to leave it alone
 *   looking   what it is doing, said, and the lights: `comparing` while it has
 *             earlier inspirations to look through, and on a person's second and
 *             third, which are looked at with the ones before (2026-12-29: "I'm
 *             thinking" hid the one thing no memo app does), `reading` while a picture,
 *             a link or a recording is still being read (founder, 2026-12-28:
 *             "이 과정이 대체 뭘 위한 과정인지가 너무 뭐가 없어서"), `thinking` while
 *             the thought about their words is being written: a first save
 *             stood under "Saved" alone for up to twenty seconds (2026-12-28).
 *             It says what WAKA is doing and promises nothing, so a save it
 *             has nothing to say of ends at "Saved" and not at a refusal.
 *             Only while the server says it is being written
 *   link      the earlier save, with its one line why or without. `kept`:
 *             that save had been the first of its kind, and this is
 *             what it connects to at last: the save arrives lit, and
 *             when no why stands the one line says so
 *   thought   WAKA's own thought about what they just saved, alone (founder,
 *             2026-12-28: WAKA brings the thought). It goes before an earlier
 *             save with no line of its own, and before the question
 *   help      they wrote, plainly, of not wanting to live: "Saved", and under the
 *             line one row to where somebody answers (2026-12-29). Nothing is
 *             said of the words, and it stands, so it cannot go while it is read
 *   ask       no earlier save, and the one question
 *
 * `gaveUp`: the looking outlasted the bubble's patience. It still ends in
 * the first of the saves it was looking through, once the server sends one as the `link`
 * (not before both are judged, 2026-12-30); with none, "Saved" stands
 * and the thought is said once the bubble is free (`fetchUnsaidReaction`),
 * so nothing is marked as said that was not.
 *
 * `reading`: a picture, a link or a recording, which the server has to read
 * before it can look: it says so, because it is the longest wait there is.
 */
export type SavedMoment =
  | { kind: 'looking'; at: 'comparing' | 'reading' | 'thinking' }
  /** `own`: the new save's words as the server shows them, the string its lit words are read in. */
  | { kind: 'link'; does?: string; save: CloseSave; own?: string; why: string | null; kept: boolean; /** These very words, on another day (`wroteBefore`). */ again?: true; asks?: readonly string[] }
  | { kind: 'thought'; line: string; /** What it does, in its writer's own word (`line-answers`). */ does?: string; /** The person's next questions after it, when it opens any. */ asks?: readonly string[] }
  | { kind: 'help'; now: boolean }
  | { kind: 'ask'; ask: SaveReactionAsk };

/* Whether there is something to compare is known in a moment. Until then only
   "Saved" is said, so the sentence does not change twice; and not for longer. */
const CHECK_MS = REACTION_FAST_MS;
export function savedMoment(answer: SaveReaction | null, gaveUp = false, reading = false, waitedMs = 0): SavedMoment | null {
  /* A picture is read first, whatever the server says next: said from the start (see `READ_MS`). */
  if (!answer) return reading && !gaveUp ? { kind: 'looking', at: 'reading' } : null;
  const own = answer.own ? { own: answer.own.words } : {};
  if (answer.phase === 'pending') {
    if (answer.saved) return null;
    const [nearest] = answer.candidates ?? [];
    if (gaveUp) return answer.link ? { kind: 'link', save: answer.link.save, ...own, why: null, kept: false } : null;
    if (!nearest) return !reading && !answer.comparing && !answer.candidates && waitedMs < CHECK_MS ? null : { kind: 'looking', at: reading ? 'reading' : answer.comparing ? 'comparing' : 'thinking' };
    return { kind: 'looking', at: 'comparing' };
  }
  if (answer.phase === 'none' && answer.help) return { kind: 'help', now: answer.help === 'now' };
  const thought = answer.phase === 'ready' && !answer.link?.why && !answer.link?.keptPromise ? answer.thought : undefined;
  const asks = answer.phase === 'ready' && answer.asks?.length ? { asks: answer.asks } : {}, does = answer.phase === 'ready' && answer.does ? { does: answer.does } : {};
  if (thought) return { kind: 'thought', line: thought, ...asks, ...does };
  if (answer.link) return { kind: 'link', save: answer.link.save, ...own, why: answer.link.why, kept: answer.link.keptPromise === true, ...(!answer.link.why && wroteBefore(answer.own?.words ?? '', answer.link.save) ? { again: true as const } : {}), ...(answer.link.why ? { ...asks, ...does } : {}) };
  const ask = answer.phase === 'ready' ? answer.ask ?? null : null;
  if (ask) return { kind: 'ask', ask };
  return null;
}

/* ═══ NEVER TWO SENTENCES IN THE TIME IT TAKES TO READ THE FIRST (2026-12-30) ═══ "I'll put the
   photo in here." stood for a tenth of a second and was "Saved. Let me read it first.": nobody could
   read it, and it flickered. What the server is quick with waits until what stands has been read. */
const READ_MS = { saved: 1_200, looking: 1_600 } as const;
export const readFor = (moment: SavedMoment | null): number => moment === null ? READ_MS.saved : moment.kind === 'looking' ? READ_MS.looking : 0;
/** Where somebody answers is never held back, nor quiet over words of pain. */
export const saidAtOnce = (moment: SavedMoment | null, answer: SaveReaction | null): boolean => moment?.kind === 'help' || answer?.phase === 'none' && Boolean(answer.still);

/** Whether what is shown is final: nothing more is looked for. */
export const momentSettled = (answer: SaveReaction) => answer.phase !== 'pending';

/** WAKA's line when an earlier day's words are these very words: a fact, and the day it was. */
export const wroteThen = (save: CloseSave, locale: SupportedLocale) => formatMessage(locale, 'worldBubbleWroteThen', { when: dateWords(Date.parse(save.savedAt), Date.now(), locale) });

/** An earlier save with no line why, said by its own words: "this one" pointed
    at something that was not on the screen (2026-12-28). A photo with none is
    called a photo. NEVER ONLY THAT IT CONNECTS (2026-12-30): with nothing said of
    how, "This connects to one from before." was all a whole page had to say. */
export function comesToMind(save: CloseSave, kept: boolean, locale: SupportedLocale): string {
  const words = save.wordsAre === 'scene' ? '' : save.words.replace(/\s+/g, ' ').trim();
  if (!words) return formatMessage(locale, save.photoId ? 'savedRecallsPhoto' : 'worldBubbleComesToMind', {});
  const short = [...words].length > EXCERPT ? `${[...words].slice(0, EXCERPT - 1).join('').trimEnd()}…` : words;
  return formatMessage(locale, kept ? 'savedMeetsWords' : 'savedRecallsWords', { words: short });
}
const EXCERPT = 60;

/** The stored words that were on the screen, for the server to compare with what
    it holds: null for an earlier save alone, or that there is nothing like it. */
export const momentShown = (moment: SavedMoment) => moment.kind === 'thought' ? moment.line : moment.kind === 'link' ? moment.why
  : moment.kind === 'ask' ? moment.ask.question : null;

/** The words WAKA said, for the one place that must know them again: what was
    said once is not said twice, here or by the line after it. */
export const momentSays = (moment: SavedMoment) => moment.kind === 'thought' ? moment.line : moment.kind === 'link' ? moment.why ?? moment.save.id
  : moment.kind === 'ask' ? moment.ask.question : moment.kind;
