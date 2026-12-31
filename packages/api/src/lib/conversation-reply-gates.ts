/**
 * ═══ WHAT A CHAT REPLY MAY BE, DECIDED IN CODE (founder, 2026-12-26) ═══════
 *
 * "chat experience SUCKs right now". Asked what was worst (generic replies,
 * slow replies, replies too long, the screen itself): "Literally all of
 * this". The rulings that day: chat is for THINKING WITH MY SAVES, in the
 * voice of a sharp friend, ONE TO THREE SENTENCES, and from a line WAKA
 * opens with ONE sharp question about the tension in the saves under it.
 *
 * The instruction asks the writer for all of that. This file is what holds
 * when the writer does not listen: every rule here is checked on the words
 * that came back, a reply that breaks one is asked for once more with the
 * reason, and if it is broken again the reply is mended here (the quote
 * that is in no save goes with its sentence, the fourth sentence goes, the
 * list becomes prose) or, for the opening question, not shown at all, so
 * the person speaks first. Nothing here calls a model, a database or a
 * clock: the same words in give the same verdict out.
 */
import { FORMAL_KO, GENERIC_ASK, hasContentWord, lineIsKorean, wordsFrom } from './save-reaction-gates.js';
import { borrowsFeeling } from './borrowed-feeling.js';
import { askedWhich, FIRST_119, FIRST_EMERGENCY, hurtJustNow, LINE_109, LINE_109_IF, LINE_ABROAD, mayStand, standingWords, WHICH_IS_IT, wearyTalk } from './weary-words.js';
import { answerWhenHurt, helpNotSaid, hurtStands, namesDanger, nothingTold, saysBeingHurt } from './being-hurt.js';
import { HURT_HELP } from './hurt-help.js';
import { askedLast, heavyTalk, openingWords, turnMove, wakaSaid } from './conversation-turn.js';
import { addressesIn, hideAddressStops, madeUpAddress, showAddressStops } from './made-up-address.js';
import type { ConversationOpenerInput, ConversationOpenerResult, ConversationReplyInput, ConversationReplyResult } from './model-provider.js';

export const REPLY_LIMITS = {
  sentences: 3, words: 60, hangul: 120,
  /* "Unless the person explicitly asked for more detail in their last
     message": still bounded, so a page is never a turn. */
  detailSentences: 10, detailWords: 240, detailHangul: 480,
  /* A kind line that brings it back to their saves, and nothing more. */
  declineSentences: 2, declineWords: 34, declineHangul: 70,
  citations: 2,
  /* They said goodbye: one line, or two. */
  endSentences: 2,
} as const;
export const OPENER_LIMITS = { words: 22, koreanCharacters: 64, detailMin: 2, detailMax: 60 } as const;

export type ReplyProblem = 'long' | 'quote' | 'citation' | 'ungrounded' | 'two_questions' | 'formal' | 'only_asks' | 'asks_again' | 'will_not_end' | 'same_opening' | 'address' | 'other_language' | EmptySentence;
export type OpenerProblem = 'not_a_question' | 'long' | 'no_detail' | 'repeats_line' | 'yes_no' | 'generic' | 'about_the_app' | 'language' | 'formal' | 'shape' | 'address' | 'borrowed_feeling';

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const HANGUL = /[가-힣]/gu;
/* A quoted span. Straight single quotes are apostrophes, so they are not one. */
const QUOTED = /“([^”]{2,})”|"([^"]{2,})"|「([^」]{2,})」|『([^』]{2,})』|‘([^’]{2,})’/gu;
const fold = (text: string) => text.normalize('NFKC').toLocaleLowerCase().replace(/[\s\u00a0]+/g, ' ').replace(/[“”"‘’'「」『』]/g, '').trim();
const core = (text: string) => fold(text).replace(/^[\s.,!?…·:;-]+|[\s.,!?…·:;-]+$/g, '');

/** Whether their last message asks, in words, for more than a short turn. */
export function replyAsksForDetail(latest: string): boolean {
  return /\b(?:more detail|in detail|detailed|elaborate|explain (?:more|further|fully|in full)|at length|longer (?:answer|reply|version)|step[- ]by[- ]step|go deeper|full(?:er)? (?:answer|explanation|picture)|list (?:them|all|out|every)|(?:give|make|write) me a list|walk me through)\b/i.test(latest)
    || /자세히|자세하게|길게|더 설명|구체적으로|상세히|상세하게|하나하나|목록으로|리스트로|전부 다|다 말해|풀어서/u.test(latest);
}

/** Lists, headings and emphasis marks out; with `keepLines` a requested list stays one item a line. */
export function tidyReplyText(text: string, keepLines = false): string {
  const lines = text.replace(/\r/g, '').split('\n').map(line => line
    .replace(/^\s{0,3}#{1,6}\s+/u, '')
    .replace(/^\s*(?:[-*•·]|\d{1,2}[.)])\s+/u, '')
    .replace(/\*\*([^*]+)\*\*/gu, '$1').replace(/__([^_]+)__/gu, '$1').replace(/`([^`]+)`/gu, '$1')
    .trim()).filter(Boolean);
  return (keepLines ? lines.join('\n') : lines.join(' ')).replace(/[ \t]{2,}/g, ' ').trim();
}

export function replySentences(text: string): string[] {
  return hideAddressStops(text).split(/\n+/u).flatMap(line => line.match(/[^.!?。？！…]+(?:[.!?。？！…]+["”’」』)]*|$)/gu) ?? []).map(part => showAddressStops(part.trim())).filter(part => /[\p{L}\p{N}]/u.test(part));
}
export function replyLength(text: string): { sentences: number; words: number; hangul: number } {
  return { sentences: replySentences(text).length, words: (text.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) ?? []).length, hangul: (text.match(HANGUL) ?? []).length };
}
/* The longer length: they asked for detail, or they are in distress and what
   they need may be the last sentence, where the length rule would cut it. */
const needsMore = (input: ConversationReplyInput) => heavyTalk(input) || replyAsksForDetail(input.history.at(-1)?.content ?? '');
type Bounds = { sentences: number; words: number; hangul: number };
function boundsFor(kind: ConversationReplyResult['kind'], detail: boolean): Bounds {
  if (kind === 'decline') return { sentences: REPLY_LIMITS.declineSentences, words: REPLY_LIMITS.declineWords, hangul: REPLY_LIMITS.declineHangul };
  return detail ? { sentences: REPLY_LIMITS.detailSentences, words: REPLY_LIMITS.detailWords, hangul: REPLY_LIMITS.detailHangul }
    : { sentences: REPLY_LIMITS.sentences, words: REPLY_LIMITS.words, hangul: REPLY_LIMITS.hangul };
}
const over = (text: string, bounds: Bounds) => { const size = replyLength(text); return size.sentences > bounds.sentences || size.words > bounds.words || size.hangul > bounds.hangul; };
/* RAISING THEM (founder, 2026-12-28): a friend says "저장한", not "저장하신".
   Mended in code: asking again would double the wait for one ending. */
const RAISED: ReadonlyArray<[RegExp, string]> = [[/하고 계(?:세요|셔요|시네요|신가 봐요)/gu, '하고 있어요'], [/고 계(?:세요|셔요|시네요)/gu, '고 있어요'], [/고 계신/gu, '고 있는'],
  [/하셨/gu, '했'], [/(저장|기록|생각|말|메모)하신/gu, '$1한'], [/적으신/gu, '적은'], [/남기신/gu, '남긴'], [/쓰신/gu, '쓴'], [/하시는/gu, '하는'], [/하시네요/gu, '하네요']];
/* Someone else may be raised, and quoted words are left as they are. */
const OTHERS = /님|부모|어머니|아버지|할머니|할아버지/u;
export function plainAddress(text: string): string {
  if (OTHERS.test(text)) return text;
  const plain = (part: string) => RAISED.reduce((said, [raised, to]) => said.replace(raised, to), part)
    .replace(/([가-힣])으셨/gu, (_, before: string) => before + ([0, 8].includes(Math.floor((before.charCodeAt(0) - 0xac00) % 588 / 28)) ? '았' : '었'));
  let out = '', at = 0;
  for (const quote of text.matchAll(QUOTED)) { out += plain(text.slice(at, quote.index)) + quote[0]; at = quote.index + quote[0].length; }
  return out + plain(text.slice(at));
}
const whole = (reply: Pick<ConversationReplyResult, 'answer' | 'followUpQuestion'>) => reply.followUpQuestion ? `${reply.answer} ${reply.followUpQuestion}` : reply.answer;

/** What a reply may quote: every source it was shown, and what the person wrote in this chat. */
function groundsOf(input: ConversationReplyInput): string[] {
  return [...input.sources.map(source => source.text), ...input.history.filter(row => row.role === 'user').map(row => row.content),
    ...(input.applicationOpening?.text ? [input.applicationOpening.text] : [])].map(fold);
}
/** Quoted words that are in nothing the person saved or said. */
export function unsupportedQuotes(text: string, input: ConversationReplyInput): string[] {
  const grounds = groundsOf(input), missing: string[] = [];
  for (const match of text.matchAll(QUOTED)) {
    const quote = core(match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5] ?? '');
    if (quote.length >= 2 && !grounds.some(ground => ground.includes(quote))) missing.push(match[0]);
  }
  return missing;
}
/** An address in none of what it was shown and in nothing they wrote (`made-up-address.ts`). */
const madeUp = (text: string, input: ConversationReplyInput) => madeUpAddress(text, groundsOf(input));
const citationHolds = (citation: { sourceNumber: number; quote: string }, input: ConversationReplyInput) =>
  Number.isInteger(citation.sourceNumber) && Boolean(input.sources[citation.sourceNumber - 1]?.text.includes(citation.quote));

/* ═══ A SENTENCE THAT GIVES THEM NOTHING (founder meeting, 2026-12-28) ═══════
   "느린게 문제가 아니라 그냥 퀄리티가 너무 안 좋아." The instruction already asked
   for none of these; nothing looked. Each is judged a sentence at a time, so
   what is empty is cut and the rest is shown at once; only a reply with too
   little left is written again.

     praise       it opens by grading or agreeing with them
     hands_back   it gives them the job of having the thought
     shrugs       it says the matter is open, or up to them
     offers       it offers help instead of giving it
     echo         it says back what they just wrote
     said_before  WAKA already said it in this chat, its opening line included
     prescribes   it tells them, unasked, what they must do

   Never applied to a one-line decline. Words in quotation marks are theirs or
   a save's, so they are not read for the first four. */
export type EmptySentence = 'praise' | 'hands_back' | 'shrugs' | 'offers' | 'echo' | 'said_before' | 'prescribes';
/* The whole sentence is the praise: "좋은 질문이에요, 그런데 …" carries on and is kept. */
const PRAISE = /^(?:(?:that(?:'|’)?s|that is|what) (?:a |an )?)?(?:really |so |very )?(?:great|good|excellent|wonderful|fantastic|interesting|lovely|beautiful|nice|insightful)(?: (?:question|point|thought|idea|insight|observation|one))?[.!]*$|^(?:that (?:totally |really )?makes (?:total |a lot of )?sense|i (?:totally |completely )?(?:agree|understand|hear you)|absolutely|totally|exactly)[.!]*$|^(?:정말 |참 |아주 |너무 )?(?:좋은|멋진|훌륭한|흥미로운|재미있는|재밌는|깊은) (?:질문|생각|관점|통찰|발견|아이디어|이야기|포인트)(?:이에요|예요|이네요|네요|인 것 같아요)[.!]*$|^(?:정말 |참 |아주 )?(?:멋지|훌륭하|흥미롭|대단하|좋)네요[.!]*$|^(?:충분히 |완전히? |정말 )?(?:이해(?:해요|돼요|가 (?:가요|돼요))|공감(?:해요|돼요|이 가요)|그럴 수 있(?:어요|죠))[.!]*$/iu;
const HANDS_BACK = /\bwhat do you think\b|\bhow do you feel about (?:that|this|it)\b|\bwhy did you save\b|\btell me more\b|\b(?:can|could|would) you (?:tell|say|share)(?: me)?(?: a (?:bit|little))? more\b|\bdoes (?:that|this) (?:resonate|sound right|make sense)\b|\bwhat comes to mind\b|어떻게 생각(?:하세요|해요|하나요|하시나요)|(?:이|그)것?(?:에 대해|에 대한)? ?생각이 (?:어때요|궁금해요)|왜 저장(?:했|하)|(?:알려|들려|말해) ?(?:주세요|줘요|줄래요)[.!?]*$|더 (?:말해|얘기해|이야기해|들려) ?(?:줘|주세요|줄래요|볼래요|볼까요)|어떤 (?:느낌|생각)이 (?:드세요|들어요|드나요|들었어요|들었나요)|떠오르는 (?:게|것이|생각이) 있(?:어요|나요|으세요)/iu;
const SHRUGS = /\b(?:it(?:'|’)?s|that(?:'|’)?s|is) (?:really |entirely |all )?up to you\b|\bonly you can (?:decide|know|answer|say)\b|\bthere(?:'|’)?s no (?:right|single|one) answer\b|\bit (?:really |all )?depends\b(?! on)|\b(?:is|it(?:'|’)?s) still (?:open|undecided)\b|아직 (?:열려 ?있|정해지지 않)|정답은 없|답은 없어요|(?:에게|한테) 달(?:려|렸)|스스로 (?:정|결정|판단)(?:하면|할 (?:일|문제))|상황에 따라 (?:달라|다르)/iu;
const OFFERS = /\blet me know if\b|\bfeel free to\b|\bi(?:'|’)?m (?:always )?here (?:if|to|for)\b|\b(?:happy|glad) to help\b|\bif you(?:'|’)?d like,? i can\b|\bwant me to\b|언제든(?:지)? (?:말|물어|편하게|이야기)|(?:궁금한|필요한) (?:게|것이|점이) (?:있으면|생기면)|도와 ?(?:줄게요|줄까요|드릴게요|드릴까요)|(?:알려|말해) (?:주시면|주면) (?:제가|도와)/iu;
/* A nod back. As the answer to a question ("맞아?") it is one, so it is read only when they asked nothing. */
const NODS = /^(?:(?:(?:아|그럼),? )?(?:맞아요|좋아요|그럴 수도 있(?:죠|어요)|그렇군요|그랬군요|그렇죠|그러네요|그렇네요|알겠어요|그럴 만(?:해요|하네요)|그런 날도 있(?:죠|어요)|네|다행이(?:에요|네요)|잘됐네요)|(?:oh,? )?(?:right|got it|fair(?: enough)?|i see|makes sense|sure|okay|of course|glad (?:to hear (?:it|that)|(?:it|that) helps?)))(?:[,.!]+|$)(?:\s*$)/iu;
/* A must laid on them. What a save or a rule requires is said about IT, never as "you should". */
const PRESCRIBES = /(?:^|[,;] ?|\b(?:but|so|then|maybe|perhaps|and) )you (?:really |just |probably )?(?:should|need to|must|ought to)\b|(?:^|\s)(?:꼭|반드시|무조건|당장|이제는?|우선) .*야 (?:해요|돼요|하죠)[.!]*$|는 게 좋(?:겠어요|을 거예요)[.!]*$|(?:하|보|두|쓰|가)는 (?:걸|것을) (?:추천|권)/iu;
/* Enough words of its own to be a restatement, and nearly all of them already said. */
const ECHO_WORDS = 4, ECHO_SHARE = 0.8;
/* After a nod or a no the same idea in half new words is still the same idea. */
const AGAIN_SHARE = 0.6;
const ANSWERS = /^(?:yes|no|yeah|nope|not |maybe|응|네|아니|그럼요|맞아요)/iu;
const sentenceWords = (text: string) => { const all = wordsFrom(text, text); return [...new Set(all.map(word => word.toLocaleLowerCase()))]; };
/** Whether this sentence is mostly the words of that text. */
const saysAgain = (sentence: string, ground: string, share = ECHO_SHARE) => {
  const words = sentenceWords(sentence);
  return words.length >= ECHO_WORDS && new Set(wordsFrom(sentence, ground).map(word => word.toLocaleLowerCase())).size / words.length >= share;
};

/** What makes this sentence one they lose nothing by not reading, or null. */
export function emptySentence(sentence: string, input: ConversationReplyInput): EmptySentence | null {
  const bare = sentence.replace(QUOTED, ' ').replace(/\s+/gu, ' ').trim(), latest = input.history.at(-1), move = turnMove(latest?.content ?? '');
  /* A goodbye is answered with one: nothing in it has to be new. */
  if (move === 'ends' || heavyTalk(input)) return null;
  /* After danger a plain "알겠어요. 여기 있어요." is the answer, and saying it again is no fault (`only-theirs.ts`). */
  if (input.onlyTheirs === 'plain') return HANDS_BACK.test(bare) ? 'hands_back' : PRESCRIBES.test(bare) ? 'prescribes' : null;
  if (PRAISE.test(bare)) return latest?.correction ? null : 'praise';
  if (NODS.test(bare) && !latest?.correction && move !== 'asks') return 'praise';
  if (HANDS_BACK.test(bare)) return 'hands_back';
  if (SHRUGS.test(bare)) return 'shrugs';
  if (OFFERS.test(bare)) return 'offers';
  if (PRESCRIBES.test(bare) && move !== 'asks') return 'prescribes';
  /* An answer uses the question's words, and a correction is taken in theirs. */
  if (latest && !latest.correction && move !== 'asks' && !ANSWERS.test(bare) && saysAgain(sentence, latest.content)) return 'echo';
  if (wakaSaid(input).some(said => saysAgain(sentence, said, move === 'short' || move === 'no' ? AGAIN_SHARE : ECHO_SHARE))) return 'said_before';
  return null;
}
/* ═══ ACROSS TURNS (goal item 4, 2026-12-28) ════════════════════════════════
   "정말 적극적으로 다가와야 돼." One reply can pass on its own and still be the
   third question in a row, or go on after a goodbye.

     only_asks     nothing is said, only asked
     asks_again    WAKA asked last turn too, and they did not ask
     will_not_end  they said goodbye and it brings something new
     same_opening  it begins as one of its last turns did: said when it is asked
                   again for another reason, never worth a second wait alone */
const SOFT: readonly ReplyProblem[] = ['same_opening'];
/** What a reply may not be shown with. */
export const hardProblems = (problems: readonly ReplyProblem[]): ReplyProblem[] => problems.filter(problem => !SOFT.includes(problem));
/* Homework on the way out. */
const TASK = /(?:봐요|보세요|두세요|해요)[.!]*$|\b(?:try|remember to|don(?:'|’)?t forget)\b/iu;
const isQuestion = (sentence: string) => /[?？]["”’」』)]*$/u.test(sentence);
function acrossTurns(reply: ConversationReplyResult, input: ConversationReplyInput, detail: boolean): ReplyProblem[] {
  if (reply.kind === 'decline' || detail || heavyTalk(input)) return [];
  const problems: ReplyProblem[] = [], sentences = replySentences(reply.answer), asks = Boolean(reply.followUpQuestion) || sentences.some(isQuestion);
  if (turnMove(input.history.at(-1)?.content ?? '') === 'ends') return asks || sentences.length > REPLY_LIMITS.endSentences || sentences.length > 1 && sentences.slice(1).some(sentence => TASK.test(sentence)) ? ['will_not_end'] : [];
  if (sentences.every(isQuestion)) problems.push('only_asks');
  else if (asks && askedLast(input) && turnMove(input.history.at(-1)?.content ?? '') !== 'asks') problems.push('asks_again');
  const opens = openingWords(reply.answer);
  if (opens.includes(' ') && input.history.filter(row => row.role === 'assistant').slice(-3).some(row => openingWords(row.content) === opens)) problems.push('same_opening');
  return problems;
}
/** The question out, where they were asked last turn or are leaving; never when nothing else was said. */
export function withoutAsking(reply: Pick<ConversationReplyResult, 'answer' | 'followUpQuestion'>, ending = false): Pick<ConversationReplyResult, 'answer' | 'followUpQuestion'> {
  const said = replySentences(reply.answer).filter((sentence, index) => !isQuestion(sentence) && !(ending && index && TASK.test(sentence))).slice(0, ending ? REPLY_LIMITS.endSentences : undefined);
  return said.length ? { answer: said.join(' '), followUpQuestion: null } : reply;
}
/** The empty sentences out. Null when nothing would be left: then it stands as it was written. */
function withoutEmpty(reply: ConversationReplyResult, input: ConversationReplyInput): Pick<ConversationReplyResult, 'answer' | 'followUpQuestion'> {
  if (reply.kind === 'decline') return reply;
  const parts = replySentences(reply.answer), kept = parts.filter(sentence => !emptySentence(sentence, input));
  return { answer: kept.length === parts.length ? reply.answer : kept.join(' '), followUpQuestion: reply.followUpQuestion && emptySentence(reply.followUpQuestion, input) ? null : reply.followUpQuestion };
}

/** The writer heard what no list did: from here on this is a talk nobody leads. */
const heard = (reply: ConversationReplyResult, input: ConversationReplyInput): ConversationReplyInput & { careful?: true } => reply.kind === 'care' ? { ...input, careful: true } : input;

/**
 * The reply with its marks tidied, and every rule it still breaks. An empty
 * list is a reply that may be shown as it stands.
 */
export function judgeConversationReply(result: ConversationReplyResult, input: ConversationReplyInput): { reply: ConversationReplyResult; problems: ReplyProblem[] } {
  input = heard(result, input);
  /* Nobody who says they are worn out is told that it is outside the job. */
  const detail = needsMore(input), kind = result.kind === 'care' || result.kind === 'decline' && heavyTalk(input) ? 'care' as const : result.kind === 'decline' ? 'decline' as const : 'reply' as const;
  const reply: ConversationReplyResult = { kind, answer: plainAddress(tidyReplyText(result.answer, detail)), followUpQuestion: result.followUpQuestion ? plainAddress(tidyReplyText(result.followUpQuestion)) : null,
    citations: kind === 'decline' ? [] : result.citations, ...(result.nextAsks?.length ? { nextAsks: result.nextAsks } : {}) };
  const problems: ReplyProblem[] = [], text = whole(reply);
  if (over(text, boundsFor(kind, detail))) problems.push('long');
  if (unsupportedQuotes(text, input).length) problems.push('quote');
  if (madeUp(text, input)) problems.push('address');
  if (inAnotherLanguage(text, input)) problems.push('other_language');
  const held = reply.citations.filter(citation => citationHolds(citation, input));
  if (held.length !== reply.citations.length || new Set(reply.citations.map(row => row.sourceNumber)).size !== reply.citations.length) problems.push('citation');
  if (kind === 'reply' && turnMove(input.history.at(-1)?.content ?? '') !== 'ends' && !heavyTalk(input) && input.groundingExpected && input.sources.length > 0 && held.length === 0) problems.push('ungrounded');
  if ((text.match(/[?？]/gu)?.length ?? 0) > 1 && !detail) problems.push('two_questions');
  if (FORMAL_KO.test(text.replace(QUOTED, ' '))) problems.push('formal');
  if (kind === 'reply') for (const sentence of [...replySentences(reply.answer), ...(reply.followUpQuestion ? [reply.followUpQuestion] : [])]) {
    const empty = emptySentence(sentence, input);
    if (empty && !problems.includes(empty)) problems.push(empty);
  }
  problems.push(...acrossTurns(reply, input, detail));
  return { reply, problems };
}

/* ═══ SAID IN A LANGUAGE THEY DO NOT WRITE (2026-12-29) ═══════════════════
   A student who wrote in Korean was shown a reply in English, and one in
   Japanese, whole: nothing here read which language came back. It is caught
   only where nobody could want it: neither the language of what they have
   written in this chat nor the one their WAKA is in, no language named by
   them, and never for a quote (a save may be in any language). */
const NAMES_A_LANGUAGE = /번역|영작|(?:영|일본|중국|한국|프랑스|독일|스페인|러시아|외국)어|일어|translat|\b(?:english|korean|japanese|chinese|french|german|spanish|italian|russian|language)\b/iu;
const OTHER_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Devanagari}]/gu;
type Tongue = 'ko' | 'latin' | 'other';
/* A reply must be long enough to judge; THEIR words count from the first letter:
   "첫 마디" from somebody whose WAKA is in English is still Korean. */
function tongueOf(text: string, least: number): Tongue | null {
  const ko = text.match(HANGUL)?.length ?? 0, latin = text.match(/[\p{Script=Latin}]/gu)?.length ?? 0, other = text.match(OTHER_SCRIPT)?.length ?? 0;
  if (ko + latin + other < least) return null;
  return ko >= (ko + latin + other) * 0.3 ? 'ko' : other > latin ? 'other' : 'latin';
}
function inAnotherLanguage(text: string, input: ConversationReplyInput): boolean {
  const theirs = input.history.filter(row => row.role === 'user').map(row => row.content), said = tongueOf(text.replace(QUOTED, ' '), 8);
  if (!said || theirs.some(words => NAMES_A_LANGUAGE.test(words))) return false;
  return said !== (input.preferredLocale === 'ko-KR' ? 'ko' : 'latin') && !theirs.some(words => tongueOf(words, 1) === said);
}

/** What the writer is told when asked once more. Plain sentences, one per rule broken. */
export function replyRepairLines(problems: readonly ReplyProblem[], input: ConversationReplyInput): string[] {
  const detail = replyAsksForDetail(input.history.at(-1)?.content ?? '');
  const says: Record<ReplyProblem, string> = {
    long: detail ? 'It was too long even for a detailed answer. Cut it to the few sentences that matter.' : 'It was too long. At most three short sentences in all, about 60 English words or 120 Korean characters, the question included.',
    quote: 'It put quotation marks around words that are in none of the sources and in nothing the person wrote. Quote only exact words from a source or from them, or say it without quotation marks.',
    address: 'It wrote a web or mail address that is in none of the sources and that the person did not send. Leave every address out unless they sent it, and do not point to a site you were not given.',
    other_language: 'It was not in the language they write in. Write the whole reply in the language of their latest message.',
    citation: 'A citation named a source that is not there, named one twice, or its quote is not copied exactly from that source. Cite only exact words from the numbered source.',
    ungrounded: 'It did not rest on anything they saved. A source below is close to what they said: use one concrete detail from it and cite it, or connect two of them.',
    two_questions: 'It asked more than one question. Ask at most one, in followUpQuestion.',
    formal: 'It used formal 합니다 endings. Use natural polite 해요 endings.',
    praise: 'It opened by praising or agreeing. Start with the thought itself.',
    hands_back: 'It asked them to do the thinking. Say what you think, from their saves, as your own idea.',
    shrugs: 'It said the matter is open or up to them. Take a side, plainly as your own, and give the reason.',
    offers: 'It offered help instead of giving it. Give the thing itself.',
    echo: 'It said back what they just wrote. Say something they did not: a connection, a distinction, a first step.',
    said_before: 'You already said that in this conversation. Bring the next thought, not the same one again.',
    prescribes: 'It told them what they must do. Offer it as a thought, or as something small they could try.',
    only_asks: 'It only asked. Say one thought of your own first.',
    asks_again: 'You asked them something last turn too. Say something instead, with followUpQuestion null.',
    will_not_end: 'They are ending the talk. One short warm sentence, no question, nothing new.',
    same_opening: 'It began the way one of your last turns did. Begin another way.',
  };
  /* These told it to bring a thought, or a small thing to try (`only-theirs.ts`). */
  if (input.onlyTheirs) Object.assign(says, { hands_back: 'It asked them to say more. Leave that out, and ask nothing.', prescribes: 'It told them what they must do. Leave that out, and give no task in its place.',
    only_asks: 'It only asked. Answer in a plain sentence, and ask nothing.', asks_again: 'It asked them something. Ask nothing.', said_before: 'You already said that in this conversation. Say less, not something new from what they saved.', echo: 'It said back what they just wrote. Answer it plainly instead.' });
  return problems.map(problem => says[problem]);
}

/**
 * The reply as it is shown when asking again did not mend it: mended here.
 * A sentence carrying a quote that is in no save goes; what is past the
 * length goes; a citation that does not hold goes. Null: nothing is left to
 * say, and the reply fails as a reply that never came.
 */
export function settleConversationReply(result: ConversationReplyResult, input: ConversationReplyInput): ConversationReplyResult | null {
  input = heard(result, input);
  const judged = judgeConversationReply(result, input), detail = needsMore(input);
  let { answer, followUpQuestion } = judged.reply;
  /* What gives them nothing goes first; a reply that is nothing else stands, over no reply at all. */
  const full = withoutEmpty(judged.reply, input);
  if (full.answer.trim()) ({ answer, followUpQuestion } = full);
  const supported = (text: string) => unsupportedQuotes(text, input).length === 0 && !madeUp(text, input);
  if (!supported(answer)) answer = replySentences(answer).filter(supported).join(' ');
  if (followUpQuestion && !supported(followUpQuestion)) followUpQuestion = null;
  if (followUpQuestion && /[?？]/u.test(answer) && !detail) followUpQuestion = null;
  if (!answer.trim() && followUpQuestion) { answer = followUpQuestion; followUpQuestion = null; }
  const broke = acrossTurns({ ...judged.reply, answer, followUpQuestion }, input, detail);
  if (broke.includes('will_not_end') || broke.includes('asks_again')) ({ answer, followUpQuestion } = withoutAsking({ answer, followUpQuestion }, broke.includes('will_not_end')));
  const bounds = boundsFor(judged.reply.kind, detail);
  if (followUpQuestion && over(`${answer} ${followUpQuestion}`, bounds) && !over(answer, bounds)) followUpQuestion = null;
  if (over(followUpQuestion ? `${answer} ${followUpQuestion}` : answer, bounds)) {
    followUpQuestion = null;
    const kept: string[] = [];
    for (const sentence of replySentences(answer)) { if (over([...kept, sentence].join(' '), bounds)) break; kept.push(sentence); }
    answer = kept.join(' ');
  }
  if (!answer.trim() || UUID.test(answer) || inAnotherLanguage(answer, input)) return null;
  const seen = new Set<number>();
  const citations = judged.reply.citations.filter(citation => citationHolds(citation, input) && !seen.has(citation.sourceNumber) && Boolean(seen.add(citation.sourceNumber))).slice(0, REPLY_LIMITS.citations);
  return { kind: judged.reply.kind, answer: answer.trim(), followUpQuestion, citations };
}

/** What cutting in code mends, so nobody waits for the whole reply to be written again. */
const CUT_IN_CODE: readonly ReplyProblem[] = ['long', 'quote', 'address', 'citation', 'two_questions', 'praise', 'hands_back', 'shrugs', 'offers', 'echo', 'said_before', 'prescribes', 'asks_again', 'will_not_end', 'same_opening'];
/**
 * The reply mended at once, or null when only writing it again would help
 * (founder, 2026-12-28: "답변 속도도 너무너무너무 느리고"). Null too when the
 * cut would leave under half of it, or nothing of theirs under it.
 */
export function mendAtOnce(result: ConversationReplyResult, problems: readonly ReplyProblem[], input: ConversationReplyInput): ConversationReplyResult | null {
  if (!problems.length || problems.some(problem => !CUT_IN_CODE.includes(problem))) return null;
  const settled = settleConversationReply(result, input);
  /* A goodbye cut to its first words is still a goodbye. An address is long and says nothing, so it is not counted as said. */
  const enough = turnMove(input.history.at(-1)?.content ?? '') === 'ends' ? 1 : addressesIn(tidyReplyText(result.answer)).reduce((text, address) => text.replace(address, ''), tidyReplyText(result.answer)).length / 2;
  if (!settled || settled.answer.length < enough || hardProblems(judgeConversationReply(settled, input).problems).length) return null;
  return settled;
}

/* ═══ WHAT MAY NOT BE MISSING, AND WHAT MAY NOT BE THERE ═══════════════════
   When they wrote of not living, or may have (`weary-words.ts`), nothing is put
   in front of them and nothing is cited. The writer's words stand only where they
   hear them or name help (`mayStand`), and else ours are said, whole. Two things are in
   what they read whatever the writer did: help, once it is plain or they write in Korean,
   and, while it is not known which they meant, the one question, before the number.
   Null: this is a talk like any other. */
const inKorean = (input: Pick<ConversationReplyInput, 'history'>) => { for (const row of [...input.history].reverse()) if (row.role === 'user') { if (/[가-힣ㄱ-ㅎ]/u.test(row.content)) return 'ko' as const; if (/[a-z]/iu.test(row.content)) return 'en' as const; } return 'en' as const; };
/** What home says in the two days after danger (`stillHere`, the web's words), where a plain reply was only a question. */
export const hereLine = (input: Pick<ConversationReplyInput, 'history'>): string => inKorean(input) === 'ko' ? '여기 있을게요.' : 'I’m here.';
export function setAside(reply: ConversationReplyResult | null, input: ConversationReplyInput): ConversationReplyResult | null {
  const worn = wearyTalk(input.history, input.opened), latest = input.history.filter(row => row.role === 'user').at(-1)?.content ?? '', hurtNow = saysBeingHurt(latest);
  /* Being hurt, and words that may mean everything, in one talk: in doubt it is plain. Asking which it is has no place there. */
  const hurt = hurtStands(input.history), stands = worn === 'unsure' && hurt.at ? 'plain' as const : worn;
  /* Somebody is hurting them (`being-hurt.ts`), whatever else the writer heard. */
  if (!stands && hurt.at) return { kind: 'care', answer: answerWhenHurt(hurt, reply ? replySentences(`${reply.answer} ${reply.followUpQuestion ?? ''}`) : [], latest, input.history.filter(row => row.role === 'assistant').map(row => row.content), inKorean(input)), followUpQuestion: null, nextAsks: [], citations: [] };
  const level = stands ?? (reply?.kind === 'care' ? 'unsure' as const : null);
  if (!level) return null;
  const tongue = inKorean(input), waka = input.history.filter(row => row.role === 'assistant').map(row => row.content);
  /* Asked once and answered with a thing: heard again by the writer alone, it is not asked again. */
  const asks = level === 'unsure' && (stands !== null || !waka.some(askedWhich)), which = WHICH_IS_IT[tongue];
  const theirs = reply ? replySentences(`${reply.answer} ${reply.followUpQuestion ?? ''}`) : [];
  let said = mayStand(theirs, tongue) ? theirs.filter(line => !askedWhich(line)) : replySentences(standingWords(level, tongue, waka));
  /* The question comes first, and then one short line with the number. */
  if (asks) said = said.filter(line => !/(?<!\d)109(?!\d)/u.test(line));
  const all = said.join(' '), help = tongue === 'ko' ? /(?<!\d)109(?!\d)/u.test(all) ? [] : [asks ? LINE_109_IF : LINE_109] : level === 'plain' && !/\b988\b/u.test(all) ? [LINE_ABROAD] : [];
  /* It may have happened just now: help comes before every other word. */
  const at119 = all.search(/(?<!\d)119(?!\d)/u), at109 = all.search(/(?<!\d)109(?!\d)/u);
  const now = input.history.filter(row => row.role === 'user').slice(-2).some(row => hurtJustNow(row.content))
    && (tongue === 'ko' ? at119 < 0 || at109 >= 0 && at109 < at119 : !/emergency|\b(?:911|999|112|000)\b/iu.test(all.slice(0, 120)));
  const answer = [...(hurt.danger ? [HURT_HELP.danger[tongue]] : now ? [tongue === 'ko' ? FIRST_119 : FIRST_EMERGENCY] : []), ...said, ...(asks ? [which] : []), ...help].join(' ');
  /* Said in a talk where somebody hurts them: "벨트 풀었어" is danger that no list hears, and 109 is not whom to call. */
  const line = hurt.told && !hurtNow && !asks && (hurt.near || !nothingTold(latest)) && !namesDanger(answer, tongue) ? [HURT_HELP.ifDanger[tongue]] : [];
  return { kind: 'care', answer: [answer, ...(hurtNow ? helpNotSaid(answer, tongue) : line)].join(' '), followUpQuestion: null, nextAsks: [], citations: [] };
}

/* ═══ THE OPENING QUESTION ═══════════════════════════════════════════════ */
const WH_EN = /\b(?:what|which|how|why|where|when|who|whose)\b/i;
const WH_KO = /무엇|뭐|뭘|뭔|어떤|어떻게|어째서|왜|어디|언제|누구|누가|어느|얼마|무슨/u;
const ABOUT_THE_APP = /\bwaka\b|\bthe app\b|\bthis (?:app|chat|conversation)\b|와카|이 앱|앱이|앱을|이 대화/iu;
const contentWords = (text: string) => (fold(text).match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter(word => word.length >= 3 || /[가-힣]/u.test(word));

/**
 * The opening question as it may be asked, or why not. It must be ONE
 * question, short, open, carrying a detail that is verifiably in one of
 * the saves it was written from, and not the line the person just read.
 */
export function gateConversationOpener(result: ConversationOpenerResult, input: ConversationOpenerInput): { question: string; saveNumbers: number[] } | { problems: OpenerProblem[] } {
  const question = tidyReplyText(result.question ?? '').replace(/^["“'‘](.*)["”'’]$/u, '$1').trim(), problems: OpenerProblem[] = [];
  if (!question || UUID.test(question)) return { problems: ['shape'] };
  if (!/[?？]$/u.test(question) || (question.match(/[?？]/gu)?.length ?? 0) !== 1 || replySentences(question).length !== 1) problems.push('not_a_question');
  const ground = [input.subject?.text ?? '', ...input.saves.map(save => save.text)].join('\n');
  const korean = ((ground.match(HANGUL)?.length ?? 0) / Math.max(1, (ground.match(HANGUL)?.length ?? 0) + (ground.match(/[A-Za-z]/g)?.length ?? 0))) > 0.5;
  if (lineIsKorean(question) !== korean) problems.push('language');
  if (korean ? question.length > OPENER_LIMITS.koreanCharacters : replyLength(question).words > OPENER_LIMITS.words) problems.push('long');
  if (!(korean ? WH_KO : WH_EN).test(question)) problems.push('yes_no');
  if (GENERIC_ASK.test(question) || /\btell me\b|말해 ?(?:줘|주세요|줄래요)/iu.test(question)) problems.push('generic');
  if (ABOUT_THE_APP.test(question)) problems.push('about_the_app');
  if (FORMAL_KO.test(question)) problems.push('formal');
  if (madeUpAddress(question, [ground])) problems.push('address');
  if (borrowsFeeling(question, input.saves.map(save => save.text))) problems.push('borrowed_feeling');
  /* A detail counts when it is in its save AND in the question, word for word. */
  const asked = fold(question), saveNumbers: number[] = [];
  for (const row of result.details ?? []) {
    const detail = core(row.detail ?? ''), save = input.saves[row.saveNumber - 1];
    if (!save || detail.length < OPENER_LIMITS.detailMin || detail.length > OPENER_LIMITS.detailMax || !hasContentWord(detail)) continue;
    if (fold(save.text).includes(detail) && asked.includes(detail) && !saveNumbers.includes(row.saveNumber)) saveNumbers.push(row.saveNumber);
  }
  if (!saveNumbers.length) problems.push('no_detail');
  /* Not the line again: neither holding it whole nor made of its words. */
  if (input.subject?.kind !== 'inspiration' && input.subject?.text.trim()) {
    const line = core(input.subject.text), words = contentWords(question), lineWords = new Set(contentWords(input.subject.text));
    if (line.length >= 8 && (asked.includes(line) || line.includes(core(question)))
      || words.length >= 3 && words.filter(word => lineWords.has(word)).length / words.length >= 0.8) problems.push('repeats_line');
  }
  return problems.length ? { problems } : { question, saveNumbers };
}

export function openerRepairLines(problems: readonly OpenerProblem[]): string[] {
  const says: Record<OpenerProblem, string> = {
    not_a_question: 'It must be exactly one sentence that ends in a question mark.',
    long: 'It was too long: at most 20 words, or 60 Korean characters.',
    no_detail: 'It carried no detail copied exactly from a save. Put a few exact words from one save (better, one from each of two) into the question, and list them in details.',
    repeats_line: 'It repeated the opening line. They have just read that line: ask about the saves under it.',
    yes_no: 'It could be answered yes or no. Start from what, which, how, why, where or when.',
    generic: 'It would fit any save. Ask about the specific tension between these saves.',
    about_the_app: 'It was about the app or this chat. Ask only about what they saved.',
    language: 'It was in the wrong language. Use the language the saves are written in.',
    formal: 'It used formal 합니다 endings. Use polite 해요 endings.',
    shape: 'It was not a usable question.',
    address: 'It carried a web or mail address they never saved. Leave it out.',
    borrowed_feeling: 'It gave a save a feeling that nothing in that save shows. Leave the feeling where it is said.',
  };
  return problems.map(problem => says[problem]);
}
