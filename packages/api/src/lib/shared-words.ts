/**
 * ═══ THE WORDS TWO INSPIRATIONS SHARE ═══
 *
 * Until 2026-12-30 these were lit on the web in both. Chosen word by word, "못 만든 걸" lit "만든 걸", the opposite of
 * what was written, and most of the rest said nothing ("시간", "손"): nothing is lit any more, and nothing is sent to
 * be. What is left is what code asks for itself: whether two share a word at all (`save-pair.ts`), whether words stand
 * in a text exactly (`line-words.ts`), and how much a text says.
 *
 *   overlap   content words both texts hold. Korean by eojeol with a small list of particles taken off, one verb under
 *             two endings (`shared-verbs.ts`), English lowercased, both minus function words, minus words of any day,
 *             and minus one spelling that is two words (사과, bank). At least two Hangul syllables or three Latin
 *             letters.
 *   verbatim  found word for word. Whitespace is the only thing normalised.
 *
 * OFFSETS are JavaScript string indices (UTF-16 code units), half open: `displayed.slice(start, end)` is `text`. A
 * span never starts or ends inside a surrogate pair, and never ends just before a combining mark, a joiner or a
 * variation selector: such a match is a different word or half an emoji.
 *
 * NO MODEL, NO VECTOR, NO QUERY: pure functions over strings. Work is capped (`LIT_SCAN_CHARS`).
 */
import { fitsAnything, sameEnglish, sameVerb, verbLike } from './shared-verbs.js';

export interface LitSpan { start: number; end: number; text: string }

/** How many spans one save may carry: one or two places, never a highlighter. */
export const LIT_MAX_SPANS = 2;
/** How much of a displayed text is looked through. What the web shows of a
    save is far shorter; a longer string is simply not lit past this. */
export const LIT_SCAN_CHARS = 4_000;
/** And how many of its words are compared. */
const LIT_SCAN_TOKENS = 600;
export const LIT_MIN_HANGUL = 2;
export const LIT_MIN_LATIN = 3;

const HANGUL = /[가-힣]/u;
const hangulCount = (value: string) => value.match(/[가-힣]/gu)?.length ?? 0;
const latinCount = (value: string) => value.match(/[A-Za-zÀ-ɏ]/gu)?.length ?? 0;
/** Long enough to be a word a person would recognise as the same. */
const longEnough = (value: string) => hangulCount(value) >= LIT_MIN_HANGUL || latinCount(value) >= LIT_MIN_LATIN;

/* ═══ WHERE A SPAN MAY BEGIN AND END ════════════════════════════════════ */
const isHigh = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLow = (code: number) => code >= 0xdc00 && code <= 0xdfff;
/* A combining mark, a zero-width joiner or a variation selector continues
   the character before it. */
const CONTINUES = /^(?:\p{M}|\u200d|[\ufe00-\ufe0f]|[\u{1F3FB}-\u{1F3FF}])/u;

function cleanEdges(displayed: string, start: number, end: number): boolean {
  if (start < 0 || end > displayed.length || start >= end) return false;
  if (start > 0 && isLow(displayed.charCodeAt(start)) && isHigh(displayed.charCodeAt(start - 1))) return false;
  if (end < displayed.length && isLow(displayed.charCodeAt(end)) && isHigh(displayed.charCodeAt(end - 1))) return false;
  if (CONTINUES.test(displayed.slice(start, start + 2))) return false;
  if (end < displayed.length && CONTINUES.test(displayed.slice(end, end + 2))) return false;
  /* A joiner just before: the span would start mid-emoji. */
  return !(start > 0 && displayed.charCodeAt(start - 1) === 0x200d);
}

const span = (displayed: string, start: number, end: number): LitSpan => ({ start, end, text: displayed.slice(start, end) });

/* ═══ QUOTE: A STORED SPAN, FOUND VERBATIM ══════════════════════════════ */

/** `text` with every run of whitespace as one space and none at the ends,
    and for each character of the result its index in `text`. */
function squeeze(text: string): { value: string; at: number[] } {
  let value = '';
  const at: number[] = [];
  let gap = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (/\s/u.test(char)) { gap = value.length > 0; continue; }
    if (gap) { value += ' '; at.push(index - 1); gap = false; }
    value += char;
    at.push(index);
  }
  return { value, at };
}

/**
 * The stored quote as a span of the displayed text, or null. Verbatim, but
 * for runs of whitespace (a quote is stored whitespace-normalised, a save
 * keeps its line breaks). The first occurrence with clean edges.
 */
export function quoteSpan(displayed: string, quote: string | null | undefined): LitSpan | null {
  if (!quote || !displayed) return null;
  const needle = squeeze(quote.slice(0, LIT_SCAN_CHARS)).value;
  if (!longEnough(needle)) return null;
  const hay = squeeze(displayed.slice(0, LIT_SCAN_CHARS));
  for (let from = 0; ; ) {
    const found = hay.value.indexOf(needle, from);
    if (found < 0) return null;
    const start = hay.at[found]!, end = hay.at[found + needle.length - 1]! + 1;
    if (cleanEdges(displayed, start, end)) return span(displayed, start, end);
    from = found + 1;
  }
}

/** Words named by who wrote the line: verbatim, and beginning and ending where
    words do (a Korean word may still carry its particle, which stays unlit). */
export function standsSpan(displayed: string, words: string): LitSpan | null {
  const found = quoteSpan(displayed, words);
  if (!found || letter(displayed[found.start - 1])) return null;
  const rest = /^[\p{L}\p{N}]*/u.exec(displayed.slice(found.end))![0];
  return !rest || (HANGUL.test(found.text.at(-1)!) && KO_TAILS.includes(rest)) ? found : null;
}

/* ═══ WORDS ═════════════════════════════════════════════════════════════ */

interface Token { start: number; end: number; raw: string; keys: string[] }

/* Particles and endings a Korean noun may carry, longest first. Small on
   purpose: a tail not listed leaves the eojeol whole, which only ever costs
   a light. The plural is here so 창업자들을 and 창업자 meet. */
const KO_TAILS = ['이에요', '예요', '이네요', '이었어요', '였어요', '이었다', '였다', '이지만', '이라서', '이고', '이죠', '마다', '밖에', '조차', '에서만', '께서', '에서는', '에서도', '으로는', '으로도', '이라는', '이라고', '에게서', '한테서', '이라도', '까지', '부터', '처럼', '보다', '에게', '한테', '에서', '으로',
  '이랑', '하고', '라는', '라고', '에는', '에도', '이나', '이란', '들', '은', '는', '이', '가', '을', '를', '의', '에', '도', '와', '과', '로', '만', '랑', '나', '란']
  .sort((a, b) => b.length - a.length);

/* Words that fit any two saves: sharing them connects nothing. */
const KO_FUNCTION = new Set(['이것', '그것', '저것', '이거', '그거', '저거', '이건', '그건', '이게', '그게', '여기', '거기', '저기', '이번', '저번', '그때', '이때', '지금', '오늘', '어제',
  '내일', '요즘', '최근', '우리', '저희', '나는', '내가', '저는', '제가', '너는', '네가', '누가', '누구', '무엇', '뭔가', '무슨', '어떤', '어느', '이런', '그런', '저런', '모든', '모두',
  '다른', '같은', '같이', '함께', '서로', '그냥', '진짜', '정말', '너무', '아주', '매우', '많이', '조금', '약간', '가장', '제일', '계속', '다시', '아직', '이미', '바로', '항상', '늘',
  '자주', '가끔', '그리고', '그래서', '그러나', '하지만', '그런데', '그러니까', '그래도', '또는', '혹은', '때문', '대한', '대해', '위해', '위한', '통해', '관한', '관해', '있다', '없다',
  '있는', '없는', '있어', '없어', '있었', '없었', '하는', '하던', '했던', '하다', '한다', '했다', '해서', '하고', '하면', '하지', '되는', '된다', '됐다', '같다', '이다', '아니',
  '아니다', '그렇게', '이렇게', '저렇게', '어떻게', '얼마나', '사진', '이미지', '스크린샷', '링크', '저장', '하나', '정도', '경우', '부분', '때는', '것이', '것을', '것은', '거의', '영감', '좋은', '멋진', '오래', '한참', '동안', '벌써', '이제', '먼저', '나중', '갑자기', '모르는']);
/* An eojeol that only holds up another one, whatever its ending (있었다, 않는, 했더니). */
const KO_HOLDS_UP = /^(?:있|없|않|싶|같|했|해|하[다고며면는던지기니려여자]|한다|되|된|됐|돼|이런|그런|저런|그러|이러|그렇|이렇|어떻|아니|아닌|둘)/u;
/* Any day holds these: a line may name one, and two texts that only happen to
   share one share nothing. */
const ANY_DAY = new Set(['시간', '하루', '종일', '매일', '생각', '느낌', '기분', '이야기', '얘기', '이유', '처음', '마지막', '혼자', '누군가', '사람들',
  'long', 'time', 'times', 'day', 'days', 'people', 'home', 'back', 'around', 'first', 'last', 'little', 'whole', 'work', 'person', 'place', 'life', 'word', 'words', 'keep', 'keeps', 'kept', 'nobody', 'everybody', 'once', 'before', 'without']);
/* ONE SPELLING, TWO WORDS: an apple and an apology, a river's and a street's.
   Code cannot tell which, so it is never the basis when it stands in both. */
const TWO_WORDS = new Set(['사과', '다리', '의사', '수도', '기사', '부자', '연기', '시장', '인사', '경기', '고개', '장사', '전기', '감기', '이상', '정상', '사정', '가사', '사기', '지도', '방문', '주의',
  '공기', '거리', '자리', '모자', '사이', '신부', '성인', '조리', '소화', '화장', '양식', '도장', '동기', '배우', '사고', '상사',
  'bank', 'light', 'lights', 'left', 'right', 'match', 'spring', 'bark', 'rock', 'park', 'letter', 'ring', 'watch', 'bear', 'play', 'fair', 'kind', 'mean', 'means', 'well', 'fine', 'bat', 'seal', 'row', 'saw', 'wave',
  'wind', 'tear', 'tears', 'lead', 'leaves', 'close', 'closed', 'present', 'point', 'order', 'plant', 'palm', 'pitch', 'date', 'current', 'second', 'minute', 'bow', 'fall', 'jam', 'nail', 'novel', 'pound', 'press', 'sink', 'sound', 'stick', 'tie', 'tip', 'trip', 'yard']);
const EN_FUNCTION = new Set(['the', 'and', 'for', 'this', 'that', 'these', 'those', 'with', 'from', 'about', 'your', 'yours', 'they', 'them', 'their', 'there', 'here',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'whose', 'why', 'how', 'have', 'has', 'had', 'having', 'just', 'like', 'into', 'onto', 'some', 'any', 'more',
  'most', 'much', 'many', 'very', 'really', 'also', 'only', 'still', 'again', 'another', 'other', 'others', 'one', 'ones', 'two', 'its', 'it', 'you', 'are', 'was', 'were',
  'been', 'being', 'not', 'all', 'but', 'out', 'new', 'good', 'nice', 'great', 'can', 'could', 'would', 'should', 'will', 'shall', 'may', 'might', 'must', 'does', 'did',
  'doing', 'done', 'than', 'then', 'them', 'too', 'our', 'ours', 'his', 'her', 'hers', 'him', 'she', 'who', 'get', 'gets', 'got', 'make', 'makes', 'made', 'thing',
  'things', 'something', 'anything', 'everything', 'nothing', 'someone', 'anyone', 'everyone', 'way', 'ways', 'lot', 'lots', 'over', 'under', 'after', 'before', 'because',
  'since', 'until', 'each', 'every', 'both', 'either', 'neither', 'same', 'such', 'own', 'even', 'ever', 'never', 'always', 'often', 'now', 'today', 'off', 'per',
  'via', 'yet', 'let', 'say', 'says', 'said', 'see', 'saw', 'seen', 'use', 'used', 'using', 'want', 'wants', 'need', 'needs', 'know', 'knows', 'think', 'thinks',
  'photo', 'picture', 'image', 'screenshot', 'post', 'link', 'page', 'video', 'text', 'saved', 'save', 'saves', 'note', 'notes', 'don', 'isn', 'aren', 'wasn', 'didn']);

/* 책을, 비가, 눈은: one syllable and its particle, and one syllable is often two
   words (an eye, and snow). Not 가을, 아이, 화가. */
const ONE_AND_PARTICLE = (word: string) => word.length === 2 && !/^(?:가을|마을|노을|아이|나이|종이|놀이|먹이|길이|높이|깊이|넓이|오이|차이|휴가|요가|화가|주가)$/u.test(word)
  && (/[을를에은는]$/u.test(word) || word.endsWith((word.charCodeAt(0) - 0xac00) % 28 > 0 ? '이' : '가'));

/* 썼다 is wrote and used up; 타고 is riding and burning. A verb of one syllable
   is no word two texts share by themselves; a line may still name it. */
const PAST_ONE = Array.from({ length: (0xD7A4 - 0xAC00) / 28 }, (_, at) => String.fromCharCode(0xAC00 + at * 28 + 20)).join('');
const ONE_VERB = new RegExp(`^(?:[${PAST_ONE}]|(?!바다|가게|사고|차고|창고|내면)[가-힣]다$|[쓰타치지두걸보가오먹듣묻들놓잡살알켜끄내주서사자차짓찾받맞넣웃울](?:고|면|던|며|니|니까|는데|지만|게|려고|면서|지|다가)$)`, 'u');

/** What a word may be matched by. Korean: the eojeol, and the eojeol with
    one or two listed tails off, each still two syllables at least. English:
    the lowercased word, and without a possessive or a plural s. */
function keysOf(raw: string): string[] {
  if (HANGUL.test(raw)) {
    const keys: string[] = [];
    let word = raw;
    for (let turn = 0; turn < 3; turn += 1) {
      if (hangulCount(word) >= LIT_MIN_HANGUL && !KO_FUNCTION.has(word) && !ONE_AND_PARTICLE(word)) keys.push(word);
      const tail = KO_TAILS.find(one => word.length > one.length && word.endsWith(one));
      if (!tail) break;
      word = word.slice(0, -tail.length);
    }
    /* A function word under its particle (우리는, 그때의) is one all the way down. */
    return KO_HOLDS_UP.test(raw) || KO_FUNCTION.has(word) || keys.some(key => KO_FUNCTION.has(key)) ? [] : keys;
  }
  const word = raw.toLowerCase().replace(/['’]s$/u, '').replace(/['’]/gu, '');
  if (latinCount(word) < LIT_MIN_LATIN || EN_FUNCTION.has(word)) return [];
  const single = word.length >= 5 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : null;
  return single && !EN_FUNCTION.has(single) ? [word, single] : [word];
}

function tokens(displayed: string): Token[] {
  const out: Token[] = [];
  const scan = displayed.slice(0, LIT_SCAN_CHARS);
  /* A Hangul run and a run of anything else are two words: "MVP는" is MVP
     under a particle, and the particle is not part of what is lit. */
  for (const match of scan.matchAll(/[가-힣ㄱ-ㆎ]+|(?:(?![가-힣ㄱ-ㆎ])[\p{L}\p{N}])+(?:['’](?:(?![가-힣ㄱ-ㆎ])\p{L})+)*/gu)) {
    if (out.length >= LIT_SCAN_TOKENS) break;
    const raw = match[0], start = match.index!;
    /* A word cut by the scan's end is not a whole word. */
    if (start + raw.length === scan.length && displayed.length > scan.length) break;
    out.push({ start, end: start + raw.length, raw, keys: keysOf(raw) });
  }
  return out;
}

/** Without the particle both sides happen to carry, when it can be nothing
    else (이름을; never 고양이, 마을): a particle is not where two meet. */
function bare(key: string): string {
  const closed = (key.charCodeAt(key.length - 2) - 0xac00) % 28 > 0;
  const tail = /(?:에서|에게|한테|까지|부터|처럼|에는|에도|[을를는에은과와가])$/u.exec(key)?.[0];
  if (!tail || key.length - tail.length < LIT_MIN_HANGUL || /(?:가을|마을|노을)$/u.test(key)) return key;
  return (/^[을은과]$/u.test(tail) && !closed) || (/^[를는와가]$/u.test(tail) && closed) || (tail === '는' && verbLike(key.slice(0, -1))) ? key : key.slice(0, -tail.length);
}

/** The part of a token a key covers: a Korean key is the eojeol's start
    (its particle stays unlit), an English word is lit whole. */
function coverOf(displayed: string, token: Token, key: string): LitSpan | null {
  const end = HANGUL.test(token.raw) ? token.start + bare(key).length : token.end;
  return cleanEdges(displayed, token.start, end) ? span(displayed, token.start, end) : null;
}

/** One verb under two endings, in one script. It is lit whole: where a verb's
    ending begins is no place a reader sees. */
const sameForm = (a: Token, b: Token, plainly = false) => HANGUL.test(a.raw) ? HANGUL.test(b.raw) && sameVerb(a.raw, b.raw) : !HANGUL.test(b.raw) && a.keys.some(one => b.keys.some(other => sameEnglish(one, other, plainly)));
const wholeOf = (displayed: string, token: Token) => cleanEdges(displayed, token.start, token.end) ? span(displayed, token.start, token.end) : null;

/** NO REASON, NO LIGHT (2026-12-30): a verb that fits any two (만들던, 보여) lights
    nothing by itself, whoever named it. In a phrase with a word that says something
    (손으로 만든) it is part of the phrase. */
const says = (one: LitSpan) => tokens(one.text).some(token => !fitsAnything(token.raw));

/** A counted thing is lit with its number: "네 명이면", never "명이면", which says nothing.
    한 is left out: in "산책을 한 저녁" it is no number. */
const NUMBER_BEFORE = /(?:^|[\s“‘"'(])((?:[두세네몇]|\d{1,3}) )$/u;
function withItsNumber(displayed: string, one: LitSpan): LitSpan {
  const number = HANGUL.test(one.text.charAt(0)) ? NUMBER_BEFORE.exec(displayed.slice(Math.max(0, one.start - 6), one.start))?.[1] : undefined;
  return number ? span(displayed, one.start - number.length, one.end) : one;
}

/** In reading order, with spans that only whitespace separates joined into
    one phrase, and at most `LIT_MAX_SPANS` of them. */
function settle(displayed: string, spans: LitSpan[]): LitSpan[] {
  const ordered = spans.map(one => withItsNumber(displayed, one)).sort((a, b) => a.start - b.start || b.end - a.end);
  const joined: LitSpan[] = [];
  for (const next of ordered) {
    const last = joined[joined.length - 1];
    if (last && next.start <= last.end) { if (next.end > last.end) joined[joined.length - 1] = span(displayed, last.start, next.end); continue; }
    if (last && /^\s+$/u.test(displayed.slice(last.end, next.start))) { joined[joined.length - 1] = span(displayed, last.start, next.end); continue; }
    joined.push(next);
  }
  /* The longest say the most; shown in reading order. */
  const weight = (one: LitSpan) => hangulCount(one.text) * 2 + latinCount(one.text);
  return joined.filter(says).sort((a, b) => weight(b) - weight(a) || a.start - b.start).slice(0, LIT_MAX_SPANS).sort((a, b) => a.start - b.start);
}

/* ═══ OVERLAP: CONTENT WORDS BOTH TEXTS HOLD ════════════════════════════ */

/**
 * The words two displayed texts share, as spans of each. Either both sides
 * carry something or neither does. The same shared words are lit on both
 * sides (the longest first, then the earliest in `a`).
 */
export function overlapSpans(a: string, b: string): { a: LitSpan[]; b: LitSpan[] } {
  const none = { a: [], b: [] };
  if (!a || !b) return none;
  const left = tokens(a), right = tokens(b);
  const inRight = new Map<string, Token>();
  const anyones = (token: Token) => ONE_VERB.test(token.raw) || token.keys.some(key => ANY_DAY.has(key) || TWO_WORDS.has(key));
  for (const token of right) if (!anyones(token)) for (const key of token.keys) if (!inRight.has(key)) inRight.set(key, token);
  /* Each shared word once: its longest key, where it first stands in `a`. */
  const shared = new Map<string, { key: string; left: Token; right: Token }>();
  for (const token of left) {
    if (anyones(token)) continue;
    const key = token.keys.find(one => inRight.has(one));
    if (key) { if (!shared.has(key)) shared.set(key, { key, left: token, right: inRight.get(key)! }); continue; }
    const same = token.keys.length ? right.find(other => other.keys.length && !anyones(other) && sameForm(token, other, true)) : undefined;
    if (same && !shared.has(token.raw)) shared.set(token.raw, { key: token.raw, left: token, right: same });
  }
  const weight = (key: string) => hangulCount(key) * 2 + latinCount(key);
  const chosen = [...shared.values()].sort((x, y) => Number(fitsAnything(x.key)) - Number(fitsAnything(y.key)) || weight(y.key) - weight(x.key) || x.left.start - y.left.start).slice(0, LIT_MAX_SPANS * 2);
  const litA: LitSpan[] = [], litB: LitSpan[] = [];
  for (const one of chosen) {
    const verb = !one.right.keys.includes(one.key);
    const inA = verb ? wholeOf(a, one.left) : coverOf(a, one.left, one.key), inB = verb ? wholeOf(b, one.right) : coverOf(b, one.right, one.key);
    if (inA && inB && longEnough(inA.text) && longEnough(inB.text)) { litA.push(inA); litB.push(inB); }
  }
  const inA = settle(a, litA), inB = settle(b, litB);
  return inA.length && inB.length ? { a: inA, b: inB } : none;
}

const letter = (char: string | undefined) => Boolean(char && /[\p{L}\p{N}]/u.test(char));

/** How many letters say something: not an address, not "ㅋㅋㅋ". */
export function letters(words: string): number {
  let count = 0;
  for (const one of words.replace(/https?:\/\/\S+/giu, ' ')) {
    const code = one.codePointAt(0)!;
    /* The two that nearly every letter is, seen without asking an expression. */
    if ((code >= 0xac00 && code <= 0xd7a3) || (code >= 97 && code <= 122) || (code > 32 && /(?![ㄱ-ㆎ])[\p{L}\p{N}]/u.test(one))) count += 1;
  }
  return count;
}

/** One bare word, whatever stands round it. In a script people also write
    without spaces, only a short run is a word: a longer one is a sentence. */
export function oneWord(words: string): boolean {
  const said = words.split(/\s+/).filter(one => letters(one) > 0);
  return said.length === 1 && (!/[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(said[0]!) || letters(said[0]!) <= 4);
}

const plain = (words: string) => words.normalize('NFC').toLowerCase().replace(/[\s.,!?…~"'“”‘’。]+/gu, '');
/** The rows with each thing said once, in their order (`same-words.ts` on the
    web). `wordsOf`: a row's words, or null when it is never another's double. */
export function eachOnce<Row>(rows: readonly Row[], wordsOf: (row: Row) => string | null): Row[] {
  const said = new Set<string>();
  return rows.filter((row) => {
    const words = plain(wordsOf(row) ?? '');
    if (!words) return true;
    return !said.has(words) && Boolean(said.add(words));
  });
}
