/**
 * A PRINCIPLE IN THE PERSON'S OWN NOUNS (insight goal, phase 5, 2026-11-28).
 *
 * Distillation read only signal statements, so the principles it wrote were
 * self-help that would fit anyone. It now reads the saves themselves
 * (`renderSaveMaterial`, as the reader does), and these deterministic gates
 * hold what it writes to the reader's own voice rules: a principle reuses at
 * least one ordinary concrete word from the saves behind the signals it
 * cites, and carries no dash, no stock or horoscope phrasing, and for Korean
 * no formal 니다 ending or retired word. A refused candidate gets one repair
 * call with these reasons; what still fails is dropped.
 *
 * Principles stay free of proper nouns (the context test), so only a
 * non-proper word of a save counts as one of "their nouns": Jeju and Olle do
 * not, the trail does. Quoted words are the person's and are not judged.
 */
import type { DistillPrinciplesInput } from './model-provider.js';
import type { SupportedLocale } from './locales.js';
import { PRINCIPLE_DISTILL_CONTEXT_MAX, renderPrincipleDistillContext } from './principle-input.js';
import { splitImageReading, type SaveMaterial } from './save-material.js';
import {
  KOREAN_BANNED_WORDS, koreanStyleViolations, readingWords, sameStem, stockPhrases, usesDash, withoutQuotes,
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
  // The same advice in Korean.
  /나 자신에게/u,
  /진정한 나/u,
  /성장을 받아들/u,
  /있는 그대로의 나/u,
  /과정을 믿/u,
  /마음의 소리/u,
];

function principleStockPhrases(text: string): string[] {
  const own = withoutQuotes(text);
  return [...stockPhrases(text), ...PRINCIPLE_STOCK_PHRASES.flatMap(phrase => { const hit = own.match(phrase); return hit ? [hit[0]] : []; })];
}

/** One text the gate reads; a title's words are ordinary words, never names. */
export interface PrincipleGateSource { text: string; title?: true }

/** Bump when the gate's rules change, so a cached repair is never reused under new rules. */
export const PRINCIPLE_GATE_VERSION = 'principle-voice-v2';

/** Only the person's own words in what the writer was shown of one save:
 * what they typed, their reflection answers, a recording's transcript, the
 * words in an image, a link's title. Never WAKA's onboarding question or a
 * reflection question, a machine's description of a picture or a page, a
 * hostname or a file name. */
export function principleGateTexts(save: SaveMaterial): PrincipleGateSource[] {
  const out: PrincipleGateSource[] = [{ text: save.text }, ...save.reflections.map(row => ({ text: row.answer }))];
  for (const row of save.attachments) {
    if (row.type === 'audio' && row.text) out.push({ text: row.text });
    else if (row.type === 'image' && row.text) { const { words } = splitImageReading(row.text); if (words) out.push({ text: words }); }
    else if (row.type === 'link' && row.title) out.push({ text: row.title, title: true });
  }
  return out.filter(row => row.text.trim());
}

/* KOREAN PARTICLES AND ENDINGS, longest first, mirroring the reader's list
   (`KOREAN_PARTICLES` in top-of-mind-quality.ts) so 책은 and 책을, 집으로 and
   집에서 meet at 책 and 집. A conjugated act (걷기, 걸어서) may stay apart. */
const HANGUL_SUFFIXES = ['이에요', '이라는', '에서는', '에서도', '으로는', '으로도', '예요', '라는', '이야', '이죠', '에서', '에게', '에는',
  '에도', '에선', '으로', '처럼', '보다', '이랑', '이나', '마다', '까지', '부터', '이라', '와의', '과의', '들은', '들을', '들이', '들의',
  '을', '를', '이', '가', '은', '는', '에', '께', '와', '과', '도', '만', '로', '의', '랑', '나', '야', '죠', '들'];
/* One-syllable words that name nothing. */
const HANGUL_EMPTY = new Set(['것', '수', '더', '잘', '늘', '또', '좀', '꼭', '왜', '그', '이', '저', '때', '중', '등', '나', '너', '난', '전', '안', '못', '한', '할', '해']);

export function hangulStem(word: string): string {
  let stem = word;
  for (let pass = 0; pass < 2; pass++) {
    const suffix = HANGUL_SUFFIXES.find(ending => stem.endsWith(ending) && [...stem].length > [...ending].length);
    if (!suffix) break;
    stem = stem.slice(0, stem.length - suffix.length);
  }
  return stem;
}

/** Concrete Hangul words as stems: particles off, abstractions, verb forms
 * and one-syllable function words out. */
function hangulWords(text: string): string[] {
  const tokens = text.normalize('NFKC').match(/\p{Script=Hangul}+/gu) ?? [];
  return tokens.flatMap(token => {
    // The reader's filter drops abstractions and verb forms; a bare one-syllable noun passes here.
    if ([...token].length >= 2 && !readingWords(token).length) return [];
    const stem = hangulStem(token);
    return stem && !HANGUL_EMPTY.has(stem) ? [stem] : [];
  });
}

const sameHangulStem = (left: string, right: string) =>
  left === right || ([...left].length >= 2 && [...right].length >= 2 && [...left].slice(0, 2).join('') === [...right].slice(0, 2).join(''));

const CAPITALIZED = /^\p{Lu}\p{Ll}/u;
/** A line that is not running prose: a heading, a bullet, or Title Case. */
function headingLine(line: string): boolean {
  if (/^\s*(?:#|[-*•·▪◦]|\d+[.)])\s*/u.test(line)) return true;
  /* Title Case only from four words up: a short answer ("With Minji") is
     prose, and its capitals may be names. */
  const words = line.match(/\p{Script=Latin}[\p{L}'’]*/gu) ?? [];
  if (words.length < 4) return false;
  const long = words.filter(word => word.length > 3);
  return long.length >= 2 && long.filter(word => CAPITALIZED.test(word)).length >= long.length * 0.8;
}

/** Latin words the saves write as names, in running prose: a capitalized
 * word mid-sentence, or every word of a run of capitalized words, even one
 * opening a sentence ("Jeju Olle changed me"). Never a word written in
 * lower case anywhere. A title, a markdown heading, a bullet line, a Title
 * Case line of four words or more, and a lone capital after an ellipsis or
 * a sentence end are not evidence of a name. */
export function properNouns(sources: ReadonlyArray<string | PrincipleGateSource>): Set<string> {
  const named = new Set<string>(), plain = new Set<string>();
  for (const source of sources) {
    const { text, title } = typeof source === 'string' ? { text: source, title: undefined } : source;
    for (const line of text.normalize('NFKC').split('\n')) {
      const prose = !title && !headingLine(line);
      const tokens = [...line.matchAll(/\p{Script=Latin}[\p{L}\p{N}'’]*/gu)];
      const capital = (index: number) => Boolean(tokens[index] && CAPITALIZED.test(tokens[index]![0]));
      const joined = (left: number, right: number) => capital(left) && capital(right)
        && /^[ \t]+$/u.test(line.slice(tokens[left]!.index! + tokens[left]![0].length, tokens[right]!.index));
      tokens.forEach((match, index) => {
        const word = match[0];
        if (/^\p{Ll}/u.test(word)) { plain.add(word.toLowerCase()); return; }
        if (!prose || !CAPITALIZED.test(word)) return;
        const before = line.slice(0, match.index).trimEnd();
        const opening = !before || /[.!?:;"“”(…]$/u.test(before);
        if (!opening || joined(index - 1, index) || joined(index, index + 1)) named.add(word.toLowerCase());
      });
    }
  }
  return new Set([...named].filter(word => !plain.has(word)));
}

/** Whether the statement names an ordinary concrete thing from `sources`,
 * or null when the sources offer none to name. */
function namesTheirThing(statement: string, sources: ReadonlyArray<string | PrincipleGateSource>): boolean | null {
  const proper = properNouns(sources);
  const texts = sources.map(source => typeof source === 'string' ? source : source.text);
  const latin = [...new Set(texts.flatMap(readingWords).filter(word => !/\p{Script=Hangul}/u.test(word) && !proper.has(word)))];
  const hangul = [...new Set(texts.flatMap(hangulWords))];
  if (!latin.length && !hangul.length) return null;
  const own = withoutQuotes(statement);
  const words = readingWords(own).filter(word => !/\p{Script=Hangul}/u.test(word));
  if (words.some(word => latin.some(source => sameStem(word, source)))) return true;
  if (hangulWords(own).some(word => hangul.some(source => sameHangulStem(word, source)))) return true;
  // A Korean principle of English saves (or the reverse) cannot repeat their
  // words: only when the two really are in different scripts is it silent.
  const letters = own.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return false;
  const statementHangul = (own.match(/\p{Script=Hangul}/gu)?.length ?? 0) * 2 >= letters;
  return statementHangul ? hangul.length ? false : null : latin.length ? false : null;
}

/**
 * The first gate a candidate fails, or null. `sources` are what the writer
 * was shown of the saves behind its cited signals (`principleGateTexts`, and
 * a first review's excerpts). With no ordinary concrete word among them (a
 * signal resting only on review answers, saves that offer only names, or
 * nothing shown) there is nothing to name, and only the voice gates apply.
 */
export function principleVoiceIssue(statement: string, sources: ReadonlyArray<string | PrincipleGateSource>, locale: SupportedLocale): PrincipleVoiceIssue | null {
  if (locale === 'ko-KR') {
    const stiff = koreanStyleViolations(statement);
    if (stiff.length) return { reason: 'korean_style', tokens: stiff };
  }
  if (usesDash(statement)) return { reason: 'dash' };
  const stock = principleStockPhrases(statement);
  if (stock.length) return { reason: 'stock_phrase', tokens: stock };
  if (namesTheirThing(statement, sources) === false) return { reason: 'names_nothing' };
  return null;
}

/**
 * What a refusal means, said to the writer on its one repair call: the
 * candidate by its number, a plain instruction from a controlled code, and
 * only the candidate's own offending words. Never source text, and never
 * the refused statement itself.
 */
export function principleRepairNote(index: number, issue: PrincipleVoiceIssue): string {
  const base = (() => {
    switch (issue.reason) {
      case 'names_nothing': return 'It names nothing from their saves. Name an ordinary concrete thing from the saves behind its signals: an object, a place, an act or a phrase they used, never a proper noun.';
      case 'dash': return 'Use no dashes as punctuation; use a period or a comma.';
      case 'stock_phrase': return 'It is advice that fits anyone. Drop the stock phrase and say the particular choice their saves show.';
      case 'korean_style': return `End no Korean sentence in 니다, and never use these words: ${KOREAN_BANNED_WORDS.join(', ')}.`;
    }
  })();
  const tokens = issue.tokens?.length ? ` Change exactly: ${issue.tokens.map(token => `"${token.slice(0, 60)}"`).join(', ')}.` : '';
  return `Candidate ${index + 1}: ${base}${tokens}`;
}

/**
 * The one repair call's input, or null when not even one note fits. The
 * WHOLE context, heading and fences included, stays within
 * `PRINCIPLE_DISTILL_CONTEXT_MAX`; notes that do not fit are left out.
 */
export function principleRepairInput(input: DistillPrinciplesInput,
  refused: ReadonlyArray<{ index: number; issue: PrincipleVoiceIssue }>): DistillPrinciplesInput | null {
  const repair: string[] = [];
  for (const { index, issue } of refused) {
    const next = [...repair, principleRepairNote(index, issue)];
    if (renderPrincipleDistillContext({ ...input, repair: next }).length > PRINCIPLE_DISTILL_CONTEXT_MAX) break;
    repair.push(next.at(-1)!);
  }
  return repair.length ? { ...input, repair } : null;
}
