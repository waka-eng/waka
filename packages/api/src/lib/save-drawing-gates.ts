/**
 * ═══ WHAT A DRAWING MAY SHOW, HELD IN CODE (founder, 2026-12-28) ═══
 *
 * The instruction asks; this decides (`save-reaction-gates.ts` does the same
 * for a line). Pure, so the job, the tests and the hand-written trial all
 * hold an answer to the same rules. A drawing that fails is asked for once
 * more with the reason, then there is none, and nothing stands in for it.
 *
 *   - Its parts fit the grammar and our own layout can draw it cleanly at a
 *     small phone, a phone and a wide page.
 *   - At least one thing carries the person's own words from this save.
 *   - A thing of theirs names a number that was supplied, says that thing's
 *     words, and shows what makes the two meet: words copied from each
 *     (`because`). A WAKA line or a principle is said in its own words.
 *   - "Not there yet" is about the things shown, and says so.
 *   - No feeling, want, count, trait or instruction their words do not hold.
 *   - The sentence is held to the bar for every line (`line-bar.ts`), the
 *     question to the gate for every next question (`chat-opening-gates.ts`).
 *
 * WHAT CODE CANNOT HOLD: whether a link that passes is a good one. A pass
 * means "not refused".
 */
import { drawable, type DrawingForm } from '../../../web/src/lib/drawing-layout.js';
import { drawingShapeIssue, type DrawingSource, type DrawingSpec } from '../../../web/src/lib/drawing-spec.js';
import { gateOneAsk } from './chat-opening-gates.js';
import { replySentences, saysAgain } from './conversation-reply-gates.js';
import { lineBarIssue, leavesForeignWord } from './line-bar.js';
import type { RawDrawing } from './model-provider.js';
import { AGO, BANNED_WORDS, FORMAL_KO, hangulShare, letters, lineIsKorean, namesUnsaidTrait, plainEnough, saysSomethingOfItsOwn, saysWord, TIME_APART, wordsFrom } from './save-reaction-gates.js';

export interface DrawingKnown { n: number; kind: DrawingSource; id: string; /** Everything it holds, for matching; `words` in the request may be shorter. */ ground: string }
export interface DrawingGateContext { ground: string; /** The person's own words. */ voice: string; locale: 'en-US' | 'ko-KR'; known: readonly DrawingKnown[];
  /** Only for a drawing of a talk: what WAKA said, and the numbers that thought itself stood on. `ground` is what the person said in it. */ talk?: { thought: string; stoodOn: ReadonlySet<number> } }
export type DrawingRefusal = 'shape' | 'cannot_be_drawn' | 'unknown_number' | 'not_its_words' | 'own_words' | 'generic' | 'language' | 'numbers' | 'invented' | 'prescribes' | 'absence' | 'sentence' | 'question' | 'said_already';
export interface GatedDrawing { spec: DrawingSpec; sentence: string; question: string; from: Array<{ thing: string; kind: DrawingSource; id: string; words: string }> }

/** Lowest mark (of 5) a woven thing may have been given for being seen at once beside this save. */
export const DRAWING_FIT_FLOOR = 4;
/** How many earlier inspirations, lines and principles one drawing may show. */
export const DRAWING_MAX_WOVEN = 3;
/* An errand, a reminder, a deadline: nothing a thought can stand on. */
const ERRAND = /^(?:buy|renew|return|call|email|pay|book|order|pick up|drop off|check|ask about|remember to|cancel|print|clean|wash|fix|reply)\b|\b(?:appointment|deadline|due|invoice|refund|receipt|tue|wed|thu|fri)\b|(?:하기|사기|가기|사야 ?(?:함|해|지)|해야 ?(?:함|해|지)|할 것|예약|접수|마감|반납|반품|환불|할인|납부|결제|빨래|택배)(?:\s?\S{0,6})?$|(?:접수|마감|할인|환불|택배|빨래)/iu;
/**
 * WHAT IS NOT OFFERED CANNOT BE FORCED (measured 2026-12-28 on invented
 * people: of nine links nobody would have made, code told apart one once it
 * was written). An earlier inspiration that is an errand or a few words is
 * never handed to the writer at all. In a talk, what the reply itself stood on
 * (`stoodOn`) has been found to bear on it already: then only a few bare words
 * are held back.
 */
export function worthWeaving(ground: string, stoodOn = false): boolean {
  const words = ground.trim().split(/\s+/u), korean = hangulShare(ground) > 0.3;
  return words.length >= (korean ? 4 : 5) && (stoodOn || !(words.length <= 9 && ERRAND.test(ground.trim())));
}

export const DRAWING_SENTENCE_MAX_EN = 140;
export const DRAWING_SENTENCE_MAX_KO = 64;

/** The person's own words decide the language; too few to tell, their setting does. */
export const drawingLocale = (voice: string, preferred: 'en-US' | 'ko-KR'): 'en-US' | 'ko-KR' => letters(voice) >= 6 ? hangulShare(voice) > 0.3 ? 'ko-KR' : 'en-US' : preferred;

const tidy = (value: string) => value.normalize('NFC').replace(/\s+/gu, ' ').trim().replace(/^["“'‘](.*)["”'’]$/u, '$1').trim();
/* Words that would stand on anybody's drawing, when they are the whole label or its head. */
const GENERIC_LABEL = /^(?:(?:my|the|a|your|personal|true|real|inner|new|나의|내|진짜|진정한|새로운|작은|큰)\s+)?(?:growth|change|balance|effort|success|failure|process|result|results|outcome|goal|goals|idea|ideas|thought|thoughts|feeling|feelings|action|life|work|passion|potential|progress|journey|value|values|meaning|connection|inspiration|motivation|self|mindset|habit|habits|creativity|learning|experience|time|future|past|성장|변화|균형|노력|성공|실패|과정|결과|목표|아이디어|생각|감정|마음|행동|인생|삶|일|열정|가능성|발전|여정|가치|의미|연결|영감|동기|자신|습관|창의성|배움|경험|시간|미래|과거|도전|꿈|행복)(?:의\s*(?:시작|힘|과정|의미|중요성))?$/iu;
const NUMBERS = /\p{Nd}|(?<![가-힣])(?:첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열|몇)\s*번째|\b(?:first|second|third|fourth|fifth) (?:one|time|thing|save|inspiration)\b|\btwice\b|\b(?:third|fourth|fifth|sixth)\b|\b(?:two|three|four|five|six|seven) (?:of|times|things|inspirations|saves)\b|(?<![가-힣])(?:두|세|네|다섯) ?(?:개|번|가지|곳)(?=[\s가-힣.,]|$)/iu;
/* A state of mind or a want, said only when their own words say it. */
export const FEELS = /\b(?:afraid|scared|fear|fears|lonely|loneliness|happy|happier|happiness|sad|angry|anxious|anxiety|proud|pride|guilt|guilty|ashamed|jealous|loves?|loved|hates?|hated|wants?|wanted|wish|wishes|wished|hopes?|hoped|miss|misses|missed|needs?|needed|cares?|cared|dreams?|dreamed|regrets?|regretted|worry|worries|worried|feels?|felt|tired|exhausted|excited|bored|calm)\b|(?:외로|불안|두려|무서|행복|슬프|슬퍼|슬픔|화가|화나|자랑스|죄책|부끄|질투|사랑|미워|싫어|싫은|원하|원했|바라는|바랐|그리워|그리운|후회|걱정|지쳤|지친|피곤|설레|지루|간절|꿈꾸)/giu;
/* Telling them, or telling them who they are. */
export const PRESCRIBES = /\byou (?:should|must|need to|have to|ought)\b|\b(?:try|start|stop|remember|make sure|let yourself|give yourself|keep) (?:to |\w+ing\b)|\bdon'?t forget\b|해야 ?(?:해|돼|하|겠)|하세요|보세요|으세요|해 ?봐요|해 ?보면 좋|합시다|시작하면 돼/iu;
export const ABOUT_THEM = /\byou(?:'re| are)? (?:always|never|only ever|tend to|really|truly|clearly)\b|\bpeople like you\b|당신|(?:늘|항상|언제나|절대|한 번도) [^.?!]{0,16}(?:사람|편이|타입)/iu;
const MISSING = /\bnot (?:there |here )?yet\b|\bmissing\b|\bno one here\b|\bempty\b|아직 (?:없|안)|비어 있|빠져 있|안 보여/iu;
const AMONG = /\b(?:of|among|between) (?:these|them|the ones here|what is here)\b|\bhere\b|여기|이 (?:가운데|중)|놓인 것 (?:중|가운데)|셋 다|둘 다/iu;
const DESCRIBES = /\b(?:this|the) (?:picture|drawing|diagram|map|circle|line in the middle)\b|\bshows (?:how|that)\b|(?:이|저) (?:그림|지도|도표|원)|그림(?:은|을|이|에서)/iu;
const LABEL_END = /(?:요|죠|까)[.!?]?$|[.?!]$/u;
/** Content words of a label, and how many of them the source really says. */
const said = (words: string, ground: string) => ({ of: wordsFrom(words, words).length, from: wordsFrom(words, ground).length });
const holds = (ground: string, piece: string) => { const flat = (value: string) => value.normalize('NFC').toLocaleLowerCase().replace(/[\s"“”'‘’.,!?…]+/gu, ' ').trim(); return flat(piece).length >= 2 && flat(ground).includes(flat(piece)); };

export function judgeDrawing(raw: RawDrawing, context: DrawingGateContext): GatedDrawing | { refused: DrawingRefusal } {
  const no = (refused: DrawingRefusal) => ({ refused });
  const korean = context.locale === 'ko-KR', known = new Map(context.known.map(row => [row.n, row]));
  const things = raw.things.map(({ n, because: _because, words, ...rest }) => ({ ...rest, words: tidy(words).replace(/\.$/u, ''), ...(n ? { from: n } : {}) }));
  const spec: DrawingSpec = { arrange: raw.arrange, things: things.map(thing => ({ id: thing.id, words: thing.words, ...(thing.from ? { from: thing.from } : {}), ...(thing.state ? { state: thing.state } : {}), ...(thing.at ? { at: thing.at } : {}), ...(thing.way ? { way: thing.way } : {}) })),
    links: raw.links.map(link => ({ from: link.a, how: link.how, to: link.b })), lit: raw.lit, ...(raw.ends ? { ends: raw.ends } : {}), ...(raw.sides ? { sides: raw.sides } : {}) };

  /* What it stands on: numbers that were given, each once, a few at most. */
  const woven = raw.things.filter(thing => thing.n), numbers = woven.map(thing => thing.n!);
  if (numbers.some(n => !known.has(n)) || new Set(numbers).size !== numbers.length || numbers.length > DRAWING_MAX_WOVEN) return no('unknown_number');
  if (drawingShapeIssue(spec, new Map(context.known.map(row => [row.n, row.kind])))) return no('shape');
  /* A drawing of their other things alone is not about this one. In a talk, two of their own things standing against each other is. */
  if (woven.length === spec.things.length && !(context.talk && woven.length > 1)) return no('own_words');
  const kinds = new Map<string, DrawingForm>(woven.map(thing => [thing.id, known.get(thing.n!)!.kind]));
  if (!drawable(spec, kinds)) return no('cannot_be_drawn');

  const shown = woven.map(thing => known.get(thing.n!)!), everything = [context.ground, ...shown.map(row => row.ground)].join('\n');
  /* What a thing of theirs meets: words of this save, or in a talk what they said, or the thought that already stood on that very thing. */
  const metIn = (n: number) => context.talk?.stoodOn.has(n) ? `${context.ground}\n${context.talk.thought}` : context.ground, meetsAt = (n: number, here: string) => holds(metIn(n), here);
  for (const [at, thing] of spec.things.entries()) {
    const words = thing.words, source = thing.from ? known.get(thing.from)! : null, isSentence = source && source.kind !== 'inspiration';
    if (NUMBERS.test(words)) return no('numbers');
    if (FORMAL_KO.test(words) || !isSentence && LABEL_END.test(words) || !plainEnough(words, everything)) return no('language');
    const ownLanguage = !letters(words) || (hangulShare(words) > 0.4) === korean;
    if (!ownLanguage && !(source ? holds(source.ground, words) : holds(context.ground, words))) return no('language');
    if (!source && GENERIC_LABEL.test(words)) return no('generic');
    if (source) {
      if (thing.state) return no('absence');
      const { of, from } = said(words, source.ground), sameScript = (hangulShare(source.ground) > 0.3) === (hangulShare(words) > 0.4), because = raw.things[at]!.because;
      /* A line or a principle is said in its own words, so it is that line and no other. */
      if (sameScript && (isSentence ? from < of * 0.75 || of === 0 : from < Math.max(1, of * 0.5))) return no('not_its_words');
      if (!because || because.fits < DRAWING_FIT_FLOOR || !meetsAt(thing.from!, because.here) || !holds(source.ground, because.there)) return no('not_its_words');
      /* At least one side of what makes them meet is not a word anyone might write. */
      if (!saysSomethingOfItsOwn(because.here, metIn(thing.from!)) && !saysSomethingOfItsOwn(because.there, source.ground)) return no('not_its_words');
    }
  }
  for (const word of [...spec.ends ?? [], ...spec.sides ?? []]) if (NUMBERS.test(word) || LABEL_END.test(word) || (hangulShare(word) > 0.4) !== korean || !plainEnough(word, everything)) return no('language');
  /* Their own words are in it. A save in another language is translated, so there is nothing to match. */
  const readable = (hangulShare(context.ground) > 0.1) === korean || !korean && hangulShare(context.ground) < 0.9;
  if (readable && !(context.talk && woven.some(thing => known.get(thing.n!)!.kind === 'inspiration')) && !spec.things.some(thing => !thing.from && saysSomethingOfItsOwn(thing.words, context.ground))) return no('own_words');

  const sentence = tidy(raw.sentence), labels = spec.things.filter(thing => !thing.from).map(thing => thing.words).join(' · ');
  for (const text of [sentence, labels]) for (const found of text.matchAll(FEELS)) if (!everything.toLocaleLowerCase().includes(found[0].toLocaleLowerCase())) return no('invented');
  if (NUMBERS.test(sentence)) return no('numbers');
  if (ABOUT_THEM.test(sentence) || namesUnsaidTrait(`${sentence} ${labels}`, everything)) return no('invented');
  if (PRESCRIBES.test(sentence)) return no('prescribes');
  const missing = spec.things.some(thing => thing.state === 'not_yet');
  if (missing ? MISSING.test(sentence) && !AMONG.test(sentence) : /아직 없|\bnot there yet\b/iu.test(sentence)) return no('absence');
  if (/원칙|\bprinciples?\b/iu.test(sentence) && !shown.some(row => row.kind === 'principle')) return no('invented');

  if (lineIsKorean(sentence) !== korean || leavesForeignWord(sentence) || korean && !/(?:요|죠)[.!]?$/u.test(sentence)) return no('language');
  if (/[?？]/u.test(sentence) || sentence.split(/(?<=[.!])\s+/u).length !== 1 || [...sentence].length > (korean ? DRAWING_SENTENCE_MAX_KO : DRAWING_SENTENCE_MAX_EN)) return no('sentence');
  if (!plainEnough(sentence, everything) || DESCRIBES.test(sentence) || [AGO, TIME_APART].some(shape => new RegExp(shape.source, shape.flags.replace('g', '')).test(sentence) && !new RegExp(shape.source, shape.flags.replace('g', '')).test(everything))) return no('sentence');
  for (const found of sentence.matchAll(BANNED_WORDS)) if (!saysWord(everything, found[0])) return no('sentence');
  const issue = lineBarIssue(sentence, [{ id: 'save', texts: [context.ground] }, ...shown.map(row => ({ id: row.id, texts: [row.ground] }))]);
  if (issue && !(issue === 'names_no_save' && !readable)) return no('sentence');

  /* In a talk nothing but the point where the others meet may be a name nobody said. */
  if (context.talk && readable && spec.things.filter(thing => !thing.from && !wordsFrom(thing.words, `${everything}\n${context.talk!.thought}`).length).length > 1) return no('invented');
  /* The thought has just been read: a picture under it says what it did not. */
  if (context.talk && replySentences(context.talk.thought).some(one => saysAgain(sentence, one))) return no('said_already');

  const question = gateOneAsk(raw.question, sentence);
  if (!question || PRESCRIBES.test(question)) return no('question');
  return { spec, sentence, question, from: woven.map(thing => { const row = known.get(thing.n!)!; return { thing: thing.id, kind: row.kind, id: row.id, words: row.ground }; }) };
}
