/**
 * A PRINCIPLE IN THE PERSON'S OWN NOUNS (insight goal, phase 5, 2026-11-28).
 *
 * Distillation read only signal statements, so the principles it wrote were
 * self-help that would fit anyone. It now reads the saves themselves
 * (`renderSaveMaterial`, as the reader does), and these deterministic gates
 * hold what it writes to the reader's own voice rules: a principle reuses at
 * least one concrete word from the saves behind the signals it cites, and
 * carries no dash, no stock or horoscope phrasing, and for Korean no formal
 * 니다 ending or retired word. A refused candidate gets one repair call with
 * these reasons; what still fails is dropped.
 *
 * Quoted words are the person's and are not judged (as in a reading).
 */
import type { SupportedLocale } from './locales.js';
import {
  KOREAN_BANNED_WORDS, koreanStyleViolations, readingWords, reusesConcreteSourceWord, stockPhrases, usesDash, withoutQuotes,
} from './top-of-mind-quality.js';

export type PrincipleVoiceReason = 'names_nothing' | 'dash' | 'stock_phrase' | 'korean_style';

export interface PrincipleVoiceIssue {
  reason: PrincipleVoiceReason;
  /** The candidate's own offending words, for the repair call only. Never logged. */
  tokens?: string[];
}

/* THE SELF-HELP TELLS. The reading's stock phrases catch its own scaffolding;
   a principle reaches for a different one, the advice that fits everyone. */
const PRINCIPLE_STOCK_PHRASES: readonly RegExp[] = [
  /\bstay true to (yourself|who you are)\b/iu,
  /\bbe true to yourself\b/iu,
  /\b(follow|listen to|trust) your (heart|passion|passions|intuition|inner voice)\b/iu,
  /\btrust the process\b/iu,
  /\bembrace (change|growth|the journey|uncertainty|the unknown|who you are)\b/iu,
  /\b(step|get|move) (out of|outside) your comfort zone\b/iu,
  /\bprioriti[sz]e (your )?(well[- ]?being|self[- ]care|growth|what matters)\b/iu,
  /\blive (authentically|in the moment|with intention|intentionally)\b/iu,
  /\bpersonal growth\b/iu,
  /\bwhat truly matters\b/iu,
];

function principleStockPhrases(text: string): string[] {
  const own = withoutQuotes(text);
  return [...stockPhrases(text), ...PRINCIPLE_STOCK_PHRASES.flatMap(phrase => { const hit = own.match(phrase); return hit ? [hit[0]] : []; })];
}

/**
 * The first gate a candidate fails, or null. `sources` are the texts of the
 * saves shown behind its cited signals (`saveSourceTexts`). With no concrete
 * word among them (a signal resting only on review answers, or nothing
 * shown) there is nothing to name, and only the voice gates apply.
 */
export function principleVoiceIssue(statement: string, sources: readonly string[], locale: SupportedLocale): PrincipleVoiceIssue | null {
  if (locale === 'ko-KR') {
    const stiff = koreanStyleViolations(statement);
    if (stiff.length) return { reason: 'korean_style', tokens: stiff };
  }
  if (usesDash(statement)) return { reason: 'dash' };
  const stock = principleStockPhrases(statement);
  if (stock.length) return { reason: 'stock_phrase', tokens: stock };
  if (sources.some(text => readingWords(text).length > 0) && !reusesConcreteSourceWord(statement, sources)) return { reason: 'names_nothing' };
  return null;
}

/**
 * What a refusal means, said to the writer on its one repair call. Plain
 * instructions from controlled codes; the only free text is the candidate's
 * own offending words, quoted. Never source text.
 */
export function principleRepairNote(index: number, issue: PrincipleVoiceIssue): string {
  const base = (() => {
    switch (issue.reason) {
      case 'names_nothing': return 'It names nothing from their saves. Name a concrete thing from the saves behind its signals: an object, a place, an act or a phrase they used.';
      case 'dash': return 'Use no dashes as punctuation; use a period or a comma.';
      case 'stock_phrase': return 'It is advice that fits anyone. Drop the stock phrase and say the particular choice their saves show.';
      case 'korean_style': return `End no Korean sentence in 니다, and never use these words: ${KOREAN_BANNED_WORDS.join(', ')}.`;
    }
  })();
  const tokens = issue.tokens?.length ? ` Change exactly: ${issue.tokens.map(token => `"${token.slice(0, 60)}"`).join(', ')}.` : '';
  return `Candidate ${index + 1}: ${base}${tokens}`;
}
