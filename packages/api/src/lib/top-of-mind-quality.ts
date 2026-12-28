import type { SupportedLocale } from './locales.js';
import type { ModelProvider, TopOfMindReviewInput } from './model-provider.js';
import { renderSaveMaterial, type SaveMaterial } from './save-material.js';
import { centroid, vendiScore, type PreparedVectors } from './meaning-distinctness.js';

/** The sources behind an entry, not the number of signal IDs it names. */
export interface TopOfMindQualityContext {
  locale: SupportedLocale;
  signalOrigins: ReadonlyMap<string, readonly string[]>;
  sourceTexts: ReadonlyMap<string, readonly string[]>;
  /** The saves themselves, so the reviewer reads the same rendering the
   * writer read (`renderSaveMaterial`). Absent: the joined source texts. */
  materials?: ReadonlyMap<string, SaveMaterial>;
}

/** How much of one original the publication reviewer reads. */
export const REVIEW_SOURCE_CHARS = 1600;

/**
 * HOW MANY DIFFERENT IDEAS THE BOARD HOLDS (audit 2026-12-06, P0-2), in
 * shadow: measured and logged at the publication assessment, never enforced
 * and never shown to the person. Each entry is placed at the centroid of its
 * cited signals' vectors, centered on the profile mean exactly as selection
 * compared them; the Vendi score of those centroids is the effective number
 * of distinct entries (all one idea: 1; all different: the entry count). A
 * lexical measure called five notes that all said "physical versus screen"
 * distinct, which is why this reads meaning. Below this share of the entry
 * count the assessment flags the board as low; the share is a starting
 * value to calibrate on labelled boards before anything enforces it.
 */
export const TOP_OF_MIND_VENDI_ALERT_RATIO = 0.8;

export interface BoardDistinctness {
  /** Entries that could be placed (at least one cited signal with a vector). */
  measured: number;
  boardVendi: number;
  boardVendiPerEntry: number;
  basis: PreparedVectors['basis'];
  low: boolean;
}

/** Pure. Null when fewer than two entries can be placed: one entry is
 * trivially distinct, and an unplaced board says nothing. */
export function boardDistinctness(
  entries: ReadonlyArray<{ citedSignalIds: readonly string[] }>,
  vectors: PreparedVectors,
): BoardDistinctness | null {
  const placed = entries
    .map(entry => centroid(entry.citedSignalIds.map(id => vectors.byId.get(id)).filter((v): v is readonly number[] => v !== undefined)))
    .filter((v): v is number[] => v !== null);
  if (placed.length < 2) return null;
  const vendi = vendiScore(placed);
  if (vendi === null) return null;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const perEntry = vendi / placed.length;
  return { measured: placed.length, boardVendi: round(vendi), boardVendiPerEntry: round(perEntry), basis: vectors.basis,
    low: perEntry < TOP_OF_MIND_VENDI_ALERT_RATIO };
}

export interface ReadingQualityRejection {
  reason: 'language' | 'korean_style' | 'single_source' | 'copied_source' | 'dash' | 'stock_phrase';
  fields: Array<'body' | 'belief' | 'prompt'>;
  distinctOrigins: number;
  /** The exact offending words of newly written text, for the writer's retry.
   * Never logged: they are generated wording. */
  tokens?: string[];
}

const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Cheap script prefilter. The separate publication review checks the actual
 * language, including Latin-script languages and mostly-English Korean text. */
export function readingMatchesLocale(text: string, locale: SupportedLocale): boolean {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const hangul = text.match(/\p{Script=Hangul}/gu)?.length ?? 0;
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return locale === 'ko-KR'
    ? hangul > 0 && hangul >= letters * 0.2
    : latin > 0 && latin >= letters * 0.8;
}

/* ONE SENTENCE OVER THE SAVES (founder, 2026-12-26: "this current top of
   mind feels so complex and not wow"). The lead no longer carries the saves
   in words: they are shown under it. One sentence, or two short ones since
   2026-12-28 (a thought often needs its reason beside it), of about this
   many words in English, or this many characters in Korean. Asked of
   the writer and flagged by the judge; not a hard gate, so a reading
   written before this still stands until its next rewrite. */
export const READING_LEAD_MAX_WORDS = 28;
export const READING_LEAD_MAX_KOREAN_CHARS = 65;
/** At most one quoted span of the person's own words per entry, of at most this many words. */
export const READING_QUOTE_MAX_WORDS = 8;
/** An entry is a copy when one source makes up more than this share of it. */
export const READING_COPY_MAX_SHARE = 0.6;
/** Quotes shorter than this many words do not count toward the one-quote limit. */
export const READING_QUOTE_MIN_WORDS = 3;
/** With the allowed quote removed, fewer normalised characters than this are not measured. */
export const READING_COPY_MIN_OWN_CHARS = 12;

const QUOTED_SPAN = /"([^"]+)"|“([^”]+)”|‘([^’]+)’|「([^」]+)」|『([^』]+)』/gu;
const inner = (match: RegExpMatchArray | string[]) => (match.slice(1).find(Boolean) ?? '').trim();
/** The quoted spans in an entry, as the person's words it claims to carry. */
export function quotedSpans(text: string): string[] {
  return [...text.matchAll(QUOTED_SPAN)].map(inner).filter(Boolean);
}
/** The text with every quoted span removed: the person's own words are
 * theirs, and the voice gates judge only what the reading says itself. */
export function withoutQuotes(text: string): string {
  return text.replace(QUOTED_SPAN, ' ');
}
const wordCount = (text: string) => text.split(/\s+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

/** Longest common substring of at least `need` characters, prefiltered: such
 * a run must contain one of the candidate's blocks of half that length. */
function sharesRun(candidate: string, passage: string, need: number): boolean {
  if (need <= 0) return true;
  if (passage.length < need) return false;
  const block = Math.max(1, Math.floor(need / 2));
  let hinted = false;
  for (let start = 0; start + block <= candidate.length && !hinted; start += block) {
    hinted = passage.includes(candidate.slice(start, start + block));
  }
  if (!hinted) return false;
  let previous = new Array<number>(passage.length + 1).fill(0);
  for (let i = 1; i <= candidate.length; i++) {
    const row = new Array<number>(passage.length + 1).fill(0);
    for (let j = 1; j <= passage.length; j++) {
      if (candidate[i - 1] === passage[j - 1]) {
        row[j] = previous[j - 1]! + 1;
        if (row[j]! >= need) return true;
      }
    }
    previous = row;
  }
  return false;
}

/**
 * A reading may carry the person's own words once: one quoted span taken
 * from a save, of at most READING_QUOTE_MAX_WORDS words. Other quoted text (a
 * title the save does not contain) is not their words and is not limited.
 * The allowed quote never counts toward copying. What a field may not be is
 * mostly a save: it is a copy when one run shared with a single source makes
 * up more than READING_COPY_MAX_SHARE of what the field says outside that
 * quote, however it is punctuated, cased or wrapped in new filler.
 *
 * The rule this replaced rejected any 24-letter overlap (about five words),
 * so the person could never be quoted at all. (insight goal, 2026-11-28)
 */
export function copiesSource(text: string, sources: readonly string[], options: { quoteRule?: boolean } = {}): boolean {
  if (!normalize(text)) return true;
  const originals = sources.map(normalize).filter(Boolean);
  const theirs = quotedSpans(text).filter(quote => {
    const words = normalize(quote);
    return words.length > 0 && originals.some(original => original.includes(words));
  });
  /* Only a quote of READING_QUOTE_MIN_WORDS or more is "the" quote: single
     words such as "home" and "work" are vocabulary, not stitching. The
     quote-count rule is new (2026-11-28) and skipped for published text. */
  const counted = theirs.filter(quote => wordCount(quote) >= READING_QUOTE_MIN_WORDS);
  if (options.quoteRule !== false && (counted.length > 1 || theirs.some(quote => wordCount(quote) > READING_QUOTE_MAX_WORDS))) return true;
  const own = normalize(text.replace(QUOTED_SPAN, (span: string, ...groups: unknown[]) => {
    const words = (groups.slice(0, 5).find((group): group is string => typeof group === 'string' && group.length > 0) ?? '').trim();
    return theirs.includes(words) ? ' ' : span;
  }));
  // Too little of its own left to measure: what remains is a few words
  // around the person's quote, not a copied sentence.
  if (own.length < READING_COPY_MIN_OWN_CHARS && own.length < normalize(text).length) return false;
  if (!own) return false;
  const need = Math.floor(own.length * READING_COPY_MAX_SHARE) + 1;
  return originals.some(original => original.includes(own) || sharesRun(own, original, need));
}

/**
 * THE FORMULA'S TELLS (live eval, 2026-11-28). Readings across eight people
 * kept reaching for the same scaffolding ("These saves suggest", "is taking
 * shape", "is moving from X to Y"). A phrase that fits every reading says
 * nothing about this one, so it sends the entry back for a rewrite. Quoted
 * words are the person's and are not judged.
 */
const STOCK_PHRASES: readonly RegExp[] = [
  /\bthese (saves|inspirations|pulses|signals) (suggest|show|reveal|point)/iu,
  /\bthe possibility taking shape\b/iu,
  /\btaking shape\b/iu,
  /\b(is|are|you're|you are) moving from\b[^.!?]*\bto\b/iu,
  /\bsomething is shifting\b/iu,
  /\ba (quiet|deeper) (thread|pattern) (runs|emerges)\b/iu,
];
export function stockPhrases(text: string): string[] {
  const own = withoutQuotes(text);
  return STOCK_PHRASES.flatMap(phrase => { const hit = own.match(phrase); return hit ? [hit[0]] : []; });
}
export function usesStockPhrase(text: string): boolean {
  return stockPhrases(text).length > 0;
}

/**
 * The founder's Korean copy rule: no sentence-final formal ㅂ니다 endings
 * (됩니다, 옮겨갑니다, 있습니다), and none of the product-internal or stiff
 * words people do not say about themselves. Korean readings only.
 *
 * Whole words, not substrings (code review, 2026-11-28): 노트북, 신호등 and
 * 코드리뷰 are other words; a banned word counts on its own or followed by a
 * particle (노트를, 당신은). 다니다 is a verb, not a formal ending: only a
 * syllable carrying the ㅂ final before 니다, at the end of a sentence,
 * counts. The person's quoted words are theirs and are not judged.
 */
export const KOREAN_BANNED_WORDS = ['영감', '시그널', '신호', '노트', '간직', '리뷰', '당신', '메모리'] as const;
const KOREAN_PARTICLES = '(?:이에요|예요|이라는|라는|이야|이죠|에서|에게|에는|에도|에선|으로|처럼|보다|이랑|이나|마다|까지|부터|이라|와의|과의|을|를|이|가|은|는|에|께|와|과|도|만|로|의|랑|나|야|죠)?';
/* Plural 들, then a 하다 inflection (간직해요, 간직한, 리뷰하고, 간직했던), then a
   particle. Anything else straight after the word makes another word: a
   compound such as 노트북 or 신호등 is not the banned word. */
/* After the 하다 syllable only verb endings follow (간직해요, 간직하고, 간직했던),
   never a noun syllable: 신호해석 and 메모리할당 are other words (code review,
   2026-11-28). */
const KOREAN_INFLECTION = '(?:들)?(?:(?:하|해|했|한|할|함|합|히)(?:[고는요서며면지던게다니기도여어아었았겠]{0,3}))?';
const KOREAN_BANNED = new RegExp(`(?<![\\p{L}\\p{N}])(?:${KOREAN_BANNED_WORDS.join('|')})${KOREAN_INFLECTION}${KOREAN_PARTICLES}(?![\\p{L}\\p{N}])`, 'gu');
const HANGUL_BASE = 0xac00;
const JONGSEONG_BIEUP = 17;
const hasBieupFinal = (syllable: string | undefined) => {
  const code = syllable?.codePointAt(0);
  return code !== undefined && code >= HANGUL_BASE && code <= 0xd7a3 && (code - HANGUL_BASE) % 28 === JONGSEONG_BIEUP;
};
/** The exact offending tokens: banned words as written, and formal endings. */
export function koreanStyleViolations(text: string): string[] {
  const own = withoutQuotes(text);
  const found = [...own.matchAll(KOREAN_BANNED)].map(match => match[0]);
  for (const sentence of own.split(/[.!?。！？…\n]+/u)) {
    const trimmed = sentence.replace(/[\s"'”’)\]]+$/u, '');
    if (trimmed.endsWith('니다') && hasBieupFinal(trimmed.at(-3))) {
      found.push(trimmed.split(/\s+/u).at(-1)!);
    }
  }
  return [...new Set(found)];
}
export function breaksKoreanStyle(text: string): boolean {
  return koreanStyleViolations(text).length > 0;
}

/** Dashes as punctuation: an em or en dash, or a hyphen standing alone
 * between spaces. Hyphenated words, numeric ranges (8–10) and the person's
 * quoted words are fine. */
export function usesDash(text: string): boolean {
  const own = withoutQuotes(text).replace(/(\d)\s*[–—-]{1,2}\s*(?=\d)/gu, '$1 ');
  return /[—–]|\s-\s|\s--\s?/u.test(own);
}

/* SPECIFIC OR SILENT (insight goal, phase 2): words that carry no particular
   thing. Function words, plus the trait and value vocabulary a horoscope is
   made of. A reading resting only on these names nothing from its saves. */
const ABSTRACT_WORDS = new Set(`a an the and or but nor so yet if then than that this these those there here
of to in on at by for from with without into onto over under about after before between through around
is are was were be been being am do does did done have has had having can could will would shall should may might must
not no yes very more most less least much many some any all every each both either neither other another
own same such just only also even still again ever never always often sometimes really quite rather
it its i me my mine we us our you your yours they them their he him his she her who whom whose what which when where why how
keep keeps kept keeping save saves saved saving find finds found finding look looks looking feel feels felt feeling
want wants wanted seem seems seemed make makes made thing things something anything everything someone anyone everyone
people person life lives time times world day days way ways part parts kind lot
value values valued growth grow growing meaning meaningful purpose connection connections connected balance
journey change changes changing self yourself authentic authenticity deep deeply deeper inner true truth
important matter matters care cares caring drawn searching search seeking seek beauty beautiful simple simplicity
moments moment experiences experience reflective curious curiosity heart open mind new ideas idea`.split(/\s+/).filter(Boolean));

const HANGUL_ABSTRACT = new Set(['당신은', '당신', '자신', '자신의', '자신을', '마음', '마음을', '마음이', '의미', '의미를', '의미가',
  '성장', '성장을', '성장에', '가치', '가치를', '삶', '삶을', '삶의', '사람', '사람들', '사람들과', '사람과', '것', '것을', '것이', '것에',
  '무언가', '무언가를', '진정한', '깊은', '깊이', '연결', '연결을', '균형', '균형을', '변화', '변화를', '찾고', '찾는', '원해요',
  '있어요', '있는', '중요한', '소중한', '좋아해요', '좋아하는', '아름다운', '새로운', '순간', '순간을', '모든', '그리고', '하지만',
  '그런', '이런', '저장한', '저장하는', '계속', '늘', '항상', '더', '잘', '너무', '정말', '조금']);

/* A Hangul word that is an inflected verb or adjective rather than a thing:
   one of the commonest stems (있다, 하다, 되다, 같다, 좋다, 많다, 없다, 싶다 and
   their past forms) followed by an ending. "있었어요" names nothing, and its
   first two syllables would otherwise match any other "있었..." in a save. */
const HANGUL_VERB_STEMS = new Set(['있', '했', '하', '해', '되', '됐', '돼', '같', '좋', '많', '없', '싶', '찾', '봤', '갔', '왔']);
const HANGUL_VERB_ENDING = /(?:었어요|았어요|였어요|어요|아요|해요|세요|어|아|고|는|은|던|게|지|다|요|죠|네|서|면|니|며|지만|는데|은데|을|을까|ㄹ까)$/u;

/* The whole rest of the word must be the ending (있+었어요, 하+고, 했+던): a
   noun that merely starts with one of these syllables (해변에서, 하늘은,
   하와이는) is a thing, not a verb (code review, 2026-11-28). */
const HANGUL_VERB_REST = new RegExp(`^(?:${HANGUL_VERB_ENDING.source.replace(/^\(\?:/, '').replace(/\)\$$/, '')})$`, 'u');
export function hangulVerbForm(word: string): boolean {
  const syllables = [...word];
  return syllables.length >= 2 && HANGUL_VERB_STEMS.has(syllables[0]!) && HANGUL_VERB_REST.test(syllables.slice(1).join(''));
}

export function readingWords(text: string): string[] {
  return (text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(word => /\p{Script=Hangul}/u.test(word) ? !HANGUL_ABSTRACT.has(word) && word.length >= 2 && !hangulVerbForm(word)
      : !ABSTRACT_WORDS.has(word) && (word.length >= 3 || /\p{N}/u.test(word)));
}

/** What a Latin word may add to its stem and still be the same word. */
const LATIN_INFLECTIONS = new Set(['s', 'es', 'ed', 'd', 'ing', 'er', 'ers', 'ies', 'ied', 'ier', 'iest', 'est', 'ly']);

/** Two words share a stem: identical; Hangul words whose first two
 * syllables agree ("제주에서", "제주를"), which absorbs particles; or a Latin
 * pair sharing at least five leading letters that cover most of the shorter
 * word (80%) with only an inflection or a few letters after it
 * ("hospital", "hospitals"; "refasten", "refastening"). "understand" and
 * "underwater" share five letters and are different words; so are
 * "present" and "presentation". */
export function sameStem(left: string, right: string): boolean {
  if (left === right) return true;
  const hangul = /\p{Script=Hangul}/u;
  if (hangul.test(left) && hangul.test(right)) {
    return [...left].slice(0, 2).join('') === [...right].slice(0, 2).join('');
  }
  if (hangul.test(left) || hangul.test(right)) return false;
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  let prefix = 0;
  while (prefix < shorter.length && shorter[prefix] === longer[prefix]) prefix += 1;
  if (prefix < 5 || prefix < shorter.length * 0.8) return false;
  const shortRest = shorter.slice(prefix), longRest = longer.slice(prefix);
  if (!['', 'e', 'y'].includes(shortRest)) return false;
  return LATIN_INFLECTIONS.has(longRest) || longRest.length <= 2;
}

/** The cheap half of "specific or silent": a reading must reuse at least one
 * concrete word or name from the saves it rests on (a place, a person, an
 * object, an act), not only abstractions. The model reviewer's `specific`
 * verdict judges the rest; this only catches the readings that name nothing. */
export function reusesConcreteSourceWord(text: string, sources: readonly string[]): boolean {
  const sourceWords = [...new Set(sources.flatMap(readingWords))];
  // Saves with no concrete word give a reading nothing to name: generic.
  if (!sourceWords.length) return false;
  const words = readingWords(text);
  if (words.some(word => sourceWords.some(source => sameStem(word, source)))) return true;
  // A Korean reading of English saves (or the reverse) cannot repeat their
  // words. Only when the two really are in different scripts, and both have
  // letters, does this check stay silent and leave the judgement to the
  // reviewer's `specific` verdict.
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return false;
  const hangul = (word: string) => /\p{Script=Hangul}/u.test(word);
  const readingHangul = (text.match(/\p{Script=Hangul}/gu)?.length ?? 0) * 2 >= letters;
  const lettered = sourceWords.filter(word => /\p{L}/u.test(word));
  return lettered.length > 0 && !lettered.some(source => hangul(source) === readingHangul);
}

export function readingSourceFingerprint(texts:readonly string[]):string|null {
  const parts = [...new Set(texts.map(normalize).filter(Boolean))].sort();
  return parts.length ? JSON.stringify(parts) : null;
}

/** Saves closer together than this are one sitting: one dinner, one night
 * reading. Twelve hours, the same line the week card draws for a return. */
export const READING_SITTING_GAP_MS = 12 * 60 * 60 * 1000;

/**
 * How many separate sittings the saves behind these signals come from. A
 * reading is about what keeps returning, so two saves from one evening are
 * one occasion, however many patterns they yield (founder, 2026-12-19: "my
 * top of mind was written from just this one inspiration"). Re-saved
 * identical material counts once, as in `distinctReadingOrigins`; a save
 * whose material was not loaded cannot vouch for a time and is left out.
 */
export function readingOccasions(ids: readonly string[], context: TopOfMindQualityContext): number {
  const firstByOriginal = new Map<string, number>();
  for (const id of new Set(ids.flatMap(id => context.signalOrigins.get(id) ?? []))) {
    const fingerprint = readingSourceFingerprint(context.sourceTexts.get(id) ?? []);
    const at = context.materials?.get(id)?.createdAt.getTime();
    if (!fingerprint || at === undefined) continue;
    firstByOriginal.set(fingerprint, Math.min(at, firstByOriginal.get(fingerprint) ?? at));
  }
  return countSittings([...firstByOriginal.values()]);
}

/** Save times, in any order, as a count of sittings `READING_SITTING_GAP_MS` apart. */
export function countSittings(times: readonly number[]): number {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted.filter((at, index) => index === 0 || at - sorted[index - 1]! >= READING_SITTING_GAP_MS).length;
}

export function distinctReadingOrigins(ids: readonly string[], context: TopOfMindQualityContext): number {
  const originals = new Set<string>();
  for (const id of new Set(ids.flatMap(id => context.signalOrigins.get(id) ?? []))) {
    const fingerprint = readingSourceFingerprint(context.sourceTexts.get(id) ?? []);
    // Re-saving identical material does not supply a different inspiration.
    if (fingerprint) originals.add(fingerprint);
  }
  return originals.size;
}

/**
 * Applied to generated and carried machine text. Human-kept words bypass
 * this check at the caller and always remain byte-identical.
 *
 * `style: false` is for text already published: the voice gates added on
 * 2026-11-28 (Korean style, dashes, stock phrases) judge only newly written
 * text, so a standing reading is replaced when a new one passes, never
 * emptied for failing a rule it was written before (code review).
 */
export function readingQualityIssue(entry: {
  body: string; belief?: string | null; prompt?: string | null; citedSignalIds: string[];
}, context: TopOfMindQualityContext, onRejected?: (detail: ReadingQualityRejection) => void,
options: { style?: boolean } = {}): ReadingQualityRejection['reason'] | null {
  const style = options.style !== false;
  const fields = (['body', 'belief', 'prompt'] as const).filter(field => Boolean(entry[field]?.trim()));
  const reject = (reason: ReadingQualityRejection['reason'], failedFields: ReadingQualityRejection['fields'], tokens?: string[]) => {
    onRejected?.({ reason, fields: failedFields, distinctOrigins: distinctReadingOrigins(entry.citedSignalIds, context), ...(tokens?.length ? { tokens } : {}) });
    return reason;
  };
  const wrongLanguage = fields.filter(field => !readingMatchesLocale(entry[field]!, context.locale));
  if (wrongLanguage.length) return reject('language', wrongLanguage);
  if (style && context.locale === 'ko-KR') {
    const stiff = fields.filter(field => breaksKoreanStyle(entry[field]!));
    if (stiff.length) return reject('korean_style', stiff, stiff.flatMap(field => koreanStyleViolations(entry[field]!)));
  }
  if (distinctReadingOrigins(entry.citedSignalIds, context) < 2) return reject('single_source', []);
  const sources = [...context.sourceTexts.values()].flat();
  const copied = fields.filter(field => copiesSource(entry[field]!, sources, { quoteRule: style }));
  if (copied.length) return reject('copied_source', copied);
  if (!style) return null;
  const dashed = fields.filter(field => usesDash(entry[field]!));
  if (dashed.length) return reject('dash', dashed);
  const stock = fields.filter(field => usesStockPhrase(entry[field]!));
  if (stock.length) return reject('stock_phrase', stock, stock.flatMap(field => stockPhrases(entry[field]!)));
  return null;
}

/**
 * What a rejection code means, said to the writer on its one retry. Plain
 * instructions, never the rejected words or any source text: the writer
 * already has both, and these lines are built only from controlled codes.
 */
export function readingFeedback(code: string, locale: SupportedLocale, tokens: readonly string[] = []): string {
  const base = feedbackFor(code, locale);
  // The exact words to change, when a gate knows them (they are the writer's own output).
  return tokens.length ? `${base} Change exactly: ${tokens.map(token => `"${token}"`).join(', ')}.` : base;
}

function feedbackFor(code: string, locale: SupportedLocale): string {
  const language = locale === 'ko-KR' ? 'Korean' : 'English';
  switch (code) {
    case 'no_owned_citations': case 'invalid_citations': case 'foreign_source':
      return 'Cite only signal ids from the supplied list, and only signals whose saves really carry the entry.';
    case 'unresolved_conflict': return 'A contested signal may appear only in a tension that cites both of its sides.';
    case 'human_choice': return 'Do not repeat wording the person dismissed or already kept.';
    case 'refused_line': return 'This says again, in other words, a line the person said no to. Write about something else these saves show, with different details; never a paraphrase of a refused line.';
    case 'already_said': return 'This is, word for word, a line already said to this person lately. Say something these saves show that has not been said, with different details.';
    case 'language': return `Write every body, belief and prompt in natural ${language}.`;
    case 'single_source': return 'Connect at least two different saves in each entry; signals from one save count as one.';
    case 'copied_source': return 'Do not copy a sentence from a save. Use your own words, with at most one quote of eight words or fewer.';
    case 'dash': return 'Use no dashes as punctuation; use a period or a comma.';
    case 'korean_style': return `End no Korean sentence in 니다 (write 돼요, 옮겨가요, 있어요), and never use these words: ${KOREAN_BANNED_WORDS.join(', ')}.`;
    case 'stock_phrase': return 'Drop the stock phrases ("These saves suggest", "taking shape", "is moving from X to Y"). Say the particular thing plainly, and open differently.';
    case 'grounding': return 'Remove every event, person, action, habit or quote the saves do not show. Interpretation may stay.';
    case 'synthesis': return 'Name what two or more saves share instead of restating one of them.';
    case 'generic': return 'It would be true of almost anyone. Name the particular thing, act, place or phrase these saves share.';
    case 'collision_detail': return 'The lead must be written from the two chosen saves only and carry one concrete word or short phrase from EACH of them, in that save\'s own words (a name, an object, a place, a number). A different one for each save.';
    case 'lead_saves': return 'leadSaveIds must name two or three of the saves you were given, copied exactly, each standing behind a listed signal that is not contested. Write the lead from those saves.';
    case 'empty': return 'Return at least the lead entry: the sharpest specific shape across these saves.';
    default: return 'Rewrite the lead so it passes every rule in the instruction.';
  }
}

/** The concrete-word pre-check for one entry, against the saves it cites.
 * NOT YET IN `readingQualityIssue`: wiring it there rejects the placeholder
 * bodies ("An actual new reading") that 26 orchestration tests publish, so it
 * waits for those fixtures to be given real words. Until then the fixture
 * suite (`top-of-mind-specificity.test.ts`) is its only caller. */
export function readingSpecificityIssue(entry: {
  body: string; belief?: string | null; prompt?: string | null; citedSignalIds: string[];
}, context: TopOfMindQualityContext): 'generic' | null {
  const text = [entry.body, entry.belief, entry.prompt].filter(field => Boolean(field?.trim())).join('\n');
  const cited = [...new Set(entry.citedSignalIds.flatMap(id => context.signalOrigins.get(id) ?? []))]
    .flatMap(id => context.sourceTexts.get(id) ?? []);
  return reusesConcreteSourceWord(text, cited) ? null : 'generic';
}

type ReviewEntry = TopOfMindReviewInput['entries'][number] & { citedSignalIds: string[] };

/** One bounded review for new and carried machine entries together. Original
 * IDs come from current evidence, never from a model-provided citation. */
export async function reviewReadingEntries(
  entries: Array<Omit<ReviewEntry, 'inspirationIds'>>,
  context: TopOfMindQualityContext,
  provider: Pick<ModelProvider, 'reviewTopOfMind'>,
  onRejected?: (index: number, reasons: string[], problem?: string | null) => void,
  comparison?: { proposedCount: number; onCompared: (meaningfullyChanged: boolean) => void },
): Promise<Set<number>> {
  if (comparison && (!Number.isInteger(comparison.proposedCount) || comparison.proposedCount < 1 ||
    comparison.proposedCount > 7 || entries.length - comparison.proposedCount < 1 ||
    entries.length - comparison.proposedCount > 7 || entries.some(entry => !entry.type))) {
    throw new Error('Invalid top of mind comparison input');
  }
  if (!entries.length) return new Set();
  if (entries.length > 14) throw new Error('Top of mind review exceeds entry limit');
  const originals = new Map<string, TopOfMindReviewInput['inspirations'][number]>();
  const input: TopOfMindReviewInput = {
    preferredLocale: context.locale,
    ...(comparison ? { comparison: { proposedCount: comparison.proposedCount } } : {}),
    entries: entries.map(entry => {
      const seen = new Set<string>();
      const inspirationIds: string[] = [];
      const groups = [...new Set(entry.citedSignalIds)].map(id => context.signalOrigins.get(id) ?? []);
      // Give each cited signal a turn before spending the bounded review
      // window on additional witnesses of one signal. Fingerprints still
      // prevent repeated saves from crowding out distinct original material.
      for (let offset = 0; inspirationIds.length < 4 && groups.some(group => offset < group.length); offset++) {
        for (const group of groups) {
          const id = group[offset];
          if (!id) continue;
          const fingerprint = readingSourceFingerprint(context.sourceTexts.get(id) ?? []);
          if (!fingerprint || seen.has(fingerprint)) continue;
          seen.add(fingerprint); inspirationIds.push(id);
          if (inspirationIds.length === 4) break;
        }
      }
      for (const id of inspirationIds) {
        const material = context.materials?.get(id);
        if (material) {
          const full = renderSaveMaterial(material, Number.MAX_SAFE_INTEGER);
          const text = renderSaveMaterial(material, REVIEW_SOURCE_CHARS);
          originals.set(id, { id, text, truncated: full.length > text.length });
          continue;
        }
        const text = context.sourceTexts.get(id)!.join('\n\n');
        originals.set(id, { id, text: text.slice(0, REVIEW_SOURCE_CHARS), truncated: text.length > REVIEW_SOURCE_CHARS });
      }
      return { type: entry.type, body: entry.body, belief: entry.belief, prompt: entry.prompt, inspirationIds };
    }),
    inspirations: [],
  };
  input.inspirations = [...originals.values()];
  const result = await provider.reviewTopOfMind(input);
  const approved = new Set<number>();
  const seen = new Set<number>();
  const coverage = new Map<number, number[]>();
  const leadingCoverage = new Map<number, boolean>();
  const leadingTargets = new Map<number, number>();
  for (const verdict of result.entries) {
    const entry = input.entries[verdict.index];
    if (!Number.isInteger(verdict.index) || !entry || seen.has(verdict.index)) {
      throw new Error('Invalid top of mind review verdict');
    }
    seen.add(verdict.index);
    if (comparison) {
      const matches = verdict.coveredByIndices;
      if (typeof verdict.coveredByLeadingEntry !== 'boolean' || !Array.isArray(matches) || new Set(matches).size !== matches.length ||
        matches.some(index => !Number.isInteger(index) || index < 0 || index >= entries.length ||
          (index < comparison.proposedCount) === (verdict.index < comparison.proposedCount))) {
        throw new Error('Missing or invalid top of mind comparison verdict');
      }
      coverage.set(verdict.index, matches);
      leadingCoverage.set(verdict.index, verdict.coveredByLeadingEntry);
      if (verdict.coveredByLeadingEntry) {
        const target = verdict.leadingEntryIndex;
        if (!Number.isInteger(target) || target! < 0 || target! >= entries.length ||
          (target! < comparison.proposedCount) === (verdict.index < comparison.proposedCount)) {
          throw new Error('Invalid leading comparison target');
        }
        leadingTargets.set(verdict.index, target!);
      }
    }
    // A positive verdict needs actual, distinct cited originals. Invented or
    // unrelated source IDs cannot turn an unsupported conclusion into a pass.
    const ids = verdict.supportingInspirationIds;
    const supporting = new Map([['review', ids]]);
    const reasons = [
      ...(!verdict.languageMatches ? ['language'] : []),
      ...(!verdict.grounded ? ['grounding'] : []),
      ...(!verdict.synthesized ? ['synthesis'] : []),
      /* SPECIFIC OR SILENT (insight goal, phase 2): a line true of anyone
         is a horoscope, and publishing it costs the reading its trust. */
      ...(verdict.specific === false ? ['generic'] : []),
      ...(!ids.every(id => entry.inspirationIds.includes(id)) ? ['foreign_source'] : []),
      ...(distinctReadingOrigins(['review'], { ...context, signalOrigins: supporting }) < 2 ? ['single_source'] : []),
    ];
    if (!reasons.length) approved.add(verdict.index);
    else if (verdict.problem) onRejected?.(verdict.index, reasons, verdict.problem);
    else onRejected?.(verdict.index, reasons);
  }
  if (seen.size !== entries.length) throw new Error('Incomplete top of mind review');
  if (comparison) {
    const proposed = entries.map((_, index) => index).filter(index => index < comparison.proposedCount && approved.has(index));
    const current = entries.map((_, index) => index).filter(index => index >= comparison.proposedCount && approved.has(index));
    if (!proposed.length && !current.length) throw new Error('No approved reading entries for comparison');
    const sameWords = (left: number, right: number) => entries[left]!.body === entries[right]!.body &&
      (entries[left]!.belief ?? null) === (entries[right]!.belief ?? null) &&
      (entries[left]!.prompt ?? null) === (entries[right]!.prompt ?? null);
    const proofs = new Map([...proposed, ...current].map(index => {
      // Exact wording establishes equivalence. Citation order and a display
      // label alone cannot manufacture a new meaning.
      const opposite = index < comparison.proposedCount ? current : proposed;
      const exact = opposite.find(other => sameWords(index, other));
      const proof = coverage.get(index)!;
      if (proof.some(other => !approved.has(other))) throw new Error('Invalid comparison uses rejected content');
      // This is an independent single-entry proof, not a trimmed multi-row
      // proof. Redundant rows in whole-reading coverage cannot change focus.
      const target = leadingTargets.get(index);
      if (leadingCoverage.get(index) && !approved.has(target!)) throw new Error('Invalid comparison uses rejected leading content');
      const leading = leadingCoverage.get(index) ? [target!] : proof;
      return [index, exact === undefined ? leading : [exact]] as const;
    }));
    const sameContent = [...proofs.values()].every(proof => proof.length > 0);
    // Whole-reading coverage may choose an exact duplicate anywhere. Focus
    // compares the actual leading pair, independently of that witness choice.
    const firstProposed = proposed[0], firstCurrent = current[0];
    const sameFocus = firstProposed !== undefined && firstCurrent !== undefined &&
      (sameWords(firstProposed, firstCurrent) ||
        leadingCoverage.get(firstProposed) === true && leadingTargets.get(firstProposed) === firstCurrent &&
        leadingCoverage.get(firstCurrent) === true && leadingTargets.get(firstCurrent) === firstProposed);
    comparison.onCompared(!(sameContent && sameFocus));
  }
  return approved;
}
