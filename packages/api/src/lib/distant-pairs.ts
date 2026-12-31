/**
 * DISTANT SAVES THAT MEET (insight goal, phase 4, 2026-11-28).
 *
 * The live eval's readings connected saves, but mostly saves from the same
 * day and the same part of a life. The truths a perceptive friend sees are
 * further apart: a teacher who writes "show, don't tell" on every rubric
 * while his family never says anything out loud; a father's "밥 먹었어?" as
 * how he says love, and the son answering the same way months later; a nurse
 * whose hands hold a 900 g baby steady while she doubts herself. Related-save
 * retrieval finds near-duplicates (similarity of about 0.75 or more) and the
 * writer reads saves grouped by signal, so two saves like these rarely meet.
 *
 * This picks them deliberately. From a bounded pool of the person's saves it
 * finds pairs and triads that are FAR apart in context (behind different
 * signals, different categories, low embedding similarity when vectors
 * exist, otherwise few shared words) and/or FAR apart in time (weeks to
 * months), yet share one concrete hook: a repeated phrase, a rare word
 * (Korean stems included), the same object, a mirrored action, or the same
 * register (both a question, both someone's words quoted).
 *
 * SOMEBODY IN BOTH IS NOT A HOOK (2026-12-29). "아빠한테 맞았다" and "아빠한테
 * 생일 선물 고르기" share a father and nothing else, and were put side by side.
 * A person counts only inside a phrase that says more than who (`onlyWho`).
 *
 * Deterministic, cheap, no model call. The hook is a clue for the writer,
 * never the reading: the writer is asked what the group reveals that no
 * single save says, and every downstream gate still applies.
 */
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { attachments, inspirationEmbeddings, inspirations, reflections } from '../db/index.js';
import { effectiveAttachmentStatus, effectiveAttachmentText } from './attachment-material.js';
import type { EmbeddingIndexPolicy } from './embedding-policy.js';
import { cosineSimilarity } from '../scoring/vector.js';
import { embeddingInSpace, readableEmbeddingSpace } from './embedding-provider.js';
import type { getDb } from './db.js';
import { splitImageReading, type SaveMaterial } from './save-material.js';
import { beingRead, listsSayTender, notTender } from './tender.js';
import type { AttachmentType } from '../db/index.js';

type Db = Pick<ReturnType<typeof getDb>, 'select'>;

/** The most recent saves the selector reads. */
export const DISTANT_POOL_LIMIT = 200;
/** Groups handed to the writer. */
export const DISTANT_GROUP_LIMIT = 6;
/** Days apart from which two saves count as far apart in time. */
export const DISTANT_MIN_DAYS = 21;
/** Context distance (0..1) from which two saves count as far apart in context. */
export const DISTANT_MIN_CONTEXT = 0.5;
/** A save may stand in at most this many chosen groups. */
const SAVE_GROUP_LIMIT = 2;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type DistantHookKind = 'phrase' | 'person' | 'word' | 'action' | 'register';

export interface DistantSave {
  id: string;
  createdAt: Date;
  /** The reading's shelf for this save, when it named one. */
  category: string | null;
  /** The person's own words: what they typed, their reflection answers, the
   * transcript of their own voice. Hooks are mined here at full weight. */
  texts: string[];
  /** Words they kept but did not write: the transcribed "Words:" line of a
   * screenshot or photo. Mined at `SEEN_WORDS_WEIGHT`. Never the app's
   * question, a link's page, or a model's description of an image. */
  seen?: string[];
  /** Signals that cover this save and may be cited. Empty: the save can
   * count toward how rare a word is but can never stand in a group. */
  signalIds: string[];
  vector?: readonly number[] | null;
}

export interface DistantGroup {
  saveIds: string[];
  hook: { kind: DistantHookKind; value: string };
  /** Plain, prompt-internal: why these saves were put side by side. */
  reason: string;
  score: number;
  /** Largest gap between the group's saves, in days. */
  daysApart: number;
  /** Smallest context distance between any two of its saves, 0..1. */
  contextDistance: number;
}

/* ------------------------------------------------------------------ words */

const EN_STOP = new Set(`a about above after again against all am an and any are aren't as at be because been before being below
between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further
had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm
i've if in into is isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only or other ought our
ours ourselves out over own same shan't she she'd she'll she's should shouldn't so some such than that that's the their theirs them
themselves then there there's these they they'd they'll they're they've this those through to too under until up very was wasn't we
we'd we'll we're we've were weren't what what's when when's where where's which while who who's whom why why's with won't would
wouldn't you you'd you'll you're you've your yours yourself yourselves just really also still even get got like one thing things
much many every something anything nothing always never ever back way make made know think want today day time now new good`.split(/\s+/u));
/* Function words and fillers that carry no hook. Particles and endings are
   stripped by the stemmer instead. */
const KO_STOP = new Set(['그리고', '그냥', '정말', '너무', '진짜', '이', '그', '저', '것', '수', '등', '나', '내', '저는', '나는', '우리', '오늘',
  '하', '있', '없', '되', '같', '보', '좀', '더', '또', '왜', '뭐', '거', '게', '때', '안', '못', '잘', '다', '이런', '그런', '저런', '어떤',
  '하는', '하고', '해서', '그래서', '근데', '하지만', '그러나', '때문', '처럼', '정도', '많이', '아주', '제', '저희', '너', '니',
  // Pronouns, answers and the commonest verb forms: everyone says them.
  '내가', '니가', '네가', '제가', '나도', '너도', '아니', '아니야', '아냐', '응', '네', '예', '그래', '그거', '이거', '저거', '여기', '거기',
  '있어', '있어요', '있다', '있는', '있고', '없어', '없어요', '없다', '없는', '해요', '했어', '했다', '한다', '하면', '해도', '같아', '같은',
  '생각', '생각만', '생각이', '지금', '이제', '다시', '계속', '그때', '오늘은', '어제', '내일']);
/* 이, 아 and 야 are left out on purpose: they end too many nouns (고양이,
   아이) to strip safely. */
const KO_PARTICLES = ['에서부터', '으로부터', '에게서', '한테서', '에서', '에게', '한테', '께서', '으로', '부터', '까지', '처럼', '보다', '마다',
  '하고', '이랑', '랑', '은', '는', '가', '을', '를', '에', '의', '도', '로', '와', '과', '만', '께'];
/* A strip may leave one syllable only for these common one-syllable nouns
   and verb stems; otherwise the stem keeps at least two (바다, 바지, 사과 and
   사고 stay whole). */
const KO_ONE_SYLLABLE = new Set(['밥', '집', '손', '눈', '물', '몸', '말', '꿈', '길', '일', '돈', '옷', '잠', '술', '빵', '꽃', '산', '책', '차', '비',
  '먹', '쓰', '듣', '들', '잡', '읽', '걷', '묻', '살', '울', '웃', '앉', '놀', '찾', '주', '보']);
const KO_ENDINGS = ['었어요', '았어요', '였어요', '했어요', '습니다', '었니', '았니', '었다', '았다', '였다', '했다', '세요', '어요', '아요', '니다',
  '는다', '었어', '았어', '했어', '어서', '아서', '으면', '면서', '지만', '는데', '었', '았', '였', '했', '겠', '어', '아', '요', '다', '니', '냐',
  '지', '고', '네', '죠', '게', '서', '자', '래', '며'];
const HANGUL = /^[가-힣]+$/u;
const LATIN = /^[a-z][a-z']*$/u;
/* Nouns that end in what looks like an ending (할머니, 아버지, 강아지): once a
   strip reaches one of these, or a person word, nothing more comes off. */
const KO_WHOLE = new Set(['강아지', '송아지', '망아지', '할머니', '어머니', '아버지', '할아버지', '외할머니', '외할아버지', '시어머니', '시아버지',
  '언니', '누나', '형님', '고모', '이모', '삼촌', '조카', '아저씨', '아주머니', '아줌마', '바지', '치마', '모자', '의자', '과자', '가지', '편지', '사과',
  '사고', '바다', '나무', '구두', '머리', '다리', '허리', '자리', '거리', '소리', '우리', '요리', '고기', '아기', '아이', '고양이']);

/** Light, deterministic stemming: English suffixes, Korean particles and endings. */
export function stemToken(token: string): string {
  if (HANGUL.test(token)) {
    let stem = token;
    const strippable = (suffix: string) => {
      // Checked at every stage: a person word or a whole noun keeps its last syllable.
      if (PEOPLE.has(stem) || KO_WHOLE.has(stem)) return false;
      if (!stem.endsWith(suffix) || stem.length <= suffix.length) return false;
      const rest = stem.slice(0, -suffix.length);
      return rest.length >= 2 || KO_ONE_SYLLABLE.has(rest);
    };
    const particle = KO_PARTICLES.find(strippable);
    if (particle) stem = stem.slice(0, -particle.length);
    // Endings stack (먹었어요 = 먹 + 었 + 어요): strip at most twice.
    for (let pass = 0; pass < 2; pass++) {
      const ending = KO_ENDINGS.find(strippable);
      if (!ending) break;
      stem = stem.slice(0, -ending.length);
    }
    return stem;
  }
  let stem = token.replace(/'s$/u, '');
  if (stem.length > 5 && stem.endsWith('ing')) stem = stem.slice(0, -3);
  else if (stem.length > 4 && stem.endsWith('ed')) stem = stem.slice(0, -2);
  else if (stem.length > 4 && /(?:ches|shes|sses|xes)$/u.test(stem)) stem = stem.slice(0, -2);
  else if (stem.length > 3 && stem.endsWith('s') && !stem.endsWith('ss')) stem = stem.slice(0, -1);
  return stem;
}

interface Token { raw: string; stem: string; stop: boolean }

function isStop(raw: string, stem: string): boolean {
  if (/^\d+$/u.test(raw)) return false;
  if (HANGUL.test(raw)) return KO_STOP.has(raw) || KO_STOP.has(stem);
  return EN_STOP.has(raw) || EN_STOP.has(stem) || raw.length < 2;
}

/** Sentences of tokens, each with its stem and whether it is a function word. */
function tokenize(text: string): Token[][] {
  return text.normalize('NFC').replace(/[’‘]/gu, "'").split(/[.!?\n。！？]+/u).map(sentence =>
    // A clock time ("6:40") is one token: the same time kept twice is a hook.
    (sentence.toLowerCase().match(/\d{1,2}:\d{2}|[\p{L}\p{N}']+/gu) ?? [])
      .map(raw => raw.replace(/^'+|'+$/gu, '')).filter(Boolean)
      .map(raw => { const stem = stemToken(raw); return { raw, stem, stop: isStop(raw, stem) }; }))
    .filter(row => row.length);
}

/** A word worth matching alone: long enough to mean something particular. */
const meaningful = (stem: string) => HANGUL.test(stem) ? stem.length >= 2 : LATIN.test(stem) ? stem.length >= 4 : /^\d{1,2}:\d{2}$/u.test(stem);

const PEOPLE = new Set(['mother', 'mom', 'mum', 'father', 'dad', 'son', 'daughter', 'grandmother', 'grandma', 'grandfather', 'grandpa',
  'brother', 'sister', 'wife', 'husband', 'uncle', 'aunt', 'baby', 'child', 'kid', 'student', 'teacher', 'patient', 'friend', 'boss',
  '엄마', '아빠', '어머니', '아버지', '할머니', '할아버지', '아들', '딸', '형', '오빠', '누나', '언니', '동생', '남편', '아내', '아기', '아이',
  '학생', '선생님', '선생', '환자', '친구']);
/* A small lexicon of acts people mirror across contexts. Matched on stems. */
const ACTIONS = new Set(['hold', 'carry', 'write', 'say', 'tell', 'show', 'ask', 'feed', 'cook', 'teach', 'listen', 'watch', 'wait',
  'fix', 'mend', 'keep', 'hand', 'steady', 'answer', 'call', 'eat', 'sing', 'draw', 'build', 'walk', 'run', 'clean', 'pray', 'hug',
  'touch', 'read', 'count', 'measure', 'plant', 'sew', 'apologize', 'thank', 'forgive', 'promise', 'remember', 'forget', 'hide',
  '먹', '말', '쓰', '안아', '보여주', '보여', '기다리', '듣', '가르치', '고치', '들', '잡', '부르', '묻', '대답', '걷', '만들', '그리', '읽', '지키']);

/** One save's hold on a hook: its OWN surface form, and whether it only
 * kept it in a screenshot (`seen`) rather than writing it. */
interface Hook { key: string; kind: DistantHookKind; value: string; weight: number; seen?: boolean }

/* Capitalised words that are never a person's name: days, months, languages,
   common places and brands. A capitalised word the pool also writes in lower
   case ("Square" beside "square") is not a name either. */
const NOT_NAMES = new Set(`monday tuesday wednesday thursday friday saturday sunday january february march april may june july august
september october november december english korean spanish french japanese chinese german italian portuguese
korea seoul busan jeju america usa us uk england london paris tokyo japan china mexico california york brooklyn queens manhattan
texas canada europe asia africa google apple amazon instagram facebook youtube netflix spotify iphone ipad mac kakaotalk kakao naver
tiktok twitter uber lyft starbucks costco target walmart zoom slack whatsapp gmail christmas easter thanksgiving god`.split(/\s+/u));

const HOOK_WEIGHT: Record<DistantHookKind, number> = { phrase: 3, person: 1.8, word: 1.5, action: 1.2, register: 0.6 };
/** Words a person kept in a screenshot but did not write count, more weakly. */
export const SEEN_WORDS_WEIGHT = 0.6;

/* Addresses are not words: a URL or an email address is removed before
   mining, so its path never makes a phrase and its "?" never a question. */
/* Linear time: each alternative may only START where a run of address
   characters starts (negative lookbehinds, not \b), so "a.a.a…" or "a-a-a…"
   is scanned once instead of once per position. */
const ADDRESS = /\b(?:https?:\/\/|www\.)\S+|(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b|(?<![\w.-])[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|io|co|kr|app|dev|edu|gov)(?![\w-])(?:\/\S*)?/giu;
/** Each text is mined from at most this many characters. */
export const HOOK_TEXT_CHARS = 2000;
export function withoutAddresses(text: string): string {
  return text.slice(0, HOOK_TEXT_CHARS).replace(ADDRESS, ' ');
}

/** Every hook one save offers, keyed so two saves sharing a key share the hook. */
function hooksOf(rawOwn: readonly string[], rawSeen: readonly string[] = []): { hooks: Map<string, Hook>; content: Set<string>; lower: Set<string> } {
  const own = rawOwn.map(withoutAddresses);
  const seen = rawSeen.map(withoutAddresses);
  const hooks = new Map<string, Hook>();
  const content = new Set<string>();
  // Words this save writes in lower case, to tell a name from a common noun.
  const lower = new Set<string>();
  for (const text of [...own, ...seen]) for (const word of text.match(/(?<![\p{L}])\p{Ll}[\p{Ll}']*/gu) ?? []) lower.add(word);
  let factor = 1;
  const add = (hook: Hook) => {
    const weighted = { ...hook, weight: hook.weight * factor, seen: factor < 1 };
    const prior = hooks.get(hook.key);
    if (!prior || prior.weight < weighted.weight) hooks.set(hook.key, weighted);
  };
  const sources = [...own.map(text => ({ text, factor: 1 })), ...seen.map(text => ({ text, factor: SEEN_WORDS_WEIGHT }))];
  for (const { text, factor: weight } of sources) {
    factor = weight;
    for (const sentence of tokenize(text)) {
      for (const token of sentence) if (!token.stop) content.add(token.stem);
      // Phrases: 2 to 4 consecutive stems carrying at least two content
      // words, so "watch what happens" and "밥 먹었어" match while "in the
      // morning" never does.
      for (let n = 2; n <= 4; n++) {
        for (let start = 0; start + n <= sentence.length; start++) {
          const run = sentence.slice(start, start + n);
          // Numbers alone (times, counts) never make a phrase: "6 40" is a clock.
          if (run.filter(token => !token.stop && !/^[\d:]+$/u.test(token.raw)).length < 2) continue;
          if (run[0]!.stop || run[n - 1]!.stop) continue;
          add({ key: `phrase:${run.map(token => token.stem).join(' ')}`, kind: 'phrase',
            value: run.map(token => token.raw).join(' '), weight: HOOK_WEIGHT.phrase + 0.4 * (n - 2) });
        }
      }
      for (const token of sentence) {
        if (token.stop) continue;
        if (PEOPLE.has(token.raw) || PEOPLE.has(token.stem)) add({ key: `person:${token.stem}`, kind: 'person', value: token.raw, weight: HOOK_WEIGHT.person });
        else if (ACTIONS.has(token.stem)) add({ key: `action:${token.stem}`, kind: 'action', value: token.raw, weight: HOOK_WEIGHT.action });
        else if (meaningful(token.stem)) {
          /* "민수한테", "민수랑": Korean marks somebody by what follows, never by a capital. */
          const who = /[가-힣](?:한테|에게|께|랑)(?:서|는|도|만)?$/u.test(token.raw);
          add({ key: `word:${token.stem}`, kind: who ? 'person' : 'word', value: token.raw, weight: who ? HOOK_WEIGHT.person : HOOK_WEIGHT.word });
        }
      }
    }
    // Names: a capitalised word in the middle of a sentence, never a day,
    // (The lookbehind is quadratic on long whitespace runs; HOOK_TEXT_CHARS,
    // applied in withoutAddresses above, bounds every text it scans.)
    // month, language, place or brand. Keyed apart from person words so
    // both saves must have capitalised it mid-sentence.
    for (const match of text.matchAll(/(?<=[\p{Ll}\p{N},;:]\s+)(\p{Lu}\p{Ll}{2,})/gu)) {
      const raw = match[1]!.toLowerCase();
      if (!EN_STOP.has(raw) && !NOT_NAMES.has(raw)) add({ key: `name:${raw}`, kind: 'person', value: match[1]!, weight: HOOK_WEIGHT.person });
    }
  }
  factor = 1;
  const joined = own.join('\n');
  if (/\?|？/u.test(joined)) add({ key: 'register:question', kind: 'register', value: 'both are questions', weight: HOOK_WEIGHT.register });
  if (/["“”「」『』]|\b(?:said|says|told me|asked me)\b|(?:라고|이라고|하셨|말했|물었)/u.test(joined)) {
    add({ key: 'register:quoted', kind: 'register', value: "both carry someone's words", weight: HOOK_WEIGHT.register });
  }
  return { hooks, content, lower };
}

/* --------------------------------------------------------------- distance */

/** 0 when two saves sit in the same part of a life, 1 when far apart. */
interface PairBase { fixed: number; weight: number; semantic: boolean; shared: Set<string>; union: number }

/** What a pair's distance needs, computed once per pair (the hook varies, this does not). */
function pairBase(a: Prepared, b: Prepared, signalsInform: boolean): PairBase {
  let fixed = 0, weight = 0;
  // Signals inform distance only when the pool holds more than one of them.
  if (signalsInform && a.save.signalIds.length && b.save.signalIds.length) {
    const shared = a.save.signalIds.filter(id => b.save.signalIds.includes(id)).length;
    const union = new Set([...a.save.signalIds, ...b.save.signalIds]).size;
    fixed += 1 - shared / union; weight += 1;
  }
  if (a.save.category && b.save.category) {
    fixed += categoryKey(a.save.category) === categoryKey(b.save.category) ? 0 : 1; weight += 1;
  }
  const similarity = a.save.vector && b.save.vector ? cosineSimilarity(a.save.vector, b.save.vector) : null;
  if (similarity !== null) {
    // Gemini-family vectors rarely fall below 0.5 for one person's saves:
    // 0.85 and above reads as the same context, 0.5 and below as far apart.
    fixed += Math.min(1, Math.max(0, (0.85 - similarity) / 0.35)); weight += 1;
  }
  const shared = new Set([...a.content].filter(stem => b.content.has(stem)));
  return { fixed, weight, semantic: similarity !== null, shared, union: a.content.size + b.content.size - shared.size };
}

/** 0 when two saves sit in the same part of a life, 1 when far apart. */
function contextDistance(base: PairBase, hookStems: ReadonlySet<string>): number {
  let { fixed, weight } = base;
  if (!base.semantic) {
    // Without vectors, few shared words besides the hook is the evidence,
    // weighted lower because different words can still be one context.
    let hook = 0;
    for (const stem of hookStems) if (base.shared.has(stem)) hook++;
    const union = base.union - hook;
    // No words besides the hook is no information, and no information is
    // not distance: it reads as near (below DISTANT_MIN_CONTEXT).
    fixed += 0.5 * (union ? 1 - (base.shared.size - hook) / union : NO_EVIDENCE_DISTANCE); weight += 0.5;
  }
  return fixed / weight;
}

/** The distance read from no evidence at all: below `DISTANT_MIN_CONTEXT`. */
const NO_EVIDENCE_DISTANCE = 0.25;

const daysBetween = (a: DistantSave, b: DistantSave) => Math.abs(a.createdAt.getTime() - b.createdAt.getTime()) / MS_PER_DAY;

export function describeGap(days: number): string {
  if (days < 7) return 'the same week';
  if (days < 30) { const weeks = Math.round(days / 7); return `${weeks} week${weeks === 1 ? '' : 's'} apart`; }
  if (days < 365) { const months = Math.max(1, Math.round(days / 30)); return `${months} month${months === 1 ? '' : 's'} apart`; }
  const years = Math.round(days / 365);
  return `${years} year${years === 1 ? '' : 's'} apart`;
}

/** What two saves share here is only who is in them: a name, a person, or words that say no more than that. */
function onlyWho(key: string, rows: readonly Pick<Prepared, 'hooks'>[]): boolean {
  if (key.startsWith('phrase:')) return key.slice(7).split(' ').every(stem => PEOPLE.has(stem) || KO_STOP.has(stem) || EN_STOP.has(stem));
  return rows.some(row => row.hooks.get(key)?.kind === 'person' || (key.startsWith('word:') && row.hooks.has(`name:${key.slice(5)}`)));
}

/** What they just wrote is about this very thing: a word in both that says more than who. */
export function sharesMoreThanWho(wrote: string, texts: readonly string[], { orWho = false } = {}): boolean {
  const said = hooksOf([wrote]).hooks, kept = hooksOf(texts).hooks;
  return [...said.keys()].some(key => kept.has(key) && !/^(?:register|action):/u.test(key) && (orWho || !onlyWho(key, [{ hooks: said }, { hooks: kept }])));
}

interface Prepared { save: DistantSave; hooks: Map<string, Hook>; content: Set<string>; lower: Set<string> }

function hookStemsOf(hook: Hook): Set<string> {
  return new Set(hook.key.slice(hook.key.indexOf(':') + 1).split(' '));
}

const surface = (value: string) => value.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\s:]/gu, '').replace(/\s+/gu, ' ').trim();

/**
 * Why a group was picked, in words true of every save in it. A hook is
 * quoted as shared only when each save holds the same surface form; when the
 * forms differ ("밥 먹었어" and "밥 먹었니", "walked" and "walking") each
 * save's own wording is shown. A hook one save only kept in a screenshot is
 * said to be so: never "the same phrase" as if the person wrote it twice.
 */
function describe(hook: Hook, members: Prepared[], days: number, context: number): string {
  const tail = `${whereSaves(members.map(row => row.save.category), context)}, ${describeGap(days)}`;
  if (hook.kind === 'register') return `${hook.value} ${tail}`;
  const forms = members.map(row => row.hooks.get(hook.key) ?? hook);
  const noun = hook.kind === 'person' ? (/^\p{Lu}/u.test(hook.value) ? 'name' : 'person') : hook.kind === 'action' ? 'act' : hook.kind;
  const seen = forms.filter(form => form.seen).length;
  const where = (index: number) => members.length === 2 ? (index === 0 ? 'in one save' : 'in the other')
    : ['in one save', 'in another', 'in a third'][index] ?? 'in another';
  if (new Set(forms.map(form => surface(form.value))).size === 1) {
    const quoted = `"${forms[0]!.value}"`;
    if (!seen) return `${hook.kind === 'phrase' ? 'same phrase' : `the same ${noun}`} ${quoted} ${tail}`;
    const how = seen === forms.length ? `in a screenshot in ${members.length === 2 ? 'both saves' : 'every save'}`
      : forms.map((form, index) => `${form.seen ? 'in a screenshot' : 'typed'} ${where(index)}`).join(', ');
    return `the ${noun} ${quoted}, ${how}; ${tail}`;
  }
  const each = forms.map((form, index) => `"${form.value}"${seen ? (form.seen ? ' in a screenshot' : ' typed') : ''} ${where(index)}`);
  return `a similar ${noun}: ${each.slice(0, -1).join(', ')} and ${each[each.length - 1]}; ${tail}`;
}

const COUNT_WORDS = ['no', 'a', 'two', 'three', 'four', 'five', 'six'];
/** One category, however it was capitalised: the key both distance and reasons compare. */
export const categoryKey = (category: string) => category.trim().toLowerCase();

/**
 * Where a group's saves sit, counted by save: "in two work saves and a
 * family save". Saves without a category are counted plainly ("and another
 * save"); with fewer than two categories the count stands alone ("in three
 * saves behind different patterns").
 */
export function whereSaves(categories: ReadonlyArray<string | null>, context: number): string {
  // Counted by the same key distance uses (case-insensitive), named as first written.
  const counts = new Map<string, number>();
  const names = new Map<string, string>();
  let plain = 0;
  for (const raw of categories) {
    const key = raw ? categoryKey(raw) : '';
    if (!key) { plain++; continue; }
    if (!names.has(key)) names.set(key, raw!.trim());
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const count = (n: number) => COUNT_WORDS[n] ?? String(n);
  const total = categories.length;
  if (counts.size < 2) {
    return `in ${count(total)} saves ${context >= DISTANT_MIN_CONTEXT ? 'behind different patterns' : 'on one theme'}`;
  }
  const parts = [...counts].map(([key, n]) => `${count(n)} ${names.get(key)} save${n === 1 ? '' : 's'}`);
  if (plain) parts.push(plain === 1 ? 'another save' : `${count(plain)} other saves`);
  return `in ${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * The top distant groups across `saves`. Pure and deterministic: the same
 * saves always give the same groups in the same order.
 */
export function selectDistantGroups(saves: readonly DistantSave[], options: { limit?: number } = {}): DistantGroup[] {
  const limit = options.limit ?? DISTANT_GROUP_LIMIT;
  const prepared: Prepared[] = [...saves].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
    .map(save => ({ save, ...hooksOf(save.texts, save.seen) }));
  if (prepared.length < 2) return [];
  const signalsInform = new Set(prepared.flatMap(row => row.save.signalIds)).size > 1;
  const bases = new Map<string, PairBase>();
  const distance = (a: Prepared, b: Prepared, stems: ReadonlySet<string>) => {
    const [left, right] = a.save.id < b.save.id ? [a, b] : [b, a];
    const key = `${left.save.id}|${right.save.id}`;
    let base = bases.get(key);
    if (!base) { base = pairBase(left, right, signalsInform); bases.set(key, base); }
    return contextDistance(base, stems);
  };

  // Inverted index of hooks. A hook shared by many saves is a theme, not a
  // hook: phrases, people and words must be rare across the pool.
  const holders = new Map<string, Prepared[]>();
  for (const row of prepared) {
    for (const key of row.hooks.keys()) {
      const list = holders.get(key);
      if (list) list.push(row); else holders.set(key, [row]);
    }
  }
  // A capitalised word the pool also writes in lower case is a common noun.
  const lowerAnywhere = new Set(prepared.flatMap(row => [...row.lower]));
  for (const key of [...holders.keys()]) if (key.startsWith('name:') && lowerAnywhere.has(key.slice(5))) holders.delete(key);
  const pool = prepared.length;
  const ceiling = (kind: DistantHookKind) => kind === 'register' ? 12
    : kind === 'action' ? Math.max(4, Math.ceil(pool * 0.2))
      : kind === 'word' ? Math.max(3, Math.ceil(pool * 0.05)) : Math.max(4, Math.ceil(pool * 0.1));

  // A phrase that is part of a longer shared phrase held by the same saves
  // says nothing the longer one does not.
  const keyOf = (rows: Prepared[]) => rows.map(row => row.save.id).join('|');
  const phraseByHolders = new Map<string, number>();
  for (const [key, rows] of holders) {
    if (!key.startsWith('phrase:') || rows.length < 2) continue;
    const length = key.split(' ').length;
    phraseByHolders.set(keyOf(rows), Math.max(phraseByHolders.get(keyOf(rows)) ?? 0, length));
  }

  interface Candidate { members: Prepared[]; hook: Hook; score: number; days: number; context: number }
  const best = new Map<string, Candidate>();
  for (const [key, rows] of holders) {
    const citable = rows.filter(row => row.save.signalIds.length > 0);
    if (citable.length < 2) continue;
    const shape = citable[0]!.hooks.get(key)!;
    if (onlyWho(key, citable)) continue;
    if (rows.length > ceiling(shape.kind)) continue;
    if (shape.kind === 'phrase' && key.split(' ').length < (phraseByHolders.get(keyOf(rows)) ?? 0)) continue;
    const stems = hookStemsOf(shape);
    // Rarer hooks are stronger evidence that the two saves truly meet.
    const rarity = 1 + Math.log(pool / rows.length) / Math.log(Math.max(pool, 2));
    for (let i = 0; i < citable.length; i++) {
      for (let j = i + 1; j < citable.length; j++) {
        const a = citable[i]!, b = citable[j]!;
        const days = daysBetween(a.save, b.save);
        const context = distance(a, b, stems);
        const far = context >= DISTANT_MIN_CONTEXT || days >= DISTANT_MIN_DAYS;
        if (!far) continue;
        // A register alone is weak: only both far in context and in time.
        if (shape.kind === 'register' && !(context >= 0.75 && days >= 30)) continue;
        // The hook weighs what it weighs in THIS pair: the weaker of the two
        // saves' sources (a phrase one wrote and one only kept in a screenshot).
        const hook = { ...shape, weight: Math.min(a.hooks.get(key)!.weight, b.hooks.get(key)!.weight) };
        const time = Math.min(1, days / 120);
        const score = hook.weight * rarity * (0.4 + context) * (0.7 + time);
        const pairKey = `${a.save.id}|${b.save.id}`;
        const prior = best.get(pairKey);
        if (!prior || score > prior.score || (score === prior.score && hook.key < prior.hook.key)) {
          best.set(pairKey, { members: [a, b], hook, score, days, context });
        }
      }
    }
  }

  // Grow a pair into a triad when a third save holds the same hook and is
  // far from both: three parts of a life saying one thing is stronger still.
  const candidates: Candidate[] = [...best.values()].map(pair => {
    const others = (holders.get(pair.hook.key) ?? []).filter(row => row.save.signalIds.length && !pair.members.includes(row));
    if (!others.length || pair.hook.kind === 'register') return pair;
    const stems = hookStemsOf(pair.hook);
    let third: { row: Prepared; context: number; days: number } | null = null;
    for (const row of others) {
      const context = Math.min(...pair.members.map(member => distance(member, row, stems)));
      const days = Math.max(pair.days, ...pair.members.map(member => daysBetween(member.save, row.save)));
      if (context < DISTANT_MIN_CONTEXT && Math.min(...pair.members.map(member => daysBetween(member.save, row.save))) < DISTANT_MIN_DAYS) continue;
      if (!third || context > third.context || (context === third.context && row.save.id < third.row.save.id)) third = { row, context, days };
    }
    if (!third) return pair;
    const members = [...pair.members, third.row].sort((a, b) => a.save.createdAt.getTime() - b.save.createdAt.getTime() || a.save.id.localeCompare(b.save.id));
    // The triad's hook weighs what its weakest holder gives it.
    const weight = Math.min(pair.hook.weight, third.row.hooks.get(pair.hook.key)!.weight);
    return { members, hook: { ...pair.hook, weight }, score: pair.score * 1.15 * (weight / pair.hook.weight), days: third.days, context: Math.min(pair.context, third.context) };
  });

  candidates.sort((a, b) => b.score - a.score || keyOf(a.members).localeCompare(keyOf(b.members)) || a.hook.key.localeCompare(b.hook.key));
  const chosen: Candidate[] = [];
  const uses = new Map<string, number>();
  const hooksUsed = new Set<string>();
  for (const candidate of candidates) {
    if (chosen.length >= limit) break;
    if (hooksUsed.has(candidate.hook.key)) continue;
    if (candidate.members.some(row => (uses.get(row.save.id) ?? 0) >= SAVE_GROUP_LIMIT)) continue;
    const ids = new Set(candidate.members.map(row => row.save.id));
    if (chosen.some(row => row.members.every(member => ids.has(member.save.id)) || candidate.members.every(member => row.members.includes(member)))) continue;
    chosen.push(candidate);
    hooksUsed.add(candidate.hook.key);
    for (const row of candidate.members) uses.set(row.save.id, (uses.get(row.save.id) ?? 0) + 1);
  }
  return chosen.map(row => ({
    saveIds: row.members.map(member => member.save.id),
    hook: { kind: row.hook.kind, value: row.hook.value },
    reason: describe(row.hook, row.members, row.days, row.context),
    score: Math.round(row.score * 1000) / 1000,
    daysApart: Math.round(row.days),
    contextDistance: Math.round(row.context * 1000) / 1000,
  }));
}

/* ---------------------------------------------------------------- loading */

export interface DistantPool {
  saves: Array<Omit<DistantSave, 'signalIds'>>;
}

/**
 * What a hook may be mined from: only the person's own words. Their typed
 * text, their reflection answers and the transcript of their own voice count
 * fully; the transcribed words of a screenshot or photo count more weakly
 * (`SEEN_WORDS_WEIGHT`): kept, not written. Never the app's onboarding
 * question, a link's title or page, or a model's description of an image.
 */
export function ownWords(material: Pick<SaveMaterial, 'text' | 'reflections' | 'attachments'>): Pick<DistantSave, 'texts' | 'seen'> {
  const texts = [
    ...(material.text ? [material.text] : []),
    ...material.reflections.map(row => row.answer),
    ...material.attachments.flatMap(row => row.type === 'audio' && row.text ? [row.text] : []),
  ];
  const seen = material.attachments.flatMap(row => {
    if (row.type !== 'image' || !row.text) return [];
    const { words } = splitImageReading(row.text);
    return words ? [words] : [];
  });
  return { texts, seen };
}

/**
 * The newest `DISTANT_POOL_LIMIT` owned, memory-included saves, read as text
 * only: the person's words, their reflection answers and ready attachment
 * readings (for the own-words rule), the category, and the stored vector of
 * a citable save when the profile's embedding space is readable. A save whose
 * full material the refresh already read (`known`) is not read again. No
 * titles, prompts or rendering. Reads only; no model call. Vectors only rank
 * distance, so a stale vector costs a ranking, never a fact.
 */
export async function loadDistantPool(db: Db, profileId: string, policy?: EmbeddingIndexPolicy, limit = DISTANT_POOL_LIMIT,
  /** Saves that may stand in a group: only these have their vectors read. */
  citable?: ReadonlySet<string>,
  /** Full material already read in this snapshot. */
  known: ReadonlyMap<string, SaveMaterial> = new Map()): Promise<DistantPool> {
  const rows = await db.select({ id: inspirations.id, text: inspirations.text, category: inspirations.category, createdAt: inspirations.createdAt, tender: inspirations.tender })
    .from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), notTender(), sql`NOT ${beingRead()}`))
    .orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(limit);
  if (!rows.length) return { saves: [] };
  const unread = rows.map(row => row.id).filter(id => !known.has(id));
  const vectorIds = citable ? rows.map(row => row.id).filter(id => citable.has(id)) : rows.map(row => row.id);
  const space = vectorIds.length ? readableEmbeddingSpace(policy) : null;
  const [answers, media, vectors] = await Promise.all([
    unread.length ? db.select({ id: reflections.inspirationId, answer: reflections.answer }).from(reflections)
      .where(and(eq(reflections.profileId, profileId), inArray(reflections.inspirationId, unread), eq(reflections.skipped, false)))
      .orderBy(asc(reflections.createdAt), asc(reflections.id)) : Promise.resolve([] as Array<{ id: string | null; answer: string | null }>),
    unread.length ? db.select({ id: attachments.inspirationId, type: attachments.type, text: effectiveAttachmentText, status: effectiveAttachmentStatus }).from(attachments)
      .where(and(eq(attachments.profileId, profileId), inArray(attachments.inspirationId, unread)))
      .orderBy(asc(attachments.id)) : Promise.resolve([] as Array<{ id: string | null; type: AttachmentType; text: string | null; status: string | null }>),
    space ? db.select({ id: inspirationEmbeddings.inspirationId, vector: inspirationEmbeddings.embedding }).from(inspirationEmbeddings)
      .where(and(eq(inspirationEmbeddings.profileId, profileId), inArray(inspirationEmbeddings.inspirationId, vectorIds),
        eq(inspirationEmbeddings.inputScope, 'personal'), eq(inspirationEmbeddings.model, space.model), eq(inspirationEmbeddings.dimensions, space.dimensions)))
      : Promise.resolve([] as Array<{ id: string; vector: number[] }>),
  ]);
  const lite = new Map<string, Pick<SaveMaterial, 'text' | 'reflections' | 'attachments'>>(rows.map(row => [row.id, known.get(row.id) ??
    { text: row.text, reflections: [], attachments: [] }]));
  for (const row of answers) if (row.id && row.answer && !known.has(row.id)) lite.get(row.id)?.reflections.push({ question: '', answer: row.answer });
  for (const row of media) {
    if (!row.id || known.has(row.id)) continue;
    lite.get(row.id)?.attachments.push({ type: row.type, text: row.status === 'ready' && row.text ? row.text : null, title: null, hostname: null, name: null });
  }
  const byId = new Map(vectors.filter(row => space && embeddingInSpace(row.vector, space.dimensions, space)).map(row => [row.id, row.vector]));
  /* One the reader has not judged yet is still held to our own lists. */
  return { saves: rows.filter(row => !listsSayTender(lite.get(row.id)!)).map(row => ({ id: row.id, createdAt: row.createdAt, category: row.category, ...ownWords(lite.get(row.id)!), vector: byId.get(row.id) ?? null })) };
}

export interface CitedDistantGroup extends DistantGroup {
  /** The signals an entry built on this group cites: together they cover every save in it. */
  signalIds: string[];
}

export interface CiteOptions {
  /** Writer's saves reserved for the offered groups, at most. */
  maxSaves?: number;
  /** Groups offered, at most: applied as groups are cited, after citing. */
  maxGroups?: number;
  /** Two saves with the same print are one material read once: a group
   * whose save repeats another offered save's material is not offered. */
  printOf?: (saveId: string) => string;
}

/**
 * THE GROUPS ACTUALLY OFFERED, strongest first. Every save of a group must
 * be covered by a selected signal (`covered`: save id to the selected signals
 * behind it); a group with any save no selected signal covers is not
 * offered, never cited loosely. Groups also fit the reserved saves and never
 * repeat a material.
 */
export function citeDistantGroups(groups: readonly DistantGroup[], covered: ReadonlyMap<string, readonly string[]>,
  options: CiteOptions = {}): { groups: CitedDistantGroup[]; saveIds: string[] } {
  const saveIds: string[] = [];
  const prints = new Map<string, string>();
  const out: CitedDistantGroup[] = [];
  for (const group of groups) {
    if (options.maxGroups !== undefined && out.length >= options.maxGroups) break;
    const signalIds: string[] = [];
    let whole = true;
    for (const id of group.saveIds) {
      const own = covered.get(id) ?? [];
      // One covering signal per save is enough; prefer one already cited.
      const pick = own.find(signal => signalIds.includes(signal)) ?? own[0];
      if (!pick) { whole = false; break; }
      if (!signalIds.includes(pick)) signalIds.push(pick);
    }
    if (!whole) continue;
    const added = group.saveIds.filter(id => !saveIds.includes(id));
    if (options.maxSaves !== undefined && saveIds.length + added.length > options.maxSaves) continue;
    if (options.printOf) {
      const own = group.saveIds.map(id => [id, options.printOf!(id)] as const);
      const clash = own.some(([id, print], index) => (prints.has(print) && prints.get(print) !== id) ||
        own.some(([other, otherPrint], j) => j !== index && other !== id && otherPrint === print));
      if (clash) continue;
      for (const [id, print] of own) prints.set(print, id);
    }
    saveIds.push(...added);
    out.push({ ...group, signalIds });
  }
  return { groups: out, saveIds };
}
