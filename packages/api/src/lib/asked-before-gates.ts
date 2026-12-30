/**
 * ═══ WHETHER AN OLD QUESTION MAY COME BACK, AND WHAT MAY BE SAID (2026-12-29) ═══
 *
 * "WAKA asked a question months ago; something they saved since answers it,
 * without them meaning to." It rests on two things the person can check, the
 * question and the inspiration, so what is said of them must be true. The one
 * call says whether the inspiration answers the question; this holds its
 * answer to what can be seen in the two texts. A line that fails is not asked
 * for again and nothing stands in for it: most days it says nothing. Pure.
 *
 * WHAT CODE CANNOT HOLD: that the inspiration really answers the question. The
 * span proves the words are there, not that they are an answer. That rests on
 * the instruction (`asked-before-request.ts`) and on the two standing in front
 * of the person, where they can say it is not quite so.
 */
import { gateOneAsk } from './chat-opening-gates.js';
import { weary } from './weary-words.js';
import { leavesForeignWord, lineBarIssue, pointsAtNothing } from './line-bar.js';
import { besideAddress, onlyAddress } from './quoted-save.js';
import type { AskedAnswerResult } from './model-provider.js';
import { splitImageReading, type SaveMaterial } from './save-material.js';
import { AGO, BANNED_WORDS, FORMAL_KO, hangulShare, letters, lineIsKorean, namesUnsaidTrait, plainEnough, saysSomethingOfItsOwn, saysWord, TIME_APART, wordsFrom } from './save-reaction-gates.js';
import { SENSITIVE_TRAIT_TERMS } from './sensitive-inference.js';
import { inventedSpecifics } from './wow-judge.js';

/* A state of mind or a want, said only when their own words say it. */
const FEELS = /\b(?:afraid|scared|fear|fears|lonely|loneliness|happy|happier|happiness|sad|angry|anxious|anxiety|proud|pride|guilt|guilty|ashamed|jealous|loves?|loved|hates?|hated|wants?|wanted|wish|wishes|wished|hopes?|hoped|miss|misses|missed|needs?|needed|cares?|cared|dreams?|dreamed|regrets?|regretted|worry|worries|worried|feels?|felt|tired|exhausted|excited|bored|calm)\b|(?:외로|불안|두려|무서|행복|슬프|슬퍼|슬픔|화가|화나|자랑스|죄책|부끄|질투|사랑|미워|싫어|싫은|원하|원했|바라는|바랐|그리워|그리운|후회|걱정|지쳤|지친|피곤|설레|지루|간절|꿈꾸)/giu;
/* Telling them, or telling them who they are. */
const PRESCRIBES = /\byou (?:should|must|need to|have to|ought)\b|\b(?:try|start|stop|remember|make sure|let yourself|give yourself|keep) (?:to |\w+ing\b)|\bdon'?t forget\b|해야 ?(?:해|돼|하|겠)|하세요|보세요|으세요|해 ?봐요|해 ?보면 좋|합시다|시작하면 돼/iu;
const ABOUT_THEM = /\byou(?:'re| are)? (?:always|never|only ever|tend to|really|truly|clearly)\b|\bpeople like you\b|당신|(?:늘|항상|언제나|절대|한 번도) [^.?!]{0,16}(?:사람|편이|타입)/iu;
/* Hard days are wider than the words `weary-words.ts` holds. Nobody's grief is brought back as a question. */
const HARD_DAY = /\b(?:died|passed away|funeral|grie(?:f|ving)|panic attack|can(?:'|’)?t (?:cope|breathe|go on)|breaking down|sobbing|cried all|hospice|miscarr\w*|abus(?:e|ed|ive)|assault\w*|hopeless|worst (?:day|week))\b|돌아가셨|장례|세상을 떠|하늘나라|공황|숨이 안 쉬|숨을 못 쉬|무너질 것|무너졌|(?:계속|밤새|펑펑|엉엉) ?울|버틸 수가 없|못 버티|견딜 수가 없|너무 (?:힘들|괴로|외로)|유산했|최악|(?:다|완전|전부) ?망했|학대|폭행|맞고 ?(?:자랐|살)/iu;

export const ASKED_SENTENCE_MAX_EN = 140;
export const ASKED_SENTENCE_MAX_KO = 64;

/* Loss, illness and care, wider than the words above: a question about one of
   these is never brought back, and none of these is ever read as an answer. */
const TENDER = /\b(?:death|dead|die|dies|dying|died|mourn\w*|bereave\w*|grief|griev\w*|funeral|widow\w*|cancer|tumou?r|chemo\w*|diagnos\w*|disease|illness|sick(?:ness)?|surgery|hospital|hospice|clinic|doctor|therap\w*|medicat\w*|medicine|pills?|symptoms?|pain|ill|dementia|suicid\w*|self[- ]harm|abus\w*|assault\w*|divorc\w*|miscarr\w*|pregnan\w*|weight|diet|calories|panic|anxi\w*|insomnia|burn(?:ed|t)? ?out)\b|죽음|죽은|죽었|죽고|돌아가신|돌아가셨|장례|제사|사별|유품|유언|추모|애도|상실|떠나보내|떠나 보내|암(?:이|을|에|은|으로)? ?(?:진단|수술|투병|병동)|투병|항암|진단|질병|질환|병원|병실|수술|입원|퇴원|치료|상담사|의사 선생|처방|증상|통증|아픈|아프|아팠|치매|자살|자해|학대|폭행|이혼|유산했|임신|몸무게|체중|다이어트|칼로리|공황|불면|번아웃|우울/iu;
/* Dough and leather are spelled with "dead" inside them, and wind that blows with
   "sleepless" (2026-12-29: someone's bread and somebody's power lines were
   left out as grief and illness). Taken out whole, so what stands beside them
   is still read. Sleep itself is never written with these before it. Nor are porridge and
   fireworks grief, nor doing it "혼자해" harm. What could be either is left as pain: "반죽은
   듯이", "내가죽은", "소가죽은". */
const SOUNDS_ALIKE = /(?:반죽(?!은 ?(?:듯|상태|채|거나|사람|목숨|몸))|(?<![가-힣])(?:(?:인조|천연|합성|통) ?)?가죽|(?:단?호박|단?팥|전복|야채|소고기|녹두|옥수수|쌀|잣|흰|깨)죽|폭죽)(?=은|이|을|에|과|도|만|으|의|인|\s|$)|(?<![가-힣])(?:바람|입김|피리|풍선|휘파람|나팔)(?:이|을|도|만)? ?불면(?!증)|아프(?:리카|간)|(?:경|국)제사(?!상)|영상실|연애도|(?:혼|각|투)자해|수입원|회사별|자유언론|(?:입|방|유|대)학대/gu;
/** Grief, health, and everything the standing rules never let WAKA conclude. */
const SENSITIVE = new RegExp(SENSITIVE_TRAIT_TERMS.source, 'iu');
export const tooTender = (said: string): boolean => {
  const tender = (text: string) => TENDER.test(text) || HARD_DAY.test(text) || SENSITIVE.test(text);
  return weary(said) !== null || tender(said) && tender(said.replace(SOUNDS_ALIKE, '○'));
};

/* "Shall we…", "how about…": an offer is taken up, never answered. */
const OFFERS = /(?:면|건|게|는 거|는 것) ?(?:어때|어떨까)요?[?？]["”’'」』)]*$|\b(?:what if|how about|why not|want to|shall we)\b/iu;
/** A line that ends in a real question. */
export const reallyAsks = (line: string): boolean => /[?？]["”’'」』)]*\s*$/u.test(line) && !OFFERS.test(line.trim());

const flat = (value: string) => value.normalize('NFC').replace(/\s+/gu, ' ').trim();
/**
 * What of an inspiration may answer: only what the person sees when they look
 * at it. Their words, their answers under it, words in the picture, what a
 * link calls itself, what a recording says. Never a machine's description of a
 * picture, and never the body of a page, which the page of the line does not show.
 */
export function answeringText(save: Pick<SaveMaterial, 'text' | 'reflections' | 'attachments'>): string {
  const read = save.attachments.map(row => {
    if (row.type === 'link') return row.title ?? '';
    if (row.type === 'image') { const words = row.text ? splitImageReading(row.text).words : null; return words && !/^none\.?$/iu.test(words.trim()) ? words : ''; }
    return row.type === 'audio' ? row.text ?? '' : '';
  });
  /* The address beside their words is not theirs, and nothing is quoted with it (`quoted-save`). */
  return [onlyAddress(save.text) ? '' : besideAddress(save.text), ...save.reflections.map(row => row.answer), ...read].map(flat).filter(Boolean).join('\n');
}
/** Too few words to be an answer to anything. */
export const saysEnough = (text: string): boolean => (text.match(/[가-힣]/gu)?.length ?? 0) >= 6 || (text.match(/[\p{L}'’]+/gu)?.length ?? 0) >= 4;

export type AskedRefusal = 'span' | 'language' | 'sentence' | 'invented' | 'prescribes' | 'address' | 'not_the_answer' | 'line_bar';
export interface GatedAskedAnswer { span: string; sentence: string; next: string | null }

/* A person named or called, a link, a handle, an email: never in a line. */
const ADDRESSES = /https?:|www\.|\S+@\S+|(?:^|\s)@\w|[\p{L}\p{N}-]+\.(?:com|net|org|io|kr|im)\b|(?<![가-힣])(?:너는|너의|네가|니가|그대|여러분)(?![가-힣])|[가-힣]{2,}님(?=[\s,.!은는이가의]|$)|^(?:hey|hi|dear)\b/iu;
const sameHand = (a: string, b: string) => (hangulShare(a) > 0.3) === (hangulShare(b) > 0.3);

/** `question`: the line as it was asked. `text`: `answeringText` of the inspiration. */
export function judgeAskedAnswer(raw: NonNullable<AskedAnswerResult['answer']>, context: { question: string; text: string; locale: 'en-US' | 'ko-KR' }): GatedAskedAnswer | { refused: AskedRefusal } {
  const no = (refused: AskedRefusal) => ({ refused }), korean = context.locale === 'ko-KR', both = `${context.question}\n${context.text}`;
  /* The words are there, letter for letter, inside one of its texts. */
  const span = flat(raw.span).replace(/^["“'‘](.*)["”'’]$/u, '$1');
  if (!span || span.length > 240 || !saysSomethingOfItsOwn(span, span) || !context.text.split('\n').some(line => line.includes(span))) return no('span');

  const sentence = flat(raw.sentence).replace(/^["“'‘](.*)["”'’]$/u, '$1').trim();
  if (!sentence || lineIsKorean(sentence) !== korean || leavesForeignWord(sentence) || FORMAL_KO.test(sentence) || korean && !/(?:요|죠)[.!]?$/u.test(sentence)) return no('language');
  if (/[?？]/u.test(sentence) || sentence.split(/(?<=[.!])\s+/u).length !== 1 || [...sentence].length > (korean ? ASKED_SENTENCE_MAX_KO : ASKED_SENTENCE_MAX_EN) || !plainEnough(sentence, both)) return no('sentence');
  if (ADDRESSES.test(sentence)) return no('address');
  if (PRESCRIBES.test(sentence)) return no('prescribes');
  for (const found of sentence.matchAll(FEELS)) if (!both.toLocaleLowerCase().includes(found[0].toLocaleLowerCase())) return no('invented');
  if (ABOUT_THEM.test(sentence) || namesUnsaidTrait(sentence, both) || inventedSpecifics(sentence, [{ words: both }], sameHand(sentence, both)).length) return no('invented');
  /* When it was asked is on the label, and how far apart the two are is not what they are about. */
  if ([AGO, TIME_APART].some(shape => shape.test(sentence) && !shape.test(both))) return no('invented');
  for (const found of sentence.matchAll(BANNED_WORDS)) if (!saysWord(both, found[0])) return no('sentence');
  /* It says the answer: a word of the span, and not only words the question had. A span in another language has no letters to match. */
  if (letters(span) && sameHand(span, sentence)) {
    const answered = wordsFrom(sentence, span);
    if (!answered.length || !answered.some(word => !wordsFrom(word, context.question).length)) return no('not_the_answer');
  }
  /* And what was asked: without a word of the question it is only the inspiration said again. */
  if (sameHand(context.question, sentence) && !wordsFrom(sentence, context.question).some(word => !wordsFrom(word, context.text).length)) return no('not_the_answer');
  const readable = sameHand(context.text, sentence), issue = lineBarIssue(sentence, [{ id: 'question', texts: [context.question] }, { id: 'inspiration', texts: [context.text] }]);
  /* Taking up the question's own words is the point here, so `one_save` is held by the two checks above instead. */
  if (issue && issue !== 'one_save' && !(issue === 'names_no_save' && !readable)) return no('line_bar');

  const next = raw.next ? gateOneAsk(raw.next, sentence) : null;
  return { span, sentence, next: next && !PRESCRIBES.test(next) && !pointsAtNothing(`${sentence} ${next}`) && !tooTender(next) ? next : null };
}
