/**
 * ═══ RIGHT AFTER A SAVE: THE EARLIER SAVE ITSELF, OR NOTHING (founder,
 * 2026-12-26) ═══
 *
 * "the experience project right after someone saves is just like not
 * providing immediate opportunities to follow up on that, find connections
 * with other things that they saved throughout the week or in the past".
 *
 * So the moment after a save is ONE thing: an earlier save of the person's
 * own, shown as that save, with one short line saying what the two hold in
 * common. It is the one thing no other app can do, and the person can check
 * it with their own eyes: both details in the line are words they can find
 * in the two saves. When there is no real link, nothing is said past "Saved".
 *
 * WHETHER THERE IS A LINK IS DECIDED HERE, IN CODE, never by the model's
 * say-so. The one reaction call (`reactToSave`) may offer up to
 * `SAVE_LINKS_OFFERED` of them; each is held to all of this, or dropped:
 *
 *   - it names a save that was offered to the model, and one made before a
 *     sitting ago (`SAME_SITTING_MINUTES`): two saves from one sitting are
 *     one thought, and saying so is not news;
 *   - GROUNDED ON BOTH SIDES: the line holds a concrete word that is really
 *     in the new save and one that is really in the earlier save. For a pair
 *     that does not clear the closeness bar by meaning (`near`), the earlier
 *     side's word must be one the new save does not have: the line has to
 *     cite that save, not a word the two happen to share;
 *   - it claims no time and no cause ("a day after", "since", "because
 *     you"): the card says when, and what led to what is not ours to say;
 *   - it gives neither a feeling that save does not show (`borrowed-feeling.ts`);
 *   - one short statement: `SAVE_LINK_MAX_WORDS_EN` words in English,
 *     `SAVE_LINK_MAX_KO` characters in Korean, in the person's language, in
 *     plain words (the reaction's own copy rules, `plainEnough`).
 *
 * Among those that stand, AN OLD OR DISTANT SAVE COMES BEFORE YESTERDAY'S
 * NEAR-REPEAT (`linkTier`): one old enough to have been forgotten
 * (`ECHO_MIN_AGE_DAYS`) or one no signal holds together with the new save
 * first, then any other from an earlier day, then one from the same day.
 * Within a tier the older one.
 *
 * Pure: whatever a provider returned in, the link or null out.
 */
import { borrowsFeeling, lendsFeeling } from './borrowed-feeling.js';
import { ASK } from './save-ask-budget.js';
import { ECHO_MIN_AGE_DAYS } from './save-echoes.js';
import { AGO, hangulShare, letters, lineIsKorean, plainEnough, saysWord, shortWordsFrom, wordsFrom } from './save-reaction-gates.js';

/** How many links one reaction call may offer for code to choose from. */
export const SAVE_LINKS_OFFERED = 2;
export const SAVE_LINK_MAX_WORDS_EN = 20;
export const SAVE_LINK_MAX_KO = 40;
/** Two saves this close in time are one sitting: the same run of saves the
    question budget calls a burst. */
export const SAME_SITTING_MINUTES = ASK.burstMinutes;
/**
 * ═══ THE FIRST THREE ARE LOOKED AT TOGETHER (2026-12-28) ═══
 * "One sitting is one thought" is true of someone with saves behind them. A
 * new person's first three inspirations ARE one sitting, so the rule meant
 * nobody was ever shown two of theirs meeting on the day they decide whether
 * this is worth coming back to. A save with fewer than this many counting
 * itself may be joined to the ones before it however close in time. Every
 * other check stands: the line still has to hold words of both.
 */
export const FIRST_SAVES_TOGETHER = 3;
/* ═══ AND TWO THAT WERE BROUGHT IN (2026-12-29) ═══ Notes carried over from
   another app arrive in one minute and were written over years. That minute is
   when they came, not a sitting they were written in, so it is no bar between
   two of them (`broughtIn` on both). Between one brought in and one written
   here in the same half hour it still is: that may be the same thought. */

const MS_PER_MINUTE = 60_000, MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;

export interface SaveLinkCandidate {
  id: string;
  savedAt: Date;
  /** Its own words and what was read off it (`saveGround`). */
  ground: string;
  /** It clears the closeness bar by meaning (the related-saves search). */
  near: boolean;
  /** A signal holds it together with the new save. False: the new save has
      signals and none is shared. Null: not known yet (a save is usually read
      after its reaction). */
  sharesSignal: boolean | null;
  /** It was brought in from somewhere else (`arrived_via`). */
  broughtIn?: boolean;
}

export interface SaveLinkContext {
  /** The new save's own words and what was read off it. */
  ground: string;
  /** The person's own words only, for the language check. */
  voice?: string;
  preferredLocale?: 'en-US' | 'ko-KR';
  savedAt: Date;
  /** One of their first (`FIRST_SAVES_TOGETHER`): the sitting is no bar. */
  amongFirst?: boolean;
  /** The new save was brought in too. */
  broughtIn?: boolean;
  /** A line already said, read again: taken back for less than a new one is refused for (`lendsFeeling`). */
  stored?: boolean;
  /** Every earlier save offered to the model. */
  candidates: readonly SaveLinkCandidate[];
}

export type SaveLinkRefusal = 'unknown_save' | 'same_sitting' | 'empty' | 'not_plain' | 'question' | 'time_or_cause' | 'too_long'
  | 'wrong_language' | 'ungrounded_new' | 'ungrounded_earlier' | 'borrowed_feeling';

export interface SaveLink { to: string; line: string; tier: 0 | 1 | 2; near: boolean }

/* A claim about when, or about what led to what. A matched word stands only
   when one of the two saves says that very word (a save titled "After
   hours"). The distances back in time are the reaction gate's own (`AGO`). */
const TIME_OR_CAUSE = /\b(?:after|afterwards?|before|since|again|once more|until|because|therefore|hence|later|earlier|yesterday|today|tonight|tomorrow|this (?:morning|week|month|year)|then you|so you|led (?:you )?to|made you|caused?|thanks to|as a result|which is why|that(?:'s|’s| is) why|the (?:next|same|following) day|(?:a|one|two|three|few) (?:days?|weeks?|months?|years?))\b|때문|덕분|그래서|그러니까|이후|직후|뒤에|다음\s*날|(?<![가-힣])(?:어제|오늘|내일|그저께|요즘|최근)|이래로|(?<![가-힣])또(?![가-힣])|다시|(?<![가-힣])(?:하루|이틀|사흘|며칠|얼마)\s*(?:만에|뒤|후|전)/giu;

/* Words that fit any two saves: they ground nothing. Beside the reaction
   gate's own stop words, which `wordsFrom` already leaves out. */
const LINK_STOP = new Set(['both', 'each', 'same', 'share', 'shares', 'shared', 'sits', 'beside', 'close', 'near', 'were', 'been', 'than', 'over', 'make', 'makes', 'made',
  'does', 'meet', 'meets', 'hold', 'holds', 'kind', 'side', 'even', 'ones', 'other', 'others', 'while', 'again', 'another']);
const LINK_STOP_KO = /^(?:있|없|같|하는|하던|했던|되는|그리고|모두|둘|함께|너무|정말|다른|이런|그런|어떤|이번|그때|여기|거기|서로|닮|비슷)/u;
const concrete = (words: string[]) => words.filter(word => /[가-힣]/u.test(word) ? !LINK_STOP_KO.test(word) : !LINK_STOP.has(word.toLowerCase().replace(/['’]s$/u, '')));

const clean = (value: string) => value.replace(/\s+/g, ' ').trim().replace(/^["“'‘](.*)["”'’]$/u, '$1').trim();

/** Where a candidate stands, or null for one from the same sitting. */
export function linkTier(candidate: Pick<SaveLinkCandidate, 'savedAt' | 'sharesSignal'>, savedAt: Date, notOneSitting = false): 0 | 1 | 2 | null {
  const apart = savedAt.getTime() - candidate.savedAt.getTime();
  if (apart < SAME_SITTING_MINUTES * MS_PER_MINUTE) return notOneSitting && apart >= 0 ? 2 : null;
  if (apart >= ECHO_MIN_AGE_DAYS * MS_PER_DAY || candidate.sharesSignal === false) return 0;
  return apart >= MS_PER_DAY ? 1 : 2;
}

/** One offered link, as it may be shown, or the check it failed. */
export function judgeSaveLink(offered: { to: string; line: string }, context: SaveLinkContext): SaveLink | { refused: SaveLinkRefusal } {
  const no = (refused: SaveLinkRefusal) => ({ refused });
  const candidate = context.candidates.find(row => row.id.toLowerCase() === offered.to.trim().toLowerCase());
  if (!candidate) return no('unknown_save');
  const tier = linkTier(candidate, context.savedAt, context.amongFirst || Boolean(context.broughtIn && candidate.broughtIn));
  if (tier === null) return no('same_sitting');
  const line = clean(offered.line);
  if (line.length < 4) return no('empty');
  const both = `${context.ground}\n${candidate.ground}`;
  if (!plainEnough(line, both)) return no('not_plain');
  if (/[?？]/u.test(line)) return no('question');
  for (const claim of line.matchAll(TIME_OR_CAUSE)) if (!saysWord(both, claim[0])) return no('time_or_cause');
  if (AGO.test(line) && !AGO.test(both)) return no('time_or_cause');
  const korean = lineIsKorean(line);
  if (korean ? line.length > SAVE_LINK_MAX_KO : line.split(' ').length > SAVE_LINK_MAX_WORDS_EN) return no('too_long');
  /* The person's language, as the reaction line decides it. */
  const voice = context.voice ?? context.ground;
  if (letters(voice) >= 6) {
    const share = hangulShare(voice);
    if (share > 0.5 && !korean || share < 0.05 && korean) return no('wrong_language');
  } else if (context.preferredLocale && korean !== (context.preferredLocale === 'ko-KR')) return no('wrong_language');
  /* A detail from each, really there. */
  const fromNew = [...concrete(wordsFrom(line, context.ground)), ...shortWordsFrom(line, context.ground, candidate.ground)];
  if (!fromNew.length) return no('ungrounded_new');
  const fromEarlier = [...concrete(wordsFrom(line, candidate.ground)), ...shortWordsFrom(line, candidate.ground, context.ground)];
  const cited = candidate.near ? fromEarlier : fromEarlier.filter(word => !fromNew.includes(word));
  if (!cited.length) return no('ungrounded_earlier');
  if ((context.stored ? lendsFeeling : borrowsFeeling)(line, [context.ground, candidate.ground])) return no('borrowed_feeling');
  return { to: candidate.id, line, tier, near: candidate.near };
}

/**
 * The one link to show, or null. Every offered link is judged; of those
 * that stand, the best placed (`linkTier`), then the older save.
 */
export function chooseSaveLink(offered: ReadonlyArray<{ to: string; line: string }> | null | undefined, context: SaveLinkContext): SaveLink | null {
  const when = (id: string) => context.candidates.find(row => row.id === id)!.savedAt.getTime();
  const standing = (offered ?? []).slice(0, SAVE_LINKS_OFFERED).flatMap(link => {
    const judged = judgeSaveLink(link, context);
    return 'refused' in judged ? [] : [judged];
  });
  return standing.sort((a, b) => a.tier - b.tier || when(a.to) - when(b.to))[0] ?? null;
}
