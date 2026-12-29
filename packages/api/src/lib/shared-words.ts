/**
 * ═══ THE WORDS TWO SAVES SHARE, TO BE LIT IN BOTH (lead, 2026-12-27) ═══
 *
 * Wherever two of the person's own saves are shown together because the
 * system connected them (the moment after a save, the saves a top-of-mind
 * line or a principle stands on, an opened save and what it is close to),
 * the web lights the exact words that are the basis of the connection, in
 * both saves. Light is the only meaning channel, so a lit word is a claim:
 * "this is where they meet". This file decides which words may carry it.
 *
 * THE HONESTY RULE: a span is served only when it is really there and really
 * a basis. Three sources, in this order, and nothing else:
 *
 *   quote     a grounding quote stored for the save (`signal_evidence.quote`,
 *             the person's own words, verified when it was written), found
 *             VERBATIM in the text the web displays. Whitespace is the only
 *             thing normalised. Not found verbatim: no span, never a near one.
 *   line      the stored line that says why two saves connect
 *             (`save_reactions.line`, held to both saves by `judgeSaveLink`):
 *             the concrete words of that line that are in each save. Served
 *             only when it names something in BOTH.
 *   overlap   made here, in code: content words the two displayed texts both
 *             hold. Korean by eojeol with a small list of particles taken
 *             off, English lowercased, both minus function words. At least
 *             two Hangul syllables or three Latin letters, at most
 *             `LIT_MAX_SPANS` spans a save, and nothing at all when the only
 *             words in common are ones that fit any two saves.
 *
 * Otherwise none: the pair is still shown, and nothing in it is lit.
 *
 * OFFSETS are JavaScript string indices (UTF-16 code units) into the exact
 * string named by the caller, half open: `displayed.slice(start, end)` is
 * `text`. `text` rides along so a screen that shows a different string than
 * the one served (clipped, edited since) can tell, and light nothing. A span
 * never starts or ends inside a surrogate pair, and never ends just before a
 * combining mark, a joiner or a variation selector: such a match is a
 * different word or half an emoji, and is not served.
 *
 * NO MODEL, NO VECTOR, NO QUERY: pure functions over strings the caller has
 * already read for the signed-in profile. Work is capped (`LIT_SCAN_CHARS`).
 */
import { wordsFrom } from './save-reaction-gates.js';

export interface LitSpan { start: number; end: number; text: string }
export type LitSource = 'quote' | 'line' | 'overlap';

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
export const longEnough = (value: string) => hangulCount(value) >= LIT_MIN_HANGUL || latinCount(value) >= LIT_MIN_LATIN;

/* ═══ WHERE A SPAN MAY BEGIN AND END ════════════════════════════════════ */
const isHigh = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLow = (code: number) => code >= 0xdc00 && code <= 0xdfff;
/* A combining mark, a zero-width joiner or a variation selector continues
   the character before it. */
const CONTINUES = /^(?:\p{M}|\u200d|[\ufe00-\ufe0f]|[\u{1F3FB}-\u{1F3FF}])/u;

export function cleanEdges(displayed: string, start: number, end: number): boolean {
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

/* ═══ WORDS ═════════════════════════════════════════════════════════════ */

interface Token { start: number; end: number; raw: string; keys: string[] }

/* Particles and endings a Korean noun may carry, longest first. Small on
   purpose: a tail not listed leaves the eojeol whole, which only ever costs
   a light. The plural is here so 창업자들을 and 창업자 meet. */
const KO_TAILS = ['에서는', '에서도', '으로는', '으로도', '이라는', '이라고', '에게서', '한테서', '이라도', '까지', '부터', '처럼', '보다', '에게', '한테', '에서', '으로',
  '이랑', '하고', '라는', '라고', '에는', '에도', '이나', '이란', '들', '은', '는', '이', '가', '을', '를', '의', '에', '도', '와', '과', '로', '만', '랑', '나', '란']
  .sort((a, b) => b.length - a.length);

/* Words that fit any two saves: sharing them connects nothing. */
const KO_FUNCTION = new Set(['이것', '그것', '저것', '이거', '그거', '저거', '이건', '그건', '이게', '그게', '여기', '거기', '저기', '이번', '저번', '그때', '이때', '지금', '오늘', '어제',
  '내일', '요즘', '최근', '우리', '저희', '나는', '내가', '저는', '제가', '너는', '네가', '누가', '누구', '무엇', '뭔가', '무슨', '어떤', '어느', '이런', '그런', '저런', '모든', '모두',
  '다른', '같은', '같이', '함께', '서로', '그냥', '진짜', '정말', '너무', '아주', '매우', '많이', '조금', '약간', '가장', '제일', '계속', '다시', '아직', '이미', '바로', '항상', '늘',
  '자주', '가끔', '그리고', '그래서', '그러나', '하지만', '그런데', '그러니까', '그래도', '또는', '혹은', '때문', '대한', '대해', '위해', '위한', '통해', '관한', '관해', '있다', '없다',
  '있는', '없는', '있어', '없어', '있었', '없었', '하는', '하던', '했던', '하다', '한다', '했다', '해서', '하고', '하면', '하지', '되는', '된다', '됐다', '같다', '이다', '아니',
  '아니다', '그렇게', '이렇게', '저렇게', '어떻게', '얼마나', '사진', '이미지', '스크린샷', '링크', '저장', '하나', '정도', '경우', '부분', '때는', '것이', '것을', '것은', '거의']);
const EN_FUNCTION = new Set(['the', 'and', 'for', 'this', 'that', 'these', 'those', 'with', 'from', 'about', 'your', 'yours', 'they', 'them', 'their', 'there', 'here',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'whose', 'why', 'how', 'have', 'has', 'had', 'having', 'just', 'like', 'into', 'onto', 'some', 'any', 'more',
  'most', 'much', 'many', 'very', 'really', 'also', 'only', 'still', 'again', 'another', 'other', 'others', 'one', 'ones', 'two', 'its', 'it', 'you', 'are', 'was', 'were',
  'been', 'being', 'not', 'all', 'but', 'out', 'new', 'good', 'nice', 'great', 'can', 'could', 'would', 'should', 'will', 'shall', 'may', 'might', 'must', 'does', 'did',
  'doing', 'done', 'than', 'then', 'them', 'too', 'our', 'ours', 'his', 'her', 'hers', 'him', 'she', 'who', 'get', 'gets', 'got', 'make', 'makes', 'made', 'thing',
  'things', 'something', 'anything', 'everything', 'nothing', 'someone', 'anyone', 'everyone', 'way', 'ways', 'lot', 'lots', 'over', 'under', 'after', 'before', 'because',
  'since', 'until', 'each', 'every', 'both', 'either', 'neither', 'same', 'such', 'own', 'even', 'ever', 'never', 'always', 'often', 'now', 'today', 'off', 'per',
  'via', 'yet', 'let', 'say', 'says', 'said', 'see', 'saw', 'seen', 'use', 'used', 'using', 'want', 'wants', 'need', 'needs', 'know', 'knows', 'think', 'thinks',
  'photo', 'picture', 'image', 'screenshot', 'post', 'link', 'page', 'video', 'text', 'saved', 'save', 'saves', 'note', 'notes', 'don', 'isn', 'aren', 'wasn', 'didn']);

/** What a word may be matched by. Korean: the eojeol, and the eojeol with
    one or two listed tails off, each still two syllables at least. English:
    the lowercased word, and without a possessive or a plural s. */
function keysOf(raw: string): string[] {
  if (HANGUL.test(raw)) {
    const keys: string[] = [];
    let word = raw;
    for (let turn = 0; turn < 3; turn += 1) {
      if (hangulCount(word) >= LIT_MIN_HANGUL && !KO_FUNCTION.has(word)) keys.push(word);
      const tail = KO_TAILS.find(one => word.length > one.length && word.endsWith(one));
      if (!tail) break;
      word = word.slice(0, -tail.length);
    }
    /* A function word under its particle (우리는, 그때의) is one all the way down. */
    return KO_FUNCTION.has(word) || keys.some(key => KO_FUNCTION.has(key)) ? [] : keys;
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

/** The part of a token a key covers: a Korean key is the eojeol's start
    (its particle stays unlit), an English word is lit whole. */
function coverOf(displayed: string, token: Token, key: string): LitSpan | null {
  const end = HANGUL.test(token.raw) ? token.start + key.length : token.end;
  return cleanEdges(displayed, token.start, end) ? span(displayed, token.start, end) : null;
}

/** In reading order, with spans that only whitespace separates joined into
    one phrase, and at most `LIT_MAX_SPANS` of them. */
function settle(displayed: string, spans: LitSpan[]): LitSpan[] {
  const ordered = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const joined: LitSpan[] = [];
  for (const next of ordered) {
    const last = joined[joined.length - 1];
    if (last && next.start <= last.end) { if (next.end > last.end) joined[joined.length - 1] = span(displayed, last.start, next.end); continue; }
    if (last && /^\s+$/u.test(displayed.slice(last.end, next.start))) { joined[joined.length - 1] = span(displayed, last.start, next.end); continue; }
    joined.push(next);
  }
  /* The longest say the most; shown in reading order. */
  const weight = (one: LitSpan) => hangulCount(one.text) * 2 + latinCount(one.text);
  return [...joined].sort((a, b) => weight(b) - weight(a) || a.start - b.start).slice(0, LIT_MAX_SPANS).sort((a, b) => a.start - b.start);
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
  for (const token of right) for (const key of token.keys) if (!inRight.has(key)) inRight.set(key, token);
  /* Each shared word once: its longest key, where it first stands in `a`. */
  const shared = new Map<string, { key: string; left: Token; right: Token }>();
  for (const token of left) {
    const key = token.keys.find(one => inRight.has(one));
    if (key && !shared.has(key)) shared.set(key, { key, left: token, right: inRight.get(key)! });
  }
  const weight = (key: string) => hangulCount(key) * 2 + latinCount(key);
  const chosen = [...shared.values()].sort((x, y) => weight(y.key) - weight(x.key) || x.left.start - y.left.start).slice(0, LIT_MAX_SPANS * 2);
  const litA: LitSpan[] = [], litB: LitSpan[] = [];
  for (const one of chosen) {
    const inA = coverOf(a, one.left, one.key), inB = coverOf(b, one.right, one.key);
    if (inA && inB && longEnough(inA.text) && longEnough(inB.text)) { litA.push(inA); litB.push(inB); }
  }
  if (!litA.length) return none;
  return { a: settle(a, litA), b: settle(b, litB) };
}

/* ═══ LINE: WHAT THE STORED WHY NAMES IN A SAVE ═════════════════════════ */

const LINE_FILLER_KO = /^(?:있|없|같|하는|하던|했던|되는|그리고|모두|둘|함께|너무|정말|다른|이런|그런|어떤|이번|그때|여기|거기|서로|닮|비슷)/u;

/** The concrete words of `line` that stand in `displayed`, as spans of it.
    The same test the link was held to (`wordsFrom`), on the text shown. */
export function namedSpans(displayed: string, line: string): LitSpan[] {
  if (!displayed || !line) return [];
  const scan = displayed.slice(0, LIT_SCAN_CHARS);
  const found: LitSpan[] = [];
  for (const word of new Set(wordsFrom(line.slice(0, 400), scan))) {
    if (HANGUL.test(word)) {
      if (LINE_FILLER_KO.test(word)) continue;
      /* The longest start of the line's word that the save holds, down to
         two syllables: the line may carry a particle the save does not. */
      for (let length = word.length; length >= LIT_MIN_HANGUL; length -= 1) {
        const stem = word.slice(0, length);
        if (hangulCount(stem) < LIT_MIN_HANGUL || KO_FUNCTION.has(stem)) break;
        const at = wordStart(scan, stem);
        if (at < 0) continue;
        if (cleanEdges(displayed, at, at + stem.length)) found.push(span(displayed, at, at + stem.length));
        break;
      }
      continue;
    }
    const plain = word.toLowerCase().replace(/['’]s$/u, '');
    if (EN_FUNCTION.has(plain) || latinCount(plain) < LIT_MIN_LATIN) continue;
    const match = new RegExp(`(?<![\\p{L}\\p{N}])${plain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').exec(scan);
    if (match && cleanEdges(displayed, match.index, match.index + match[0].length)) found.push(span(displayed, match.index, match.index + match[0].length));
  }
  return settle(displayed, found);
}

/** Where `stem` begins a word of `text`, else where it stands at all. */
function wordStart(text: string, stem: string): number {
  for (let from = 0; ; ) {
    const at = text.indexOf(stem, from);
    if (at < 0) break;
    if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!)) return at;
    from = at + 1;
  }
  return text.indexOf(stem);
}

/* ═══ A PAIR, AND A GROUP ═══════════════════════════════════════════════ */

export interface LitSide {
  /** The exact string the web displays for this save; offsets index it. */
  displayed: string;
  /** False for words nobody wrote or saved (a machine's description of a
      picture): they may be named by a stored line, never matched by code. */
  matchable?: boolean;
}

export interface LitPair { own: LitSpan[]; earlier: LitSpan[]; from: LitSource | null }

/**
 * What to light in a pair of saves: what the stored line names in both, else
 * the words they share, else nothing. Both sides or neither.
 */
export function litPair(own: LitSide, earlier: LitSide, line?: string | null): LitPair {
  if (line) {
    const inOwn = namedSpans(own.displayed, line), inEarlier = namedSpans(earlier.displayed, line);
    if (inOwn.length && inEarlier.length) return { own: inOwn, earlier: inEarlier, from: 'line' };
  }
  if (own.matchable !== false && earlier.matchable !== false) {
    const shared = overlapSpans(own.displayed, earlier.displayed);
    if (shared.a.length && shared.b.length) return { own: shared.a, earlier: shared.b, from: 'overlap' };
  }
  return { own: [], earlier: [], from: null };
}

/**
 * What to light in each of the two or three saves a statement stands on.
 * A save's stored quote, found verbatim, is lit first; then the words it
 * shares with another save of the group, while it has room. A save with
 * neither carries nothing.
 */
export function litGroup(saves: ReadonlyArray<LitSide & { quote?: string | null }>): Array<{ lit: LitSpan[]; from: LitSource | null }> {
  const out = saves.map(save => { const quoted = quoteSpan(save.displayed, save.quote); return { lit: quoted ? [quoted] : [], from: quoted ? 'quote' as LitSource : null }; });
  const group = saves.slice(0, 6);
  for (let i = 0; i < group.length; i += 1) for (let j = i + 1; j < group.length; j += 1) {
    if (group[i]!.matchable === false || group[j]!.matchable === false) continue;
    const shared = overlapSpans(group[i]!.displayed, group[j]!.displayed);
    for (const [at, spans] of [[i, shared.a], [j, shared.b]] as const) {
      if (!spans.length) continue;
      const before = out[at]!;
      /* The quote keeps its place; shared words take what room is left. */
      const fitting = spans.filter(next => before.lit.every(held => next.end <= held.start || next.start >= held.end)).slice(0, LIT_MAX_SPANS - before.lit.length);
      if (!fitting.length) continue;
      out[at] = { lit: [...before.lit, ...fitting].sort((x, y) => x.start - y.start), from: before.from ?? 'overlap' };
    }
  }
  return out;
}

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
