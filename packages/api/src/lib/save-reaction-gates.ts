/**
 * ═══ WHAT A REACTION MAY SAY (founder, 2026-11-28) ══════════════════════
 *
 * The prompt asks; this decides. Every rule is a cheap check in code, so a
 * line that slips past the model's instructions still never reaches the
 * bubble. Failing a rule means the bubble keeps "Saved": there is no
 * fallback line, because a template is exactly the generic answer the
 * founder rejected.
 *
 *   - ITS ANCHOR (the specificity guarantee, code review round 3): the model
 *     names one to four words copied from the save. They must be in the save
 *     on word boundaries (a Korean word may carry a particle), hold a content
 *     word, and be in the line, or the line must be in the person's language
 *     while the anchor is in another (a Korean line about an English post
 *     translates it). No valid anchor, no line. The generic-praise lists
 *     stay only as an extra.
 *   - Shape: one short line (110 characters in English, 80 in Korean), no
 *     dashes as punctuation, no ids, no product words the copy rules forbid
 *     unless the save itself says that very word.
 *   - Grounded connections: `connectsTo` may name only the person's recent
 *     saves that were offered. One unknown id and the whole line is refused.
 *   - Counts are computed, not trusted: "the third" must equal this save
 *     plus the saves it cites. No numerals at all outside a span quoted from
 *     the save. A month is never said (no profile carries a time zone, so
 *     "since October" cannot be checked against the person's calendar).
 *     "Again" with nothing cited, or "your first one" when earlier saves
 *     exist, is unsupported. Such a SENTENCE is dropped; the rest may stand.
 *   - Its language: the person's own words decide (caption, answers), else
 *     their preferred language; never the words in a picture or on a page.
 *
 * Every "the save says this word too" exemption matches on word boundaries
 * (keynote does not unlock note, 노트북 does not unlock 노트, second-hand
 * does not unlock second).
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
  /** Saves this profile made before this one; defaults to `recent.length`. */
  earlierCount?: number;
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
const letters = (text: string) => (text.match(HANGUL)?.length ?? 0) + (text.match(LATIN)?.length ?? 0);

/* ═══ WORDS ON WORD BOUNDARIES ═══════════════════════════════════════════
   A word character for a boundary includes a hyphen and an apostrophe, so
   "second-hand" is one word. After a Korean word, a particle may follow. */
const WORD = "[\\p{L}\\p{N}\\p{M}'’-]";
const PARTICLE = '(?:에서는|으로는|이라는|이라고|이네요|이에요|에게서|에서|으로|라는|이랑|하고|까지|부터|처럼|보다|에게|한테|예요|네요|이죠|이야|인데|은|는|이|가|을|를|에|의|도|와|과|로|만|요|랑|인)?';
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function phrase(value: string, flags = 'iu'): RegExp {
  const body = value.trim().split(/\s+/u).map(escape).join('\\s+');
  const hangulEnd = /[가-힣]$/u.test(value.trim());
  return new RegExp(`(?<!${WORD})${body}${hangulEnd ? PARTICLE : ''}(?!${WORD})`, flags);
}
/** Whether `text` says `value` as a word (or words) of its own. */
export function saysWord(text: string, value: string): boolean {
  return Boolean(value.trim()) && phrase(value).test(text);
}

function lineUsesAnchor(line: string, anchor: string): boolean {
  const body = anchor.split(/\s+/u).map(escape).join('\\s+');
  const tail = /[가-힣]$/u.test(anchor) ? PARTICLE : '(?:s|es)?';
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}${tail}(?![\\p{L}\\p{N}])`, 'iu').test(line);
}

const DASH = /[‒–—―−]|\s-\s|--|^-|-$/u;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
/* Copy rules (feedback_plain_product_copy, the Korean word list). A banned
   WORD is allowed only when that same word is in the save itself (a song
   called "Memory"); the formal endings never are. */
const BANNED_WORDS = /(?<![\p{L}\p{N}'’-])(?:notes?|signals?|memory)(?![\p{L}\p{N}'’-])|영감|시그널|신호|노트|간직|리뷰|당신|메모리/giu;
const FORMAL_KO = /니다(?=[\s.?!,]|$)|니까(?=[\s.?!]|$)/u;
/* "First" or "only" as a claim about their saves: true only of a first save. */
const FIRST_CLAIM = /\b(?:your|the|my) (?:first|only) (?:one|save|time|inspiration)\b|\bfirst time\b|\bfor the first\b|처음(?:으로|이에요|이네요|이죠| 저장)|첫 번째|첫 저장/iu;
/* A quoted span: what may carry the save's own digits. */
const QUOTED = /"[^"]*"|“[^”]*”|'[^']*'|‘[^’]*’|「[^」]*」/gu;
/* A line about who they are, not about what they saved. */
const HOROSCOPE = /\byou(?:'re| are) (?:someone|a person|the kind|the type)\b|\byou (?:value|crave|need|long for|seek)\b|\bdeep down\b|\byour (?:soul|true self|inner)\b|당신은|마음 깊은 곳/iu;
/* Extras only: the anchor is what guarantees a line is about this save. */
const GENERIC = /^(?:nice|great|cool|interesting|love (?:it|this)|good (?:one|find)|what a find)[.!?]*$/i;
const GENERIC_KO = /^(?:와[,!]?\s*)?(?:멋진|좋은|예쁜|재밌는|흥미로운|멋지네요|좋네요|예쁘네요|재밌네요|흥미롭네요)[가-힣\s]{0,8}[.!?]*$/u;

/* What an anchor may not be made of alone: words that fit any save. */
const STOP = new Set(['the', 'and', 'for', 'this', 'that', 'these', 'those', 'with', 'from', 'about', 'your', 'yours', 'they', 'them', 'their', 'there', 'here',
  'what', 'when', 'where', 'which', 'have', 'just', 'like', 'into', 'some', 'more', 'very', 'really', 'also', 'only', 'still', 'again', 'another',
  'saved', 'save', 'saves', 'inspiration', 'inspirations', 'note', 'notes', 'thing', 'things', 'something', 'photo', 'picture', 'image', 'screenshot',
  'post', 'link', 'page', 'video', 'words', 'text', 'one', 'it', 'its', 'you', 'are', 'was', 'not', 'all', 'but', 'out', 'new', 'good', 'nice', 'great']);
const KO_STOP = new Set(['이것', '그것', '저것', '이거', '그거', '사진', '이미지', '스크린샷', '링크', '글', '것', '저장', '영감', '좋은', '멋진']);
const KO_TAILS = PARTICLE.slice(3, -2).split('|').sort((a, b) => b.length - a.length);
const koStem = (word: string) => { for (const tail of KO_TAILS) if (word.length - tail.length >= 1 && word.endsWith(tail)) return word.slice(0, -tail.length); return word; };
function hasContentWord(anchor: string): boolean {
  return (anchor.match(/[\p{L}\p{N}'’]+/gu) ?? []).some(token => {
    if (/[가-힣]/u.test(token)) { const stem = koStem(token); return stem.length >= 2 && !KO_STOP.has(stem); }
    const word = token.toLowerCase().replace(/['’]s$/u, '');
    return /\p{L}/u.test(word) && word.length >= 3 && !STOP.has(word);
  });
}

/* ═══ COUNTS ═════════════════════════════════════════════════════════════
   Only a count in a counting sense: "the third", "your second save",
   "three times", "two other saves"; "a second look" is not one. In Korean
   a number word at a word start with a counter that ends there (or takes a
   particle): "세 번째예요" counts, "네 가지고 있던" (yes, I had) does not. */
const ORDINALS: Record<string, number> = { second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const CARDINALS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const KO_NUMBERS: Record<string, number> = { 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
const ORD = 'second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth';
const SAVING = 'saves?|ones?|times?|inspirations?|posts?|screenshots?|links?|photos?|pictures?|things?|of these|of them|like it|like this';
const KO_COUNTER_END = '(?=(?:이에요|예요|이네요|네요|이죠|요|를|을|가|이|는|은|의|도|나|째)?(?:[\\s.,!?？]|$))';
function countsIn(sentence: string): Array<{ token: string; n: number; strict: boolean }> {
  const found: Array<{ token: string; n: number; strict: boolean }> = [];
  for (const m of sentence.matchAll(new RegExp(`\\b(?:your|the)\\s+(${ORD})\\b|\\b(${ORD})\\s+(?:${SAVING})\\b`, 'giu'))) {
    found.push({ token: m[0], n: ORDINALS[(m[1] ?? m[2])!.toLowerCase()]!, strict: true });
  }
  for (const m of sentence.matchAll(/\btwice\b/giu)) found.push({ token: m[0], n: 2, strict: true });
  for (const m of sentence.matchAll(/\b(two|three|four|five|six|seven|eight|nine|ten) times\b/giu)) found.push({ token: m[0], n: CARDINALS[m[1]!.toLowerCase()]!, strict: true });
  for (const m of sentence.matchAll(new RegExp(`\\b(two|three|four|five|six|seven|eight|nine|ten)\\s+(?:other\\s+|earlier\\s+|similar\\s+)?(?:${SAVING})\\b`, 'giu'))) {
    found.push({ token: m[0], n: CARDINALS[m[1]!.toLowerCase()]!, strict: false });
  }
  for (const m of sentence.matchAll(new RegExp(`(?<![\\uac00-\\ud7a3])(두|세|네|다섯|여섯|일곱|여덟|아홉|열)\\s*(번째|번|개|가지)${KO_COUNTER_END}`, 'gu'))) {
    found.push({ token: m[0], n: KO_NUMBERS[m[1]!]!, strict: m[2] !== '개' && m[2] !== '가지' });
  }
  return found;
}

/* ═══ MONTHS ═════════════════════════════════════════════════════════════
   A capitalised English month word, and at a sentence's start only when a
   day follows ("April" and "May I" are not months); a Korean month word at
   a word start (일월 … 십이월, 시월, 유월). Digits are refused anyway. */
const KO_MONTHS = /(?<![가-힣])(십일월|십이월|일월|이월|삼월|사월|오월|유월|칠월|팔월|구월|시월)/gu;
function monthsIn(sentence: string): string[] {
  const found: string[] = [];
  for (const m of sentence.matchAll(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/gu)) {
    const initial = sentence.slice(0, m.index).trim() === '';
    if (initial && !/^\s+\d/u.test(sentence.slice(m.index! + m[0].length))) continue;
    found.push(m[0]);
  }
  for (const m of sentence.matchAll(KO_MONTHS)) found.push(m[0]);
  return found;
}
const RECURS = /\banother\b|\bagain\b|\bonce more\b|\bkeeps? (?:coming|showing) (?:back|up)\b|(?<![가-힣])또(?![가-힣])|다시|이번에도/iu;

const sentences = (line: string) => line.split(/(?<=[.!?？。])\s+/u).map(part => part.trim()).filter(Boolean);

/**
 * Whether a line is Korean, judged without what it quotes: quoted spans,
 * the anchor and capitalised Latin names come out first, so "'Blade Runner
 * 2049' 포스터 멋지네요?" is a Korean line.
 */
export function lineIsKorean(line: string, anchor = ''): boolean {
  let rest = line.replace(QUOTED, ' ');
  if (anchor.trim()) rest = rest.replace(phrase(anchor, 'giu'), ' ');
  rest = rest.replace(/\b[A-Z][\p{L}\p{N}'’]*\b/gu, ' ').replace(/\p{Nd}+/gu, ' ');
  return letters(rest) ? hangulShare(rest) > 0.5 : hangulShare(line) > 0.3;
}

/**
 * The line as it may be said, or null. Pure: the job calls it on whatever a
 * provider returned, a fake one in tests included.
 */
export function gateSaveReaction(result: { line: string; anchor?: string; connectsTo: string[] }, context: SaveReactionGateContext): GatedSaveReaction | null {
  let line = result.line.replace(/\s+/g, ' ').trim().replace(/^["“'‘](.*)["”'’]$/u, '$1').trim();
  const anchor = (result.anchor ?? '').replace(/\s+/g, ' ').trim().replace(/^["“'‘](.*)["”'’]$/u, '$1').trim();
  if (!line || DASH.test(line) || UUID.test(line) || HOROSCOPE.test(line) || GENERIC.test(line) || GENERIC_KO.test(line)) return null;
  if (FORMAL_KO.test(line)) return null;
  for (const m of line.matchAll(BANNED_WORDS)) if (!saysWord(context.ground, m[0])) return null;

  /* The anchor: from the save, about something, one to four words. */
  if (!anchor || anchor.split(' ').length > 4 || !saysWord(context.ground, anchor) || !hasContentWord(anchor)) return null;

  const offered = new Set(context.recent.map(row => row.id.toLowerCase()));
  const cited = [...new Set(result.connectsTo.map(id => id.toLowerCase()))];
  if (cited.some(id => !offered.has(id))) return null;
  const total = cited.length + 1;
  const earlier = context.earlierCount ?? context.recent.length;

  const kept = sentences(line).filter(sentence => {
    if (countsIn(sentence).some(({ token, n, strict }) => !saysWord(context.ground, token)
      && !(n === total || !strict && cited.length > 0 && n === cited.length))) return false;
    if (monthsIn(sentence).some(token => !saysWord(context.ground, token))) return false;
    if (!cited.length && RECURS.test(sentence) && !RECURS.test(context.ground)) return false;
    /* "Your first one about X" is true only of a first save. */
    if (FIRST_CLAIM.test(sentence) && !FIRST_CLAIM.test(context.ground) && earlier > 0) return false;
    /* NUMERALS NEVER (founder law): counts are words ("the third", 세 번째).
       A digit stands only inside a quoted span copied from the save. */
    const unquoted = sentence.replace(QUOTED, span => saysWord(context.ground, span.slice(1, -1)) ? '' : span);
    if (/\p{Nd}/u.test(unquoted)) return false;
    return true;
  });
  line = kept.join(' ');
  if (line.length < 4) return null;
  /* What it cites stays cited only while a kept sentence still says so (a
     recurrence or a count); a dropped "the third" takes its citations too. */
  const connected = cited.length > 0 && kept.some(sentence => RECURS.test(sentence) || countsIn(sentence).length > 0);

  const korean = lineIsKorean(line, anchor);
  if (line.length > (korean ? SAVE_REACTION_MAX_KO : SAVE_REACTION_MAX_EN)) return null;
  /* THE PERSON'S LANGUAGE, NOT THE PICTURE'S: the words in a screenshot or
     on a page are someone else's. Their own words decide when there are
     enough to tell; otherwise their preferred language does. */
  const voice = context.voice ?? context.ground;
  if (letters(voice) >= 6) {
    const share = hangulShare(voice);
    if (share > 0.5 && !korean) return null;
    if (share < 0.05 && korean) return null;
  } else if (context.preferredLocale && korean !== (context.preferredLocale === 'ko-KR')) return null;
  /* The anchor is in the line (a plural or a compound will do: "chairs",
     "one-chair"), or the line translates it into the person's language. */
  if (!lineUsesAnchor(line, anchor) && korean === (hangulShare(anchor) > 0.5)) return null;
  return { line, connectsTo: connected ? cited : [] };
}
