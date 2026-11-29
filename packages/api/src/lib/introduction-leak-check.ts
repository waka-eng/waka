/**
 * ═══ THE LEAK CHECK: A SHARED LINE MAY CARRY NOTHING OF EITHER PERSON ═══
 *
 * Founder, 2026-11-29: "I never want the raw things from my inspirations or
 * even raw top of minds and principles to be shared with that person."
 *
 * The line is a fixed frame ("You're both drawn to …") around one of WAKA's
 * own theme phrases (`introduction-themes.ts`). The frame says nothing about
 * anyone, so it is never compared; what IS compared is everything else in
 * the line: the theme's words and any word a writer added. Before a line is
 * stored, those words are checked against BOTH people's raw material (their
 * saves and what was read from them, signals and principles past and
 * present, readings, answers, chats, corrections, their names) and the line
 * is refused when they share
 *
 *   ngram   three content words in a row, or seven Hangul letters in a row
 *           (particles taken off first, so 습관을 and 습관 are one word);
 *   name    a word the material writes as a name or a place (capitalised
 *           mid sentence, outside Title Case titles and stored JSON), a part
 *           of either person's name (a Korean name split into family and
 *           given name and every two syllable piece of it), or a name of
 *           the line's own;
 *   rare    a word the material uses that is neither the theme's own words
 *           nor an everyday word; in Korean, any word of two syllables or
 *           more the material uses, particles taken off first;
 *   number  any digit anywhere in the line, or a number word the material uses;
 *   quote   any quotation mark in the line, or any span the material quotes.
 *
 * Deterministic and pure: no model, no randomness, the same verdict for the
 * same inputs, so it is tested case by case, including that WAKA's lines
 * survive ordinary material. A refusal means light only.
 */
import { catalogVocabulary, introductionTheme, LINE_FRAMES } from "./introduction-themes.js";

export type LeakReason = "ngram" | "name" | "rare" | "number" | "quote";
export type LeakVerdict = { ok: true } | { ok: false; reason: LeakReason };

export interface RawMaterial {
  /** Everything either person wrote or was told about themselves. */
  texts: readonly string[];
  /** Their names (profile names, public handles, the local part of an email). */
  names: readonly string[];
  /** Stored structure (JSON, link titles, headings): compared like `texts`,
      but never read for names, since its capitals are not a person's. */
  structured?: readonly string[];
}

const QUOTES = /["“”„‟«»‹›「」『』〝〞＂]/u;
/* A single quote counts as a quote when it is not an apostrophe inside a
   word ("you're" is a word; 'this' is a quote). */
const SINGLE_QUOTE = /(^|[^\p{L}\p{N}])['‘’‚‛]|['‘’‚‛](?![\p{L}\p{N}])/u;

/* Everyday words: function words and the commonest verbs, nouns and
   adjectives. Sharing one of these with somebody's material says nothing. */
const COMMON = new Set(("a about above after again all also always am an and any are around as at away back be because been before being " +
  "between both but by can come could day days did do does doing done down each even every few find for from get give go going good " +
  "had has have he her here him his how i if in into is it its just keep know last life like little live look lot made make many may me " +
  "more most much my never new next no not now of off often old on once one only or other our out over own people place put rather really " +
  "right same see she should so some something still such take than that the their them then there these they thing things think this " +
  "those through time to too two under up us use very want was way we well were what when where which while who why will with without " +
  "work world would year years yet you your you're yours yourself").split(" "));

const NUMBER_WORDS = new Set(("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen " +
  "eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion first second third fourth fifth " +
  "half dozen 하나 둘 셋 넷 다섯 여섯 일곱 여덟 아홉 열 스물 서른 마흔 쉰 백 천 만 첫째 둘째 셋째").split(" "));

/* Korean particles and the commonest endings, longest first: taken off a
   word's end so the same word with a different particle is one word. */
const KO_PARTICLES = ["에서는", "으로는", "에게서", "이라는", "에서", "으로", "에게", "한테", "까지", "부터", "처럼", "보다", "하고", "이랑", "라는",
  "이나", "은", "는", "이", "가", "을", "를", "에", "의", "도", "로", "와", "과", "만", "랑", "나"];

const normalize = (text: string) => text.normalize("NFKC").replace(/[‘’ʼ‛]/gu, "'");
const hasHangul = (word: string) => /\p{Script=Hangul}/u.test(word);
function koBase(word: string): string {
  if (!hasHangul(word)) return word;
  for (const particle of KO_PARTICLES) {
    if (word.endsWith(particle) && word.length - particle.length >= 1) return word.slice(0, -particle.length);
  }
  return word;
}
const tokensOf = (text: string): string[] =>
  (normalize(text).toLowerCase().match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) ?? []).map(koBase);
const hangulOf = (tokens: readonly string[]) => tokens.filter(hasHangul).join("");

/** A light stem, so "rituals" and "ritual" are one word to the rare check. */
function stem(word: string): string {
  if (hasHangul(word)) return word;
  let w = word.replace(/'s$/u, "");
  if (w.length > 4 && w.endsWith("ies")) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && /(ss|sh|ch|x|z)es$/u.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/u.test(w)) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  return w;
}

/** Runs of three words, only where all three are content words: "and the
    people" says nothing; "small daily rituals" is a phrase. */
const contentGrams = (tokens: readonly string[]) => {
  const out: string[] = [];
  for (let i = 0; i + 3 <= tokens.length; i += 1) {
    const run = tokens.slice(i, i + 3);
    if (run.every((token) => !COMMON.has(token))) out.push(run.join(" "));
  }
  return out;
};
const HANGUL_RUN = 7;
const charGrams = (run: string, n: number) => {
  const out: string[] = [];
  for (let i = 0; i + n <= run.length; i += 1) out.push(run.slice(i, i + n));
  return out;
};

/** Words written as names or places: capitalised, and not where a sentence
 * begins. A Title Case run (a heading, a link title: most of its words
 * capitalised) names nothing, and an everyday word is never a name. */
function namedWords(text: string): string[] {
  const out: string[] = [];
  for (const sentence of normalize(text).split(/[.!?…\n:|]+/u)) {
    const words = sentence.match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) ?? [];
    /* A title: three words or more, most of those after the first capitalised ("I" aside). */
    const rest = words.slice(1).filter((word) => /^\p{Script=Latin}/u.test(word) && word !== "I" && !/^I'/u.test(word));
    const capitals = rest.filter((word) => /^\p{Lu}/u.test(word)).length;
    if (words.length >= 3 && rest.length && capitals / rest.length >= 0.6) continue;
    words.forEach((word, index) => {
      if (index > 0 && /^\p{Lu}/u.test(word) && word !== "I" && !/^I'/u.test(word) && !COMMON.has(word.toLowerCase())) out.push(word.toLowerCase());
    });
  }
  return out;
}

/* Names are read RAW: never particle stripped, since 하은, 지은 and 유나 end in
   what would otherwise look like a particle. */
const rawTokensOf = (text: string): string[] => normalize(text).toLowerCase().match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) ?? [];

/**
 * The parts of a name nothing WAKA writes may carry: the whole name, each
 * word of it (a Latin name's tokens; an email name or handle split at dots,
 * dashes AND letter/digit boundaries, so nature92 gives nature), and for a
 * Korean name every two syllable piece, which covers the given name after a
 * one syllable family name (김지수 is called 지수) and a two syllable family
 * name (남궁).
 */
export function namePartsOf(names: readonly string[]): string[] {
  const parts = new Set<string>();
  for (const name of names) {
    const words = rawTokensOf(name);
    const whole = words.join("");
    if (whole.length >= 2) parts.add(whole);
    for (const word of words) {
      if (word.length >= 2) parts.add(word);
      for (const piece of word.match(/\p{L}+|\p{N}+/gu) ?? []) if (piece.length >= 2) parts.add(piece);
      if (!hasHangul(word)) continue;
      const syllables = [...word];
      for (let i = 0; i + 2 <= syllables.length; i += 1) parts.add(syllables.slice(i, i + 2).join(""));
    }
  }
  return [...parts];
}

/* Latin name parts shorter than this match a theme word only whole, or as
   the word's simple stem: Han, Son, Tim, Art and Dom never block change,
   seasons, time, start or freedom, while Cook, Read, Book, Hand, Rose, Hope,
   Make and Run block cooking, reading, books, hands, roses, hopes, making
   and running. */
const CONTAINED_PART_MIN = 5;
/** The simple stem the short name rule compares: -ing, -ed, -es, -er or -s off. */
export function nameStem(word: string): string {
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && /(ed|es|er)$/u.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s")) return word.slice(0, -1);
  return word;
}

/**
 * Whether a short Latin name part is a theme word's simple stem. A part that
 * ends in a silent e is compared without it, against the stem with or
 * without its own e (Rose/roses, Hope/hopes, Make/making); a part without
 * one is compared against the stem and the stem with a doubled final
 * consonant undone (Run/running). A part without an e is never compared to a
 * stem that lost one, so Tim never blocks time or times.
 */
export function shortPartIsStem(part: string, word: string): boolean {
  if (part.endsWith("e")) {
    const stem = nameStem(word);
    const bare = part.slice(0, -1);
    return bare === stem || bare === stem.replace(/e$/u, "");
  }
  /* A part without an e is compared only with stems from -ing, -ed, -er or
     -s, never the -es strip, so Tim never blocks times. */
  const stem = word.length > 5 && word.endsWith("ing") ? word.slice(0, -3)
    : word.length > 4 && /(ed|er)$/u.test(word) ? word.slice(0, -2)
      : word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;
  return part === stem || part === stem.replace(/([b-df-hj-np-tv-z])\1$/u, "$1");
}
/* A theme word this long is looked for INSIDE a name part (naturelover
   holds nature). Everyday words are never looked for. */
const CONTAINING_WORD_MIN = 4;

/**
 * THE STRUCTURAL NAME GUARD, run at the match on the theme itself: true when
 * any word of the theme, in either language (as written and with particles
 * off), equals a part of either person's name, contains a long enough part,
 * or is itself contained in a part. Such a theme is never named for them
 * (김자연 never reads 자연과 계절; 김하루 never reads 하루를 보내는 방식의 자유;
 * nature92@ and naturelover@ never read nature and the seasons).
 */
export function themeTouchesName(themeKey: string, nameParts: readonly string[]): boolean {
  const theme = introductionTheme(themeKey);
  if (!theme) return true;
  const words = new Set([...rawTokensOf(theme.en), ...rawTokensOf(theme.ko), ...tokensOf(theme.en), ...tokensOf(theme.ko)]);
  for (const word of words) {
    const hangulWord = hasHangul(word);
    for (const part of nameParts) {
      if (word === part) return true;
      const hangulPart = hasHangul(part);
      /* a short Latin part, the theme word's stem */
      if (!hangulPart && !hangulWord && part.length >= 3 && part.length < CONTAINED_PART_MIN && shortPartIsStem(part, word)) return true;
      /* the theme word holds the name part */
      if (hangulPart ? [...part].length >= 2 : part.length >= CONTAINED_PART_MIN) {
        if (word.includes(part)) return true;
      }
      /* the name part holds the theme word */
      const long = hangulWord ? [...word].length >= 2 : word.length >= CONTAINING_WORD_MIN && !COMMON.has(word);
      if (long && part.includes(word)) return true;
    }
  }
  return false;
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

const FRAME = new Set(Object.values(LINE_FRAMES).flatMap(tokensOf));
const VOCABULARY = new Set([...catalogVocabulary()].map(koBase));

/**
 * Everything one person's material can be compared against, built once and
 * reused for every line tried in a pass.
 */
export interface MaterialIndex {
  tokens: Set<string>;
  stems: Set<string>;
  grams: Set<string>;
  hangulGrams: Set<string>;
  named: Set<string>;
  nameTokens: Set<string>;
  hangulNames: string[];
  quoted: string[][];
}

export function indexMaterial(material: RawMaterial): MaterialIndex {
  const index: MaterialIndex = { tokens: new Set(), stems: new Set(), grams: new Set(), hangulGrams: new Set(), named: new Set(),
    nameTokens: new Set(), hangulNames: [], quoted: [] };
  /* Prose (and names) is read for names; stored structure never is. Two
     lists, never a membership test on values. */
  const read = (text: string, prose: boolean) => {
    if (typeof text !== "string" || !text) return;
    const tokens = tokensOf(text);
    for (const token of tokens) { index.tokens.add(token); index.stems.add(stem(token)); }
    for (const gram of contentGrams(tokens)) index.grams.add(gram);
    for (const gram of charGrams(hangulOf(tokens), HANGUL_RUN)) index.hangulGrams.add(gram);
    if (prose) for (const word of namedWords(text)) index.named.add(word);
    for (const span of quotedSpans(text)) {
      const spanTokens = tokensOf(span);
      if (spanTokens.some((token) => !COMMON.has(token))) index.quoted.push(spanTokens);
    }
  };
  for (const text of material.texts) read(text, true);
  for (const text of material.names) read(text, true);
  for (const text of material.structured ?? []) read(text, false);
  for (const part of namePartsOf(material.names)) index.nameTokens.add(part);
  for (const name of material.names) {
    const run = rawTokensOf(name).filter(hasHangul).join("");
    if (run.length >= 2) index.hangulNames.push(run);
  }
  return index;
}

const themeWordsOf = (themeKey: string): Set<string> | null => {
  const theme = introductionTheme(themeKey);
  return theme ? new Set([...tokensOf(theme.en), ...tokensOf(theme.ko)]) : null;
};

/**
 * The verdict on a theme's line: the theme's own words are its words, and
 * nothing else in the line is.
 */
export function checkThemeLine(themeKey: string, line: string, ...materials: Array<RawMaterial | MaterialIndex>): LeakVerdict {
  return check(line, materials, themeWordsOf(themeKey) ?? new Set());
}

/**
 * The verdict on one line against one or more people's material. `ok: false`
 * names the first rule it broke, in the order above. Without a theme, every
 * catalog word counts as WAKA's.
 */
export function checkIntroductionLine(line: string, ...materials: Array<RawMaterial | MaterialIndex>): LeakVerdict {
  return check(line, materials, VOCABULARY);
}

function check(line: string, materials: Array<RawMaterial | MaterialIndex>, own: ReadonlySet<string>): LeakVerdict {
  /* Anywhere in the line, frame included: no digit and no quotation mark. */
  if (/\p{N}/u.test(normalize(line))) return { ok: false, reason: "number" };
  if (QUOTES.test(line) || SINGLE_QUOTE.test(normalize(line))) return { ok: false, reason: "quote" };
  /* A name of the line's own, wherever it stands. */
  if (namedWords(line).some((word) => word !== "waka")) return { ok: false, reason: "name" };

  /* What is compared: the line without WAKA's frame. */
  const compared = tokensOf(line).filter((token) => !FRAME.has(token));
  const comparedHangul = hangulOf(compared);
  for (const given of materials) {
    const m = "tokens" in given ? given : indexMaterial(given);
    for (const span of m.quoted) if (containsRun(compared, span)) return { ok: false, reason: "quote" };
    for (const gram of contentGrams(compared)) if (m.grams.has(gram)) return { ok: false, reason: "ngram" };
    for (const gram of charGrams(comparedHangul, HANGUL_RUN)) if (m.hangulGrams.has(gram)) return { ok: false, reason: "ngram" };
    for (const token of compared) {
      if (own.has(token) || COMMON.has(token)) continue;
      if (m.named.has(token) || m.nameTokens.has(token)) return { ok: false, reason: "name" };
      if (hasHangul(token)) for (const part of m.nameTokens) if (hasHangul(part) && token.startsWith(part)) return { ok: false, reason: "name" };
    }
    for (const run of m.hangulNames) if (comparedHangul.includes(run)) return { ok: false, reason: "name" };
    for (const token of compared) if (NUMBER_WORDS.has(token) && m.tokens.has(token)) return { ok: false, reason: "number" };
    for (const token of compared) {
      if (own.has(token) || COMMON.has(token)) continue;
      /* Korean: any word of two syllables or more; elsewhere three letters. */
      if (token.length < (hasHangul(token) ? 2 : 3)) continue;
      if (m.tokens.has(token) || m.stems.has(stem(token))) return { ok: false, reason: "rare" };
      /* A Korean word holding one of the material's (제주도 holds 제주). */
      if (hasHangul(token)) {
        const syllables = [...token];
        for (let i = 0; i + 2 <= syllables.length; i += 1) if (m.tokens.has(syllables.slice(i, i + 2).join(""))) return { ok: false, reason: "rare" };
      }
    }
  }
  return { ok: true };
}
