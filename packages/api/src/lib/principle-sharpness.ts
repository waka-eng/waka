/**
 * HOW SHARP IS A PRINCIPLE, WITHOUT A MODEL (goal `principles-find-people`,
 * phase 1, 2026-12-27).
 *
 * The founder's bar: "A principle should be sharp enough that its owner
 * reads it and thinks 'that is literally me', not something that fits
 * anyone." Whether a sentence fits anyone is a judgment, and the judge that
 * could make it costs money this goal does not have. So this module is a
 * measuring instrument only: it refuses nothing, changes no behaviour, and
 * is called by tests and evals so a baseline can be written down before
 * anything is changed.
 *
 * It answers two separate questions, because they are two separate failures:
 *
 *   1. DOES IT CARRY A GROUNDED TRADE-OFF? Exactly the production gate's
 *      answer (`contrastIssue` in principle-quality.ts): the writer named a
 *      passed-over option, the statement says it as a choice over that
 *      option, and the option is in the person's saves. Nothing is decided
 *      here that the gate does not already decide.
 *
 *   2. WOULD IT FIT ANYONE? A PROXY, NOT THE JUDGE. Three deterministic
 *      tells: a self-help stock phrase (the gate's own list); naming nothing
 *      from the owner's saves (the gate's own check); or HELD BY ONE WORD:
 *      the statement reuses a single ordinary word of the saves and says
 *      nothing else of theirs ("Never stop learning", beside a save about
 *      learning Spanish). The gate passes that line; a reader would not.
 *
 * WHAT THE PROXY CANNOT SEE. It reads words, not meaning. It cannot tell a
 * short honest rule about one thing ("Run by the river early") from a
 * horoscope that echoes one word, so it flags both; and a generic line that
 * echoes two words of the saves passes. Korean verbs conjugate away from
 * their stem, so a Korean rule counts fewer of its own words than an English
 * one. The fixture test records how often each happens. Read every number
 * from here as "the cheap check says", never as "a reader says".
 *
 * TRIED AND REMOVED: the swap test (hand the statement to other people and
 * count whom it would also pass for). On the fixture it caught no generic
 * line the gate had missed and its highest scorer was a real trade-off
 * (docs/goals/principles-find-people.md, Log 2026-12-27).
 */
import type { SupportedLocale } from './locales.js';
import {
  contrastIssue, namesTheirThing, principleVoiceIssue, type PrincipleContrast, type PrincipleGateSource,
} from './principle-quality.js';

export type PrincipleSources = ReadonlyArray<string | PrincipleGateSource>;

/** The statement names a passed-over option that the production gate accepts as grounded. */
export function hasGroundedTradeoff(statement: string, sources: PrincipleSources, contrast: PrincipleContrast): boolean {
  return Boolean(contrast.over?.trim()) && contrastIssue(statement, sources, contrast) === null;
}

/** The distinct words of the statement that the gate reads as the owner's own. */
export function ownWordCount(statement: string, sources: PrincipleSources): number {
  const own: string[] = [];
  for (const word of statement.normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (namesTheirThing(word, sources) !== true) continue;
    if (!own.some(known => namesTheirThing(word, [known]) === true)) own.push(word);
  }
  return own.length;
}

/**
 * Fewer of the owner's own words than this and the statement is held to them
 * by one word. Set on the fixture (principle-sharpness.test.ts), where no
 * hand-written trade-off falls under it. A tuning constant of a measuring
 * instrument, not of generation: nothing in the product reads it.
 */
export const FITS_ANYONE_MIN_OWN_WORDS = 2;

export type FitsAnyoneReason = 'stock_phrase' | 'names_nothing' | 'one_word';

/** Why the cheap check thinks the statement would fit anyone, or null. A proxy for a judge. */
export function fitsAnyone(statement: string, sources: PrincipleSources, locale: SupportedLocale): FitsAnyoneReason | null {
  /* With no sources the gate reads voice only, so a stock phrase is found whatever else is wrong. */
  if (principleVoiceIssue(statement, [], locale)?.reason === 'stock_phrase') return 'stock_phrase';
  const names = namesTheirThing(statement, sources);
  /* null: the saves offer nothing to name, or are in another script. The check is silent, as the gate is. */
  if (names === null) return null;
  if (!names) return 'names_nothing';
  return ownWordCount(statement, sources) < FITS_ANYONE_MIN_OWN_WORDS ? 'one_word' : null;
}

export type PrincipleSharpness = 'tradeoff' | 'one_sided' | 'fits_anyone';

export interface PrincipleSharpnessInput {
  statement: string;
  locale: SupportedLocale;
  /** What the writer was shown of the owner's saves. */
  sources: PrincipleSources;
  contrast?: PrincipleContrast;
}

/**
 * One word for a statement. A grounded trade-off wins: it names what the
 * person passed over, from their own saves.
 * Otherwise the fits-anyone proxy, and what is left is one-sided: theirs,
 * and not yet a choice.
 */
export function principleSharpness(input: PrincipleSharpnessInput): PrincipleSharpness {
  if (hasGroundedTradeoff(input.statement, input.sources, input.contrast ?? {})) return 'tradeoff';
  return fitsAnyone(input.statement, input.sources, input.locale) ? 'fits_anyone' : 'one_sided';
}
