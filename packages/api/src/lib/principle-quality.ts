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

export type PrincipleVoiceReason = 'names_nothing' | 'dash' | 'stock_phrase' | 'korean_style'
  | 'no_alternative' | 'ungrounded_alternative' | 'plan_like';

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
export const PRINCIPLE_GATE_VERSION = 'principle-voice-v4';

/** The passed-over option is a short noun phrase, not a second rule. */
export const PRINCIPLE_OVER_MAX_CHARS = 80;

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
  /* A line whose words are all capitalised (a title, a short note such as
     "Rainy Morning Walk" or "With Minji"; short words like "of" aside) is
     not running prose: its words are ordinary words. */
  const words = line.match(/\p{Script=Latin}[\p{L}'’]*/gu) ?? [];
  const long = words.filter(word => word.length > 3);
  return words.length > 0 && words.every(word => CAPITALIZED.test(word) || (word.length <= 3 && !/^\p{Lu}/u.test(word) && long.length > 0))
    && (long.length === 0 ? words.every(word => CAPITALIZED.test(word)) : long.every(word => CAPITALIZED.test(word)));
}

/** Latin words the saves write as names: capitalized mid-sentence in mixed
 * case running prose, and never written in lower case anywhere. A word
 * opening a sentence (or following an ellipsis) is never a name, nor is any
 * word of a title, a markdown heading, a bullet line or a line whose words
 * are all capitalised. The gate may let a name through this way; the prompt
 * already forbids names, and a good principle is never dropped for one. */
export function properNouns(sources: ReadonlyArray<string | PrincipleGateSource>): Set<string> {
  const named = new Set<string>(), plain = new Set<string>();
  for (const source of sources) {
    const { text, title } = typeof source === 'string' ? { text: source, title: undefined } : source;
    for (const line of text.normalize('NFKC').split('\n')) {
      const prose = !title && !headingLine(line);
      for (const match of line.matchAll(/\p{Script=Latin}[\p{L}\p{N}'’]*/gu)) {
        const word = match[0];
        if (/^\p{Ll}/u.test(word)) { plain.add(word.toLowerCase()); continue; }
        if (!prose || !CAPITALIZED.test(word)) continue;
        const before = line.slice(0, match.index).trimEnd();
        if (before && !/[.!?:;"“”(…]$/u.test(before)) named.add(word.toLowerCase());
      }
    }
  }
  return new Set([...named].filter(word => !plain.has(word)));
}

/** Whether the statement names an ordinary concrete thing from `sources`,
 * or null when the sources offer none to name. */
export function namesTheirThing(statement: string, sources: ReadonlyArray<string | PrincipleGateSource>): boolean | null {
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
export function principleVoiceIssue(statement: string, sources: ReadonlyArray<string | PrincipleGateSource>, locale: SupportedLocale,
  contrast: PrincipleContrast = {}): PrincipleVoiceIssue | null {
  if (locale === 'ko-KR') {
    const stiff = koreanStyleViolations(statement);
    if (stiff.length) return { reason: 'korean_style', tokens: stiff };
  }
  if (usesDash(statement)) return { reason: 'dash' };
  const stock = principleStockPhrases(statement);
  if (stock.length) return { reason: 'stock_phrase', tokens: stock };
  if (namesTheirThing(statement, sources) === false) return { reason: 'names_nothing' };
  const plan = planTokens(statement);
  if (plan.length) return { reason: 'plan_like', tokens: plan };
  return contrastIssue(statement, sources, contrast);
}

/**
 * PRINCIPLES, NOT PLANS (2026-12-11). A principle is how the person chooses
 * again and again; a course code or a figure marks an item on their list
 * ("Make room for design alongside FAR and REG, with IDES 60…"). Outside a
 * quote, any digit, or two or more all-capital codes, refuses the statement
 * for one repair. One acronym alone (ASL) is a subject, not a plan. Across
 * the 66 principles of the stored eval runs it flags exactly the three
 * course-code ones. Meaning-level plans are not caught here: a judge rule for
 * them failed its replay gate (docs/goals/principles-as-context.md).
 */
export function planTokens(statement: string): string[] {
  const own = withoutQuotes(statement);
  const digits = own.match(/[^\s]*\p{Nd}[^\s]*/gu) ?? [];
  const codes = own.match(/\b[A-Z]{2,}\b/g) ?? [];
  return [...digits, ...(codes.length >= 2 ? codes : [])];
}

/**
 * A GROUNDED TRADE-OFF, NEVER AN INVENTED ONE (algorithm audit 2026-12-06,
 * P0-5). A rule that names nothing it beats agrees with everyone, which is
 * what makes a principle a horoscope; but a contrast the person never faced
 * is an invention. So the writer names the option a rule is chosen over only
 * when the cited saves or signals show it (`over`), and otherwise leaves
 * `over` null and the rule one-sided, as before. These checks apply only to
 * a named option: it must be said in the statement as a choice over it, be
 * short, be a real option rather than the preferred one negated ("not the
 * stairs"), and share an ordinary concrete word with the saves or signal
 * statements behind the rule. Where the gate cannot tell (no nameable words,
 * or a different script), the grounding judge decides.
 */
export interface PrincipleContrast {
  over?: string | null;
  unless?: string | null;
  /** The cited signals' statements: a passed-over option may be grounded there too. */
  signalStatements?: readonly string[];
}

const CONTRAST_MARKER = /\b(?:over|rather than|instead of|before)\b|보다|대신|말고|먼저/iu;
const NEGATED_OPTION = /^(?:not|no|never|without|nothing|don'?t|do not|doesn'?t)\b|^(?:안|못)\s|않|없이|아닌/iu;

function sharesWord(phrase: string, text: string): boolean {
  const latin = readingWords(text).filter(word => !/\p{Script=Hangul}/u.test(word));
  const hangul = hangulWords(text);
  return readingWords(phrase).filter(word => !/\p{Script=Hangul}/u.test(word)).some(word => latin.some(other => sameStem(word, other))) ||
    hangulWords(phrase).some(word => hangul.some(other => sameHangulStem(word, other)));
}

export function contrastIssue(statement: string, sources: ReadonlyArray<string | PrincipleGateSource>, contrast: PrincipleContrast): PrincipleVoiceIssue | null {
  const over = contrast.over?.trim();
  const unless = contrast.unless?.trim();
  const grounds = [...sources, ...(contrast.signalStatements ?? [])];
  if (over) {
    const own = withoutQuotes(statement);
    const words = [...readingWords(over).filter(word => !/\p{Script=Hangul}/u.test(word)), ...hangulWords(over)];
    /* a real option (not the preferred one negated), short, and named in the
       statement as a choice over it */
    if (over.length > PRINCIPLE_OVER_MAX_CHARS || NEGATED_OPTION.test(over) || !words.length ||
      !CONTRAST_MARKER.test(own) || !sharesWord(over, own)) return { reason: 'no_alternative' };
    if (namesTheirThing(over, grounds) === false) return { reason: 'ungrounded_alternative' };
  }
  if (unless && (unless.length > PRINCIPLE_OVER_MAX_CHARS || namesTheirThing(unless, grounds) === false)) {
    return { reason: 'ungrounded_alternative' };
  }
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
      case 'no_alternative': return 'Say the option it beats plainly, as "X over Y", with Y short, named, and never X negated. If their saves show none, set over to null and keep the rule one-sided.';
      case 'plan_like': return 'It reads as a plan for one thing (a course code or a figure), not how they choose. Say the choice they make again and again, with no codes or numbers.';
      case 'ungrounded_alternative': return 'Its passed-over option or exception is not in their saves. Name only what the cited saves show them choosing against, or set over and unless to null and keep the rule one-sided.';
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
