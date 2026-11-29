/**
 * ═══ WHAT A REACTION MAY SAY (founder, 2026-11-28) ══════════════════════
 *
 * The prompt asks; this decides. Every rule is a cheap check in code, so a
 * line that slips past the model's instructions still never reaches the
 * bubble. Failing a rule means the bubble keeps "Saved": there is no
 * fallback line, because a template is exactly the generic answer the
 * founder rejected.
 *
 *   - Shape: one short line (110 characters in English, 80 in Korean), no
 *     dashes as punctuation, no ids, no product words the copy rules forbid.
 *   - Grounded connections: `connectsTo` may name only the person's recent
 *     saves that were offered. One unknown id and the whole line is refused.
 *   - Counts and months are computed, not trusted: "the third" must equal
 *     this save plus the saves it cites. A month is never said: no profile
 *     carries a time zone, so "since October" cannot be checked against the
 *     person's own calendar (a save near midnight UTC is in another month
 *     for them). A sentence whose count is wrong, or that names a month the
 *     save itself does not, is DROPPED (the rest of the line may stand); "another" or "again" with
 *     nothing cited is dropped the same way.
 *   - Its own nouns: the line must reuse at least one word from the save.
 *   - Its language: a Korean save gets a Korean line, an English one English.
 */

export interface SaveReactionGateContext {
  /** The save's own words and what was read off it (`saveGround`). */
  ground: string;
  /** The person's own words only (caption, answers), for the language
      check; defaults to `ground`. Empty: the preferred language decides. */
  voice?: string;
  preferredLocale?: 'en-US' | 'ko-KR';
  /** The recent saves offered to the model, with the day each was saved. */
  recent: Array<{ id: string; savedOn: string }>;
}
export interface GatedSaveReaction { line: string; connectsTo: string[] }

export const SAVE_REACTION_MAX_EN = 110;
export const SAVE_REACTION_MAX_KO = 80;

const HANGUL = /[가-힣]/gu;
const LATIN = /[A-Za-z]/g;
const hangulShare = (text: string) => {
  const ko = text.match(HANGUL)?.length ?? 0, en = text.match(LATIN)?.length ?? 0;
  return ko + en ? ko / (ko + en) : 0;
};

const DASH = /[‒–—―−]|\s-\s|--|^-|-$/u;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
/* Copy rules (feedback_plain_product_copy, the Korean word list). A banned
   WORD is allowed only when that same word is in the save itself (a song
   called "Memory"); the formal endings never are. */
const BANNED_WORDS = /\bnotes?\b|\bsignals?\b|\bmemory\b|영감|시그널|신호|노트|간직|리뷰|당신|메모리/giu;
const FORMAL_KO = /니다(?=[\s.?!,]|$)|니까(?=[\s.?!]|$)/u;
/* "First" or "only" as a claim about their saves: true only of a first save. */
const FIRST_CLAIM = /\b(?:your|the|my) (?:first|only) (?:one|save|time|inspiration)\b|\bfirst time\b|\bfor the first\b|처음(?:으로|이에요|이네요|이죠| 저장)|첫 번째|첫 저장/iu;
/* A quoted span: what may carry the save's own digits. */
const QUOTED = /"[^"]*"|“[^”]*”|'[^']*'|‘[^’]*’|「[^」]*」/gu;
/* A line about who they are, not about what they saved. */
const HOROSCOPE = /\byou(?:'re| are) (?:someone|a person|the kind|the type)\b|\byou (?:value|crave|need|long for|seek)\b|\bdeep down\b|\byour (?:soul|true self|inner)\b|당신은|마음 깊은 곳/iu;
const GENERIC = /^(?:nice|great|cool|interesting|love (?:it|this)|good (?:one|find)|what a find)[.!?]*$/i;
/* The same in Korean: praise and nothing else. */
const GENERIC_KO = /^(?:와[,!]?\s*)?(?:멋진|좋은|예쁜|재밌는|흥미로운|멋지네요|좋네요|예쁘네요|재밌네요|흥미롭네요)[가-힣\s]{0,8}[.!?]*$/u;

const ORDINALS: Record<string, number> = { second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const CARDINALS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const KO_NUMBERS: Record<string, number> = { 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const RECURS = /\banother\b|\bagain\b|\bonce more\b|\bkeeps? (?:coming|showing) (?:back|up)\b|또 |다시|이번에도/iu;

const num = (word: string) => /^\d+$/.test(word) ? Number(word) : CARDINALS[word.toLowerCase()] ?? KO_NUMBERS[word] ?? NaN;

/** Every count a sentence claims, as [number, strict]. Strict counts (an
    ordinal, "N times") must equal this save plus the cited ones; a plain
    cardinal ("two other saves") may also equal the cited ones alone. */
function countsIn(sentence: string): Array<{ token: string; n: number; strict: boolean }> {
  const found: Array<{ token: string; n: number; strict: boolean }> = [];
  for (const m of sentence.matchAll(/\b(second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b/giu)) found.push({ token: m[0], n: ORDINALS[m[1]!.toLowerCase()]!, strict: true });
  for (const m of sentence.matchAll(/\b(\d+)(?:st|nd|rd|th)\b/giu)) found.push({ token: m[0], n: Number(m[1]), strict: true });
  for (const m of sentence.matchAll(/\btwice\b/giu)) found.push({ token: m[0], n: 2, strict: true });
  for (const m of sentence.matchAll(/\b(\d+|two|three|four|five|six|seven|eight|nine|ten) times\b/giu)) found.push({ token: m[0], n: num(m[1]!), strict: true });
  for (const m of sentence.matchAll(/\b(\d+|two|three|four|five|six|seven|eight|nine|ten)\s+(?:other\s+|earlier\s+|similar\s+)?(?:saves?|inspirations?|ones|links|photos|pictures|posts|things|of these|of them)\b/giu)) found.push({ token: m[0], n: num(m[1]!), strict: false });
  for (const m of sentence.matchAll(/(\d+|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*번째/gu)) found.push({ token: m[0], n: num(m[1]!), strict: true });
  for (const m of sentence.matchAll(/(\d+|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*번(?!째)/gu)) found.push({ token: m[0], n: num(m[1]!), strict: true });
  for (const m of sentence.matchAll(/(\d+|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(?:개|가지)/gu)) found.push({ token: m[0], n: num(m[1]!), strict: false });
  return found;
}

function monthsIn(sentence: string): Array<{ token: string; month: number }> {
  const found: Array<{ token: string; month: number }> = [];
  /* Only a capitalised month word is a month, and at the start of a
     sentence only when a day follows it: "April" and "May" are names and
     verbs too ("May I ask?"). */
  for (const m of sentence.matchAll(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/gu)) {
    const initial = sentence.slice(0, m.index).trim() === '';
    if (initial && !/^\s+\d/u.test(sentence.slice(m.index! + m[0].length))) continue;
    found.push({ token: m[0], month: MONTHS.indexOf(m[1]!.toLowerCase()) + 1 });
  }
  for (const m of sentence.matchAll(/(\d{1,2})월/gu)) found.push({ token: m[0], month: Number(m[1]) });
  return found;
}

/* Korean words carry their particles; compare stems. */
const KO_TAILS = ['에서는', '으로는', '이에요', '에서', '으로', '이랑', '하고', '까지', '부터', '처럼', '보다', '예요', '은', '는', '이', '가', '을', '를', '에', '의', '도', '와', '과', '로', '만', '요'];
const koStem = (word: string) => { for (const tail of KO_TAILS) if (word.length - tail.length >= 2 && word.endsWith(tail)) return word.slice(0, -tail.length); return word; };
const STOP = new Set(['this', 'that', 'these', 'those', 'with', 'from', 'about', 'your', 'yours', 'they', 'them', 'their', 'there', 'here', 'what', 'when', 'where', 'which', 'while', 'would', 'could', 'should', 'have', 'just', 'like', 'into', 'than', 'then', 'some', 'more', 'most', 'very', 'really', 'also', 'only', 'still', 'again', 'another', 'saved', 'save', 'saves', 'inspiration', 'inspirations', 'thing', 'things', 'something', 'been', 'being', 'were', 'will', 'does', 'make', 'made', 'same', 'other', 'since', 'over', 'even', 'much', 'many', 'every', 'onto', 'once', 'third', 'second', 'fourth', 'fifth', 'twice', 'times', 'purpose']);
function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).map(word => word.replace(/'s$|'/g, ''));
}
function sharesANoun(line: string, ground: string): boolean {
  const groundWords = words(ground);
  const latin = new Set(groundWords.filter(word => /^[a-z0-9]{4,}$/.test(word) && !STOP.has(word)));
  const korean = groundWords.filter(word => /[가-힣]/u.test(word)).map(koStem).filter(stem => stem.length >= 2);
  return words(line).some(word => {
    if (/^[a-z0-9]{4,}$/.test(word) && !STOP.has(word)) {
      if (latin.has(word)) return true;
      const head = word.slice(0, 5);
      return word.length >= 5 && [...latin].some(other => other.length >= 5 && other.slice(0, 5) === head);
    }
    if (/[가-힣]/u.test(word)) {
      const stem = koStem(word);
      return stem.length >= 2 && korean.some(other => other === stem || other.startsWith(stem) || stem.startsWith(other) && other.length >= 2);
    }
    return false;
  });
}

const sentences = (line: string) => line.split(/(?<=[.!?？。])\s+/u).map(part => part.trim()).filter(Boolean);

/**
 * The line as it may be said, or null. Pure: the job calls it on whatever a
 * provider returned, a fake one in tests included.
 */
export function gateSaveReaction(result: { line: string; connectsTo: string[] }, context: SaveReactionGateContext): GatedSaveReaction | null {
  let line = result.line.replace(/\s+/g, ' ').trim().replace(/^["“'‘](.*)["”'’]$/u, '$1').trim();
  if (!line || DASH.test(line) || UUID.test(line) || HOROSCOPE.test(line) || GENERIC.test(line) || GENERIC_KO.test(line)) return null;
  const groundLower = context.ground.toLowerCase();
  if (FORMAL_KO.test(line)) return null;
  for (const m of line.matchAll(BANNED_WORDS)) if (!groundLower.includes(m[0].toLowerCase())) return null;

  const offered = new Map(context.recent.map(row => [row.id.toLowerCase(), row.savedOn]));
  const cited = [...new Set(result.connectsTo.map(id => id.toLowerCase()))];
  if (cited.some(id => !offered.has(id))) return null;
  const total = cited.length + 1;

  /* Drop a sentence whose count, month or "again" the saves do not back,
     unless the same word is the save's own (a film called "The Third Man"). */
  const kept = sentences(line).filter(sentence => {
    if (countsIn(sentence).some(({ token, n, strict }) => !groundLower.includes(token.toLowerCase())
      && !(n === total || !strict && cited.length > 0 && n === cited.length))) return false;
    if (monthsIn(sentence).some(({ token }) => !groundLower.includes(token.toLowerCase()))) return false;
    if (!cited.length && RECURS.test(sentence) && !RECURS.test(context.ground)) return false;
    /* "Your first one about X" is true only when nothing came before it. */
    if (FIRST_CLAIM.test(sentence) && !FIRST_CLAIM.test(context.ground) && (context.recent.length > 0 || cited.length > 0)) return false;
    /* NUMERALS NEVER (founder law): counts are words ("the third", 세 번째).
       A digit stands only inside a quoted span copied from the save. */
    const unquoted = sentence.replace(QUOTED, span => groundLower.includes(span.slice(1, -1).toLowerCase()) ? '' : span);
    if (/\p{Nd}/u.test(unquoted)) return false;
    return true;
  });
  line = kept.join(' ');
  if (line.length < 4) return null;

  const korean = hangulShare(line) > 0.3;
  if (line.length > (korean ? SAVE_REACTION_MAX_KO : SAVE_REACTION_MAX_EN)) return null;
  /* THE PERSON'S LANGUAGE, NOT THE PICTURE'S: the words in a screenshot
     or on a page are someone else's, so a Korean speaker saving an English
     post is answered in Korean. Their own words decide when there are
     enough of them to tell; otherwise their preferred language does. */
  const voice = context.voice ?? context.ground;
  const saveShare = hangulShare(voice), letters = (voice.match(HANGUL)?.length ?? 0) + (voice.match(LATIN)?.length ?? 0);
  if (letters >= 6) {
    if (saveShare > 0.5 && !korean) return null;
    if (saveShare < 0.05 && korean) return null;
  } else if (context.preferredLocale && korean !== (context.preferredLocale === 'ko-KR')) return null;
  /* ITS OWN NOUNS, IN ITS OWN LANGUAGE. A Korean line about an English
     screenshot or a picture described in English cannot reuse their words
     (it translates them), so the noun check applies only when the line and
     what it rests on share a language; the other gates still hold. */
  const groundKorean = hangulShare(context.ground) > 0.3;
  if (korean === groundKorean && !sharesANoun(line, context.ground)) return null;
  return { line, connectsTo: cited };
}
