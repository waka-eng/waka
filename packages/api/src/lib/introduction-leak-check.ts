/**
 * ═══ THE LEAK CHECK: A SHARED LINE MAY CARRY NOTHING OF EITHER PERSON ═══
 *
 * Founder, 2026-11-29: "I never want the raw things from my inspirations or
 * even raw top of minds and principles to be shared with that person."
 *
 * The line is written from WAKA's own theme phrases (`introduction-themes.ts`),
 * so it should never echo anyone. This check is what makes "should" a fact:
 * before a line is stored it is compared with BOTH people's raw material
 * (their saves and what was read from them, their signals, readings,
 * principles, answers, and their names) and refused when it shares
 *
 *   ngram   any run of three words, or six Hangul letters, with the material;
 *   name    a word written as a name or a place in the material (capitalised
 *           mid sentence), a word of either person's name, or a name of its
 *           own (a capitalised word mid sentence in the line);
 *   rare    any word the material uses that is not WAKA's own vocabulary or
 *           an everyday word;
 *   number  any digit at all, or a number word the material uses;
 *   quote   any quotation mark, or any span the material quotes.
 *
 * Deterministic and pure: no model, no randomness, the same verdict for the
 * same inputs, so it is tested case by case. A refusal never weakens the
 * introduction's privacy; it only means the two people see light alone.
 */
import { catalogVocabulary } from "./introduction-themes.js";

export type LeakReason = "ngram" | "name" | "rare" | "number" | "quote";
export type LeakVerdict = { ok: true } | { ok: false; reason: LeakReason };

export interface RawMaterial {
  /** Everything either person wrote or was told about themselves. */
  texts: readonly string[];
  /** Their names (profile names, the local part of an email). */
  names: readonly string[];
}

const QUOTES = /["“”„‟«»‹›「」『』〝〞＂]/u;
/* A single quote counts as a quote when it is not an apostrophe inside a
   word ("you're" is a word; 'this' is a quote). */
const SINGLE_QUOTE = /(^|[^\p{L}\p{N}])['‘’‚‛]|['‘’‚‛](?![\p{L}\p{N}])/u;

/* Everyday words: function words and the commonest verbs, nouns and
   adjectives. Sharing one of these with somebody's material says nothing. */
const COMMON = new Set(("a about above after again all also always am an and any are around as at away back be because been before being " +
  "between both but by can come could day days did do does doing done down drawn each even every few find for from get give go going good " +
  "had has have he her here him his how i if in into is it its just keep know last life like little live look lot made make many may me " +
  "more most much my never new next no not now of off often old on once one only or other our out over own people place put rather really " +
  "right same see she should so some something still such take than that the their them then there these they thing things think this " +
  "those through time to too two under up us use very want was way we well were what when where which while who why will with without " +
  "work world would year years yet you your you're yours yourself both drawn").split(" "));

const NUMBER_WORDS = new Set(("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen " +
  "eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion first second third fourth fifth " +
  "half dozen 하나 둘 셋 넷 다섯 여섯 일곱 여덟 아홉 열 스물 서른 마흔 쉰 백 천 만 첫째 둘째 셋째").split(" "));

const normalize = (text: string) => text.normalize("NFKC").replace(/[‘’ʼ‛]/gu, "'");
const tokensOf = (text: string): string[] => normalize(text).toLowerCase().match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) ?? [];
const hangulRun = (text: string) => normalize(text).replace(/[^\p{Script=Hangul}]/gu, "");

/** A light stem, so "rituals" and "ritual" are one word to the rare check. */
function stem(word: string): string {
  if (/\p{Script=Hangul}/u.test(word)) return word;
  let w = word.replace(/'s$/u, "");
  if (w.length > 4 && w.endsWith("ies")) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && /(ss|sh|ch|x|z)es$/u.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/u.test(w)) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  return w;
}

const grams = (tokens: readonly string[], n: number) => {
  const out: string[] = [];
  for (let i = 0; i + n <= tokens.length; i += 1) out.push(tokens.slice(i, i + n).join(" "));
  return out;
};
const charGrams = (run: string, n: number) => {
  const out: string[] = [];
  for (let i = 0; i + n <= run.length; i += 1) out.push(run.slice(i, i + n));
  return out;
};

/** Words written as names or places: capitalised, and not where a sentence begins. */
function namedWords(text: string): string[] {
  const out: string[] = [];
  for (const sentence of normalize(text).split(/[.!?…\n]+/u)) {
    const words = sentence.match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) ?? [];
    words.forEach((word, index) => {
      if (index > 0 && /^\p{Lu}/u.test(word) && word !== "I" && !/^I'/u.test(word)) out.push(word.toLowerCase());
    });
  }
  return out;
}

/** Spans the material puts in quotation marks. */
function quotedSpans(text: string): string[] {
  const spans: string[] = [];
  const quoted = /["“„«「『〝＂]([^"“”„«»「」『』〝〞＂]{1,200})["”»」』〞＂]|(?:^|[^\p{L}\p{N}])['‘]([^'‘’\n]{1,200})['’](?![\p{L}\p{N}])/gu;
  for (const match of normalize(text).matchAll(quoted)) {
    const span = (match[1] ?? match[2] ?? "").trim();
    if (span) spans.push(span);
  }
  return spans;
}

const containsRun = (haystack: readonly string[], needle: readonly string[]) => {
  if (!needle.length || needle.length > haystack.length) return false;
  outer: for (let i = 0; i + needle.length <= haystack.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) if (haystack[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
};

/**
 * The verdict on one line. `ok: false` names the first rule it broke, in the
 * order above. The material is read in full and kept only for this call.
 */
export function checkIntroductionLine(line: string, material: RawMaterial): LeakVerdict {
  const lineTokens = tokensOf(line);
  const texts = [...material.texts, ...material.names].filter((text) => typeof text === "string" && text.length > 0);

  /* number: a digit anywhere in the line is refused outright. */
  if (/\p{N}/u.test(normalize(line))) return { ok: false, reason: "number" };

  /* quote: a quotation mark anywhere in the line is refused outright. */
  if (QUOTES.test(line) || SINGLE_QUOTE.test(normalize(line))) return { ok: false, reason: "quote" };

  const rawTokens = new Set<string>();
  const rawStems = new Set<string>();
  const rawTrigrams = new Set<string>();
  const rawHangulGrams = new Set<string>();
  const named = new Set<string>();
  for (const text of texts) {
    const tokens = tokensOf(text);
    for (const token of tokens) { rawTokens.add(token); rawStems.add(stem(token)); }
    for (const gram of grams(tokens, 3)) rawTrigrams.add(gram);
    for (const gram of charGrams(hangulRun(text), 6)) rawHangulGrams.add(gram);
    for (const word of namedWords(text)) named.add(word);
  }

  /* quote: a span the material quotes, found in the line. */
  for (const text of texts) {
    for (const span of quotedSpans(text)) {
      const spanTokens = tokensOf(span);
      if (spanTokens.some((token) => !COMMON.has(token)) && containsRun(lineTokens, spanTokens)) return { ok: false, reason: "quote" };
    }
  }

  /* ngram: three words in a row, or six Hangul letters in a row. */
  for (const gram of grams(lineTokens, 3)) if (rawTrigrams.has(gram)) return { ok: false, reason: "ngram" };
  for (const gram of charGrams(hangulRun(line), 6)) if (rawHangulGrams.has(gram)) return { ok: false, reason: "ngram" };

  /* name: a name of the line's own, a word the material writes as a name,
     or any word of either person's name (Korean names whole, as written). */
  if (namedWords(line).some((word) => word !== "waka")) return { ok: false, reason: "name" };
  const nameTokens = new Set(material.names.flatMap(tokensOf).filter((token) => token.length >= 2));
  for (const token of lineTokens) if (named.has(token) || nameTokens.has(token)) return { ok: false, reason: "name" };
  const lineHangul = hangulRun(line);
  for (const name of material.names) {
    const run = hangulRun(name);
    if (run.length >= 2 && lineHangul.includes(run)) return { ok: false, reason: "name" };
  }

  /* number: a number word the material uses. */
  for (const token of lineTokens) if (NUMBER_WORDS.has(token) && rawTokens.has(token)) return { ok: false, reason: "number" };

  /* rare: a word of the material's that is neither WAKA's nor everyday. */
  const vocabulary = catalogVocabulary();
  for (const token of lineTokens) {
    if (COMMON.has(token) || vocabulary.has(token) || token.length < 3) continue;
    if (rawTokens.has(token) || rawStems.has(stem(token))) return { ok: false, reason: "rare" };
  }
  return { ok: true };
}
