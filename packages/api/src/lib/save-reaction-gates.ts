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
 *     the save. A month is never said ("since October" cannot be checked
 *     against the person's calendar), and a season only in the words code
 *     gave a cited save (`seasons.ts`), or copied from the save itself.
 *     "Again" with nothing cited, or "your first one" when earlier saves
 *     exist, is unsupported. Such a SENTENCE is dropped; the rest may stand.
 *   - Its language: the person's own words decide (caption, answers), else
 *     their preferred language; never the words in a picture or on a page.
 *
 * Every "the save says this word too" exemption matches on word boundaries
 * (keynote does not unlock note, 노트북 does not unlock 노트, second-hand
 * does not unlock second).
 */

import { madeUpAddress } from "./made-up-address.js";
import { SENSITIVE_TRAIT_TERMS } from "./sensitive-inference.js";

export interface SaveReactionGateContext {
  /** The save's own words and what was read off it (`saveGround`). */
  ground: string;
  /** The person's own words only (caption, answers), for the language
      check; defaults to `ground`. Empty: the preferred language decides. */
  voice?: string;
  preferredLocale?: 'en-US' | 'ko-KR';
  /** The recent saves offered to the model, with the day each was saved. */
  recent: Array<{ id: string; savedOn: string; excerpt?: string; ago?: { en: string; ko: string }; season?: { en: string; ko: string } }>;
  /** Older saves offered as echoes (`save-echoes.ts`), with how long ago
      each was saved, in the only words the line may use to say so. */
  echoes?: Array<{ id: string; excerpt?: string; ago: { en: string; ko: string }; season?: { en: string; ko: string }; cameBack?: boolean }>;
  /** Saves this profile made before this one; defaults to `recent.length`. */
  earlierCount?: number;
}
export interface GatedSaveReaction { line: string; connectsTo: string[] }

/** 110 until 2026-12-28: a thought with its reason said straight needs a
    little more, and squeezing it was why reactions were unclear
    (docs/goals/lines-worth-reading.md, round two). Three short lines on a phone. */
export const SAVE_REACTION_MAX_EN = 150;
export const SAVE_REACTION_MAX_KO = 80;

const HANGUL = /[가-힣]/gu;
const LATIN = /[A-Za-z]/g;
export const hangulShare = (text: string) => {
  const ko = text.match(HANGUL)?.length ?? 0, en = text.match(LATIN)?.length ?? 0;
  return ko + en ? ko / (ko + en) : 0;
};
export const letters = (text: string) => (text.match(HANGUL)?.length ?? 0) + (text.match(LATIN)?.length ?? 0);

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
export const BANNED_WORDS = /(?<![\p{L}\p{N}'’-])(?:notes?|signals?|memory)(?![\p{L}\p{N}'’-])|영감|시그널|신호|노트|간직|리뷰|당신|메모리/giu;
/** Whether `text` names a sensitive trait in a word the person's own
    material does not use. The person's words may be said back; a conclusion
    may not be drawn. */
export function namesUnsaidTrait(text: string, ground: string): boolean {
  for (const m of text.matchAll(SENSITIVE_TRAIT_TERMS)) if (!saysWord(ground, m[0])) return true;
  return false;
}
/* The formal question is ㅂ니까 (합니까, 있습니까). "~으니까" is the plain
   "because" and is welcome (2026-12-28): only a syllable closed by ㅂ before it is formal. */
const CLOSED_BY_B = Array.from({ length: (0xD7A4 - 0xAC00) / 28 }, (_, at) => String.fromCharCode(0xAC00 + at * 28 + 17)).join('');
export const FORMAL_KO = new RegExp(`니다(?=[\\s.?!,]|$)|[${CLOSED_BY_B}]니까(?=[\\s.?!]|$)`, 'u');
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
export function hasContentWord(anchor: string): boolean {
  return (anchor.match(/[\p{L}\p{N}'’]+/gu) ?? []).some(token => {
    if (/[가-힣]/u.test(token)) { const stem = koStem(token); return stem.length >= 2 && !KO_STOP.has(stem); }
    const word = token.toLowerCase().replace(/['’]s$/u, '');
    return /\p{L}/u.test(word) && word.length >= 3 && !STOP.has(word);
  });
}

/* WORDS ANY SAVE MIGHT HOLD (2026-12-28). "Maybe you could give yourself more
   time this week." shares "time" with a potter's save and says nothing about
   it. A line is about a save only through a word that is not one of these.
   Tested on the stem in Korean, on the plain word in English. */
const COMMON = new Set(('time times week weeks month months year years today tomorrow tonight yesterday night nights morning evening afternoon weekend hour hours minute minutes day days '
  + 'people person someone anyone everyone nobody everybody friend friends place places home house work works working worked life world money help idea ideas reason question questions answer answers part side kind sort way ways name word words '
  + 'make makes made making take takes took taking give gives gave giving have having come comes came coming going gone goes went want wants wanted need needs needed know knows knew think thinks thought feel feels felt look looks looked looking find finds found keep keeps kept start starts started starting stop stops stopped '
  + 'said says tell tells told talk talked asks asked asking show shows showed seem seems seemed turn turns tried trying call called left leave leaves stay stays stayed live lives living love loves loved liked wish hope hopes better best worse worst little long short small large great real right wrong hard easy full free early late first last next same different other others each every both many much most least less enough even ever never always often sometimes maybe perhaps '
  + 'before after while during until since because though although instead through over under around between without within back down away here everything anything nothing whole alone together myself yourself himself herself themselves ourselves '
  + 'its him her his she who how why too off own any few may can did has had get got put let see saw say use try ask day way now yet ago set two old big bad our end lot bit job yes nor per '
  + 'will would could should might must been being were does done didn doesn don isn wasn aren couldn wouldn shouldn whose whom then than well much soon once twice').split(' '));
const COMMON_KO = new Set(('시간 오늘 내일 어제 이번 다음 지난 이번주 다음주 주말 아침 저녁 오전 오후 하루 매일 요즘 지금 나중 처음 마지막 언제 항상 자주 가끔 계속 다시 이제 벌써 아직 '
  + '사람 사람들 친구 자기 자신 우리 모두 누구 누군가 혼자 같이 함께 서로 여기 거기 어디 이런 저런 그런 어떤 무슨 모든 다른 같은 '
  + '생각 마음 기분 느낌 이유 방법 얘기 이야기 문제 부분 정도 경우 하나 조금 많이 정말 진짜 너무 아주 가장 제일 먼저 그냥 바로 때문 대신 동안 사이 '
  + '있는 있어 있을 있다 있었 없는 없어 없이 없다 하는 하고 하면 해서 해야 했다 했어 하지 되는 되고 되면 돼서 됐다 싶은 싶다 싶어 좋은 좋다 좋아 좋을 크게 작은 새로 새로운 오래 '
  + '보면 봤다 보고 보는 가는 가서 가고 갔다 오는 와서 왔다 말하 말해 말이 할지 할까 일이 것도 수도 때는 때도').split(' '));
/* One syllable is a real word often enough (국, 빵, 차), and these are not. */
const COMMON_KO_ONE = new Set([...'것거게수때말일날집나너저그이더안못좀잘다또왜곳분번년월시줄데뿐등앞뒤속중전후뭐내제한두세네그온몇양']);
/* A KOREAN VERB CHANGES ITS END, NOT ITS WORD (2026-12-28): a save that is
   one word ("졸리다") or asks itself something ("전과할까") was answered with
   "졸리면", "전과할지", and the line was refused, after a second ask, for not
   using the save's word. Two syllables the same, and only an ending apart. */
function sameVerb(own: string, said: string): boolean {
  let same = 0;
  while (same < own.length && same < said.length && own[same] === said[same]) same += 1;
  return same >= 2 && own.length - same <= 2 && said.length - same <= 2 && !COMMON_KO.has(own) && !COMMON_KO.has(own.slice(0, same)) && !KO_STOP.has(own.slice(0, same));
}

/** Whether `text` uses a word of the save that would not fit any save. */
export function saysSomethingOfItsOwn(text: string, ground: string): boolean {
  const stems = new Set((ground.match(/[가-힣]+/gu) ?? []).map(koStem));
  return (text.match(/[\p{L}\p{N}'’]+/gu) ?? []).some(token => {
    if (/[가-힣]/u.test(token)) {
      const stem = koStem(token);
      if (stem.length === 1) return stems.has(stem) && !COMMON_KO_ONE.has(stem);
      if (KO_STOP.has(stem) || COMMON_KO.has(stem) || COMMON_KO.has(token)) return false;
      return ground.includes(stem) || [...stems].some(own => sameVerb(own, stem));
    }
    const word = token.toLowerCase().replace(/['’]s$/u, '');
    return /\p{L}/u.test(word) && word.length >= 3 && !STOP.has(word) && !COMMON.has(word) && saysWord(ground, word);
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
/* A season named ("in the spring", 봄에). "fall" is left out: it is far
   more often a verb. Said only with the words code chose for a cited save,
   or when the save itself names that season. */
const SEASON = /\b(?:spring|summer|autumn|winter)\b|(?<![가-힣])(?:봄|여름|가을|겨울)(?:에|이|은|의|을|부터|까지|날)?(?![가-힣])/giu;
const RECURS = /\banother\b|\bagain\b|\bonce more\b|\bkeeps? (?:coming|showing) (?:back|up)\b|(?<![가-힣])또(?![가-힣])|다시|이번에도/iu;

/* A distance back in time ("months ago", "last spring", 몇 달 전). Said
   only with the words code chose for a cited echo, or copied from the save:
   a model's own "a year ago" is a date it does not have. */
export const AGO = /\b(?:(?:days?|weeks?|months?|years?|a while|ages)\s+ago|last\s+(?:week|month|year|spring|summer|autumn|fall|winter)|back in (?:the (?:day|spring|summer|autumn|fall|winter)|spring|summer|autumn|fall|winter|january|february|march|april|may|june|july|august|september|october|november|december|\d+)|long ago)\b|(?:주|달|개월|년|해)\s*(?:쯤|도\s*더)?\s*전|지난\s*(?:주|달|해|봄|여름|가을|겨울)|오래\s*전/iu;

/* A distance between two saves ("a few weeks after the baker"): when they
   were saved is not what they are about, and is not the line's to say. */
export const TIME_APART = /\b(?:a|an|one|two|three|few|several|couple of) (?:days?|weeks?|months?|years?) (?:after|before|later|earlier)\b|(?:하루|이틀|사흘|며칠|몇 ?주|몇 ?달) ?(?:만에|뒤|후)/iu;

/* "It came back" claims a return: a forgetting, then the subject again
   (`cameBack` in save-echoes.ts). Said only of a cited echo that did. */
const RETURN_CLAIM = /\b(?:came|comes|is|it's|its) back\b|\bback again\b|\breturn(?:s|ed|ing)?\b|돌아왔|돌아온|돌아와/iu;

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
  const judged = judgeSaveReaction(result, context);
  return 'refused' in judged ? null : judged;
}

/** Why a line was refused: a code, never its words, so the refusals can be
    counted without keeping what the model wrote. */
export type SaveReactionRefusal = 'empty' | 'dash' | 'stock_phrase' | 'formal_ko' | 'banned_word' | 'anchor' | 'uncited_save'
  | 'nothing_left' | 'too_long' | 'wrong_language' | 'anchor_unused';

export function judgeSaveReaction(result: { line: string; anchor?: string; connectsTo: string[] }, context: SaveReactionGateContext): GatedSaveReaction | { refused: SaveReactionRefusal } {
  const no = (refused: SaveReactionRefusal) => ({ refused });
  let line = result.line.replace(/\s+/g, ' ').trim().replace(/^["“'‘](.*)["”'’]$/u, '$1').trim();
  const anchor = (result.anchor ?? '').replace(/\s+/g, ' ').trim().replace(/^["“'‘](.*)["”'’]$/u, '$1').trim();
  if (!line) return no('empty');
  if (DASH.test(line)) return no('dash');
  if (UUID.test(line) || HOROSCOPE.test(line) || GENERIC.test(line) || GENERIC_KO.test(line)) return no('stock_phrase');
  if (FORMAL_KO.test(line)) return no('formal_ko');
  for (const m of line.matchAll(BANNED_WORDS)) if (!saysWord(context.ground, m[0])) return no('banned_word');
  /* A word that names a sensitive trait is theirs to say, never the line's
     to conclude (`sensitive-inference.ts`): only when the save says it. */
  if (namesUnsaidTrait(line, context.ground)) return no('banned_word');
  /* Nor an address nobody gave it: this save's own, or a cited one's, may be said. */
  if (madeUpAddress(line, [context.ground, ...[...context.recent, ...context.echoes ?? []].map(row => row.excerpt ?? '')])) return no('banned_word');

  /* The anchor: from the save, about something, one to four words. */
  if (!anchor || anchor.split(' ').length > 4 || !saysWord(context.ground, anchor) || !hasContentWord(anchor)) return no('anchor');

  const offered = new Set([...context.recent, ...context.echoes ?? []].map(row => row.id.toLowerCase()));
  const cited = [...new Set(result.connectsTo.map(id => id.toLowerCase()))];
  if (cited.some(id => !offered.has(id))) return no('uncited_save');
  /* The words for when, of each echo the line cites. */
  const citedAgo = [...context.recent, ...context.echoes ?? []].filter(row => row.ago && cited.includes(row.id.toLowerCase()))
    .flatMap(row => [row.ago!.en, row.ago!.ko]).map(words => words.toLowerCase());
  const citedReturn = (context.echoes ?? []).some(row => row.cameBack && cited.includes(row.id.toLowerCase()));
  const citedSeasons = [...context.recent, ...context.echoes ?? []].filter(row => row.season && cited.includes(row.id.toLowerCase()))
    .flatMap(row => [row.season!.en, row.season!.ko]).map(words => words.toLowerCase());
  const saysCitedAgo = (sentence: string) => [...citedAgo, ...citedSeasons].some(words => sentence.toLowerCase().includes(words));
  const seasonsUnsupported = (sentence: string) => [...sentence.matchAll(SEASON)].some(m => !saysWord(context.ground, m[0].replace(/[에이은의을날]$|부터$|까지$/u, ''))
    && !citedSeasons.some(words => sentence.toLowerCase().includes(words) && words.includes(m[0].toLowerCase().replace(/[에이은의을날]$|부터$|까지$/u, ''))));
  const total = cited.length + 1;
  const earlier = context.earlierCount ?? context.recent.length;

  const spoken = sentences(line), kept = spoken.filter(sentence => {
    if (countsIn(sentence).some(({ token, n, strict }) => !saysWord(context.ground, token)
      && !(n === total || !strict && cited.length > 0 && n === cited.length))) return false;
    if (monthsIn(sentence).some(token => !saysWord(context.ground, token))) return false;
    if (seasonsUnsupported(sentence)) return false;
    if (AGO.test(sentence) && !saysCitedAgo(sentence) && !AGO.test(context.ground)) return false;
    if (RETURN_CLAIM.test(sentence) && !citedReturn && !RETURN_CLAIM.test(context.ground)) return false;
    if (!cited.length && RECURS.test(sentence) && !RECURS.test(context.ground)) return false;
    /* "Your first one about X" is true only of a first save. */
    if (FIRST_CLAIM.test(sentence) && !FIRST_CLAIM.test(context.ground) && earlier > 0) return false;
    /* NUMERALS NEVER (founder law): counts are words ("the third", 세 번째).
       A digit stands only inside a quoted span copied from the save. */
    const unquoted = sentence.replace(QUOTED, span => saysWord(context.ground, span.slice(1, -1)) ? '' : span);
    if (/\p{Nd}/u.test(unquoted)) return false;
    return true;
  });
  /* A later sentence leans on the first ("... 물어보면 어때요? 자리가 많으면 ...
     으니까요."). With the first cut, what is left is a reason for nothing. */
  if (kept[0] !== spoken[0]) return no('nothing_left');
  line = kept.join(' ');
  if (line.length < 4) return no('nothing_left');
  /* What it cites stays cited only while a kept sentence still says so (a
     recurrence, a count, when an echo was saved, or a word of that save's
     own: the thought joins the two, 2026-12-28); a dropped "the third" takes
     its citations too. */
  const connected = cited.length > 0 && kept.some(sentence => RECURS.test(sentence) || countsIn(sentence).length > 0 || saysCitedAgo(sentence));

  const said = [...context.recent, ...context.echoes ?? []];
  const named = cited.filter(id => { const row = said.find(each => each.id.toLowerCase() === id); return Boolean(row?.excerpt && (wordsFrom(line, row.excerpt).length || shortWordsFrom(line, row.excerpt, context.ground).length)); });

  const korean = lineIsKorean(line, anchor);
  if (line.length > (korean ? SAVE_REACTION_MAX_KO : SAVE_REACTION_MAX_EN)) return no('too_long');
  /* THE PERSON'S LANGUAGE, NOT THE PICTURE'S: the words in a screenshot or
     on a page are someone else's. Their own words decide when there are
     enough to tell; otherwise their preferred language does. */
  const voice = context.voice ?? context.ground;
  if (letters(voice) >= 6) {
    const share = hangulShare(voice);
    if (share > 0.5 && !korean) return no('wrong_language');
    if (share < 0.05 && korean) return no('wrong_language');
  } else if (context.preferredLocale && korean !== (context.preferredLocale === 'ko-KR')) return no('wrong_language');
  /* The anchor is in the line (a plural or a compound will do: "chairs",
     "one-chair"; since 2026-12-28 a word of the save that belongs to it is
     enough, so a line about 옆집 is not lost because its anchor was 반가웠음), or
     the line translates it into the person's language. */
  if (!lineUsesAnchor(line, anchor) && !saysSomethingOfItsOwn(line, context.ground) && korean === (hangulShare(anchor) > 0.5)) return no('anchor_unused');
  return { line, connectsTo: connected ? cited : named };
}

/* ═══ ONE QUESTION, OR NONE (founder, 2026-12-06) ════════════════════════
 *
 * "right after saving only if it is high quality question (dont ask if not
 * high quality). also no penalization for not saving." The research behind
 * the shape (docs/craft/ambition-as-data-research.md): a question is worth
 * its interruption only when it tells apart readings the save alone cannot
 * (expected information gain), one-press options are answered far more
 * often than open ones, and the generic "why did you save this" is the
 * survey the founder already rejected (2026-11-26). So the model asks only
 * when its readings diverge, and this gate refuses anything short of a
 * concrete, contrastive question with two or three distinct options. A
 * refused question is simply not asked: the line still stands.
 */
export const SAVE_REACTION_ASK_MAX_EN = 80;
export const SAVE_REACTION_ASK_MAX_KO = 56;
export const SAVE_REACTION_OPTION_MAX = 36;

/* The survey and the open door: questions that would fit any save. */
export const GENERIC_ASK = /\bwhy (?:did|do) you (?:save|keep|like|pick|choose)\b|\bwhat (?:made|makes|drew|draws|caught|catches)\b|\bwhat do you (?:think|feel|like)\b|\bmake(?:s)? you feel\b|\bhow (?:does|did|do)\b[^?]*\bmake you\b|\b(?:matter|mean) (?:to|for) you\b|\btell me (?:more|about)\b|\bwhat about (?:it|this|that)\b|\bwhy (?:this|that|it)\b|\bwhat stood out\b|왜 저장|왜 골랐|어떤 (?:느낌|점이|부분이)|무엇이 (?:좋|끌)|뭐가 (?:좋|끌)|더 (?:말해|얘기해|이야기해)|어땠어요/iu;
/* What an option may not be: our own escape, or no reading at all. */
const NON_OPTION = /^(?:something else|other|others|none|neither|both|all of (?:them|it)|not sure|i don'?t know|기타|다른 거|둘 다|모두|없음|모르겠어요)[.!]*$/iu;

/** The content words of `text` that are really in `ground`, as written
    there (a Korean word may carry a particle in either). */
export function wordsFrom(text: string, ground: string): string[] {
  return (text.match(/[\p{L}\p{N}'’]+/gu) ?? []).filter(token => {
    if (/[가-힣]/u.test(token)) { const stem = koStem(token); return stem.length >= 2 && !KO_STOP.has(stem) && ground.includes(stem); }
    const word = token.toLowerCase().replace(/['’]s$/u, '');
    return /\p{L}/u.test(word) && word.length >= 4 && !STOP.has(word) && saysWord(ground, word);
  });
}
/* What is left of a verb or of 가을, 마을, 노을 once a particle is taken off, and is no word. */
const NOT_ONE_KO = new Set([...'가오보사쓰자타주하되두서지크마노']);
/** Korean words of ONE syllable (국, 눈, 책) that `text` takes from this save and
    not from the `other`: the same syllable in both may be two words (눈 is an eye
    and snow). Found on a first day, 2026-12-29: a thought that named the earlier
    inspiration only by its soup stood alone, with no way to see the two together. */
export function shortWordsFrom(text: string, ground: string, other: string): string[] {
  const stems = (value: string) => (value.match(/[가-힣]+/gu) ?? []).map(koStem), own = new Set(stems(ground)), theirs = new Set(stems(other));
  return stems(text).filter(stem => stem.length === 1 && own.has(stem) && !theirs.has(stem) && !COMMON_KO_ONE.has(stem) && !NOT_ONE_KO.has(stem));
}
/** Whether `text` names at least one content word that is in the save. */
const namesSomethingFrom = (text: string, ground: string) => wordsFrom(text, ground).length > 0;

function cleanPart(value: string): string {
  return value.replace(/\s+/g, ' ').trim().replace(/^["“'‘](.*)["”'’]$/u, '$1').trim();
}

export function plainEnough(text: string, ground: string): boolean {
  if (!text || DASH.test(text) || UUID.test(text) || HOROSCOPE.test(text) || FORMAL_KO.test(text) || /\p{Nd}/u.test(text)) return false;
  for (const m of text.matchAll(BANNED_WORDS)) if (!saysWord(ground, m[0])) return false;
  if (namesUnsaidTrait(text, ground)) return false;
  return !/\p{Extended_Pictographic}/u.test(text);
}

/**
 * The question as it may be asked, or null. Pure. `line` is the gated line
 * it would follow: a line that already asks something gets no second question.
 */
export function gateSaveReactionAsk(ask: { question: string; options: string[] } | null | undefined,
  context: { ground: string; line: string; anchor?: string }): { question: string; options: string[] } | null {
  if (!ask) return null;
  if (/[?？]\s*$/u.test(context.line)) return null;
  const question = cleanPart(ask.question);
  if (!/[?？]$/u.test(question) || madeUpAddress([question, ...ask.options].join(' '), [context.ground]) || !plainEnough(question, context.ground) || GENERIC_ASK.test(question)) return null;
  const korean = lineIsKorean(question, context.anchor ?? '');
  if (korean !== lineIsKorean(context.line, context.anchor ?? '')) return null;
  if (question.length > (korean ? SAVE_REACTION_ASK_MAX_KO : SAVE_REACTION_ASK_MAX_EN)) return null;
  /* Concrete: it names something that is in the save, or the anchor the
     line was about (translated or not). */
  const anchor = cleanPart(context.anchor ?? '');
  if (!namesSomethingFrom(question, context.ground) && !(anchor && (lineUsesAnchor(question, anchor) || korean !== (hangulShare(anchor) > 0.5)))) return null;

  const options: string[] = [];
  for (const raw of ask.options) {
    const option = cleanPart(raw).replace(/[.!]+$/u, '');
    if (!option || option.length > SAVE_REACTION_OPTION_MAX || /[?？]/u.test(option) || NON_OPTION.test(option) || !plainEnough(option, context.ground)) return null;
    if (lineIsKorean(option, anchor) !== korean && letters(option) >= 4) return null;
    const folded = option.toLocaleLowerCase();
    /* Distinct readings: no duplicate, and none merely inside another. */
    if (options.some(kept => { const other = kept.toLocaleLowerCase(); return other === folded || other.includes(folded) || folded.includes(other); })) return null;
    options.push(option);
  }
  return options.length >= 2 && options.length <= 3 ? { question, options } : null;
}
